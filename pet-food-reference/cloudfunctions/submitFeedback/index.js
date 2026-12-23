const crypto = require('crypto');
const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const RATE_LIMIT_PER_DAY = 10;

function fail(code, message) {
  return { ok: false, code, message };
}

function normalizeText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function isHttpUrl(value) {
  if (typeof value !== 'string') return false;
  return value.length <= 500 && /^https?:\/\//i.test(value);
}

function isValidDateString(value) {
  if (typeof value !== 'string') return false;
  if (!/^\d{4}-\d{2}-\d{2}/.test(value)) return false;
  return !Number.isNaN(Date.parse(value));
}

exports.main = async (event) => {
  try {
    const params = event || {};
    const type = normalizeText(params.type, 20);

    if (type !== 'correction' && type !== 'price') {
      return fail('INVALID_PARAM', '不支持的意见类型');
    }

    const productId = normalizeText(params.productId, 80);
    if (!productId) {
      return fail('INVALID_PARAM', '缺少产品 ID');
    }

    let product;
    try {
      const productRes = await db.collection('products').doc(productId).get();
      product = productRes.data;
    } catch (err) {
      return fail('NOT_FOUND', '产品不存在');
    }

    if (!product || product.status !== 'published') {
      return fail('NOT_FOUND', '产品不存在或已下架');
    }

    const field = normalizeText(params.field, 40);
    const description = normalizeText(params.description, 300);
    const sourceUrlInput = normalizeText(params.sourceUrl, 500);
    const channel = normalizeText(params.channel, 50);
    const observedAt = normalizeText(params.observedAt, 30);

    if (sourceUrlInput && !isHttpUrl(sourceUrlInput)) {
      return fail('INVALID_PARAM', '来源链接格式不正确');
    }

    let price = null;
    if (type === 'correction') {
      if (!description) {
        return fail('INVALID_PARAM', '请填写纠错说明');
      }
    }

    if (type === 'price') {
      price = Number(params.price);
      if (!Number.isFinite(price) || price <= 0 || price > 1000000) {
        return fail('INVALID_PARAM', '价格数值不合法');
      }
      if (!channel) {
        return fail('INVALID_PARAM', '请填写购买渠道');
      }
      if (!isValidDateString(observedAt)) {
        return fail('INVALID_PARAM', '请填写有效的日期');
      }
    }

    const wxContext = cloud.getWXContext();
    const openid = wxContext.OPENID || 'anonymous';
    const salt = process.env.OPENID_HASH_SALT || 'pet-food-reference';
    const submitterHash = crypto
      .createHash('sha256')
      .update(`${salt}:${openid}`)
      .digest('hex');

    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const countRes = await db
      .collection('feedback')
      .where({ submitterHash, createdAt: _.gte(since) })
      .count();

    const recentCount = (countRes && countRes.total) || 0;
    if (recentCount >= RATE_LIMIT_PER_DAY) {
      return fail('RATE_LIMITED', '提交过于频繁，请稍后再试');
    }

    const doc = {
      type,
      productId,
      status: 'new',
      submitterHash,
      createdAt: db.serverDate(),
    };

    if (field) doc.field = field;
    if (description) doc.description = description;
    if (sourceUrlInput) doc.sourceUrl = sourceUrlInput;

    if (type === 'price') {
      doc.price = price;
      doc.channel = channel;
      doc.observedAt = observedAt;
    }

    const addRes = await db.collection('feedback').add({ data: doc });

    return {
      ok: true,
      data: {
        id: addRes._id,
        message: '提交成功，我们会尽快核对',
      },
    };
  } catch (err) {
    console.error('[submitFeedback] failed:', err);
    return fail('INTERNAL', '服务异常，请稍后重试');
  }
};
