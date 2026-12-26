const cloud = require('wx-server-sdk');
const crypto = require('crypto');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const RATE_LIMIT_PER_DAY = 10;
const ALLOWED_FIELDS = [
  'basic',
  'ingredients',
  'guaranteedAnalysis',
  'standard',
  'price',
  'recall',
  'other',
];

function fail(code, message) {
  return { ok: false, code, message };
}

function normalizeText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function isValidUrl(value) {
  return /^https?:\/\/\S+$/i.test(value);
}

function isValidDate(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(value).getTime());
}

function hashOpenId(openid) {
  const salt = process.env.OPENID_HASH_SALT || 'pet-food-reference';
  return crypto.createHash('sha256').update(`${salt}:${openid}`).digest('hex');
}

exports.main = async (event) => {
  try {
    const params = event || {};
    const type = params.type;

    if (type !== 'correction' && type !== 'price') {
      return fail('INVALID_PARAM', '投稿类型不合法');
    }

    const productId = normalizeText(params.productId, 64);
    if (!productId) {
      return fail('INVALID_PARAM', '缺少产品 ID');
    }

    const field = type === 'correction' ? normalizeText(params.field, 30) : 'price';
    if (type === 'correction' && !ALLOWED_FIELDS.includes(field)) {
      return fail('INVALID_PARAM', '纠错字段不合法');
    }

    const description = normalizeText(params.description, 300);
    const sourceUrl = normalizeText(params.sourceUrl, 500);
    const channel = normalizeText(params.channel, 60);
    const observedAt = normalizeText(params.observedAt, 10);

    if (type === 'correction' && !description) {
      return fail('INVALID_PARAM', '请填写问题描述');
    }

    if (sourceUrl && !isValidUrl(sourceUrl)) {
      return fail('INVALID_PARAM', '来源链接格式不正确');
    }

    let price = null;
    if (type === 'price') {
      price = Number(params.price);
      if (!Number.isFinite(price) || price <= 0 || price > 1000000) {
        return fail('INVALID_PARAM', '价格不合法');
      }
      if (!channel) {
        return fail('INVALID_PARAM', '请填写购买渠道');
      }
      if (!isValidDate(observedAt)) {
        return fail('INVALID_PARAM', '请填写有效日期，格式为 YYYY-MM-DD');
      }
    }

    let product;
    try {
      const res = await db.collection('products').doc(productId).get();
      product = res && res.data;
    } catch (err) {
      product = null;
    }

    if (!product || product.status !== 'published') {
      return fail('NOT_FOUND', '产品不存在或已下架');
    }

    const wxContext = cloud.getWXContext();
    const submitterHash = hashOpenId(wxContext.OPENID || 'anonymous');
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const countRes = await db
      .collection('feedback')
      .where({ submitterHash, createdAt: _.gte(since) })
      .count();

    if ((countRes.total || 0) >= RATE_LIMIT_PER_DAY) {
      return fail('RATE_LIMITED', '今日提交次数过多，请稍后再试');
    }

    const doc = {
      type,
      productId,
      field,
      description,
      sourceUrl,
      channel,
      observedAt,
      status: 'new',
      submitterHash,
      createdAt: db.serverDate(),
    };

    if (price !== null) {
      doc.price = price;
    }

    const addRes = await db.collection('feedback').add({ data: doc });

    return {
      ok: true,
      data: {
        id: addRes._id,
      },
    };
  } catch (err) {
    console.error('[submitFeedback] error', err);
    return fail('INTERNAL', '服务异常，请稍后重试');
  }
};
