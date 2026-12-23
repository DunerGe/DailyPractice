const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

const PUBLIC_FIELDS = [
  '_id',
  'category',
  'species',
  'contentType',
  'brandId',
  'brandName',
  'name',
  'spec',
  'origin',
  'manufacturer',
  'lifeStage',
  'breedSize',
  'foodForm',
  'foodType',
  'supplementForm',
  'regulatoryType',
  'feedingGuide',
  'caution',
  'standardCodes',
  'ingredients',
  'additives',
  'guaranteedAnalysis',
  'qualifications',
  'priceSummary',
  'recallSummary',
  'sources',
  'updatedAt',
  'isDemo',
];

function fail(code, message) {
  return { ok: false, code, message };
}

function sanitize(doc) {
  const out = {};
  PUBLIC_FIELDS.forEach((field) => {
    if (doc[field] !== undefined) {
      out[field] = doc[field];
    }
  });
  return out;
}

exports.main = async (event) => {
  try {
    const params = event || {};
    const rawIds = Array.isArray(params.ids) ? params.ids : [];

    if (rawIds.length < 2 || rawIds.length > 4) {
      return fail('INVALID_PARAM', '请选择 2 至 4 款产品进行对比');
    }

    const ids = [];
    rawIds.forEach((id) => {
      if (typeof id !== 'string' || !id.trim()) {
        return;
      }
      if (!ids.includes(id)) {
        ids.push(id);
      }
    });

    if (ids.length < 2) {
      return fail('INVALID_PARAM', '对比产品数量不足');
    }

    const res = await db
      .collection('products')
      .where({ _id: _.in(ids), status: 'published' })
      .get();

    const found = Array.isArray(res.data) ? res.data : [];

    if (found.length !== ids.length) {
      return fail('NOT_FOUND', '部分产品不存在或已下架');
    }

    const categories = Array.from(new Set(found.map((item) => item.category)));

    if (categories.length !== 1) {
      return fail('CATEGORY_MISMATCH', '仅支持同类目产品对比');
    }

    const map = new Map(found.map((item) => [item._id, item]));
    const products = ids.map((id) => sanitize(map.get(id)));

    return {
      ok: true,
      data: {
        category: categories[0],
        products,
      },
    };
  } catch (err) {
    console.error('[getCompare] failed:', err);
    return fail('INTERNAL', '服务异常，请稍后重试');
  }
};
