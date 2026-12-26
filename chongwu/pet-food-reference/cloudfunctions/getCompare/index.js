const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const _ = db.command;

function fail(code, message) {
  return { ok: false, code, message };
}

function sanitize(product) {
  return {
    _id: product._id,
    category: product.category,
    species: product.species,
    contentType: product.contentType,
    brandName: product.brandName,
    name: product.name,
    spec: product.spec,
    origin: product.origin || '',
    manufacturer: product.manufacturer || '',
    lifeStage: product.lifeStage || [],
    breedSize: product.breedSize || [],
    foodForm: product.foodForm || '',
    foodType: product.foodType || '',
    supplementForm: product.supplementForm || '',
    regulatoryType: product.regulatoryType || '',
    feedingGuide: product.feedingGuide || '',
    caution: product.caution || '',
    standardCodes: product.standardCodes || [],
    ingredients: product.ingredients || [],
    additives: product.additives || [],
    guaranteedAnalysis: product.guaranteedAnalysis || [],
    qualifications: product.qualifications || [],
    priceSummary: product.priceSummary || {},
    recallSummary: product.recallSummary || { count: 0 },
    sources: product.sources || [],
    updatedAt: product.updatedAt,
    isDemo: Boolean(product.isDemo),
  };
}

exports.main = async (event) => {
  try {
    const params = event || {};
    const ids = Array.isArray(params.ids) ? params.ids : [];

    if (ids.length < 2 || ids.length > 4) {
      return fail('INVALID_PARAM', '请选择 2–4 个产品进行对比');
    }

    const uniqueIds = [];
    ids.forEach((id) => {
      if (typeof id === 'string' && id.trim() && !uniqueIds.includes(id.trim())) {
        uniqueIds.push(id.trim());
      }
    });

    if (uniqueIds.length < 2) {
      return fail('INVALID_PARAM', '对比产品数量不足');
    }

    const res = await db
      .collection('products')
      .where({ _id: _.in(uniqueIds), status: 'published' })
      .get();

    const list = res.data || [];
    if (list.length !== uniqueIds.length) {
      return fail('NOT_FOUND', '部分产品不存在或已下架');
    }

    const categories = new Set(list.map((item) => item.category));
    if (categories.size > 1) {
      return fail('CATEGORY_MISMATCH', '仅支持同类目产品对比');
    }

    const map = new Map(list.map((item) => [item._id, item]));
    const ordered = uniqueIds.map((id) => sanitize(map.get(id))).filter(Boolean);

    return {
      ok: true,
      data: {
        category: ordered[0].category,
        contentType: ordered[0].contentType,
        products: ordered,
      },
    };
  } catch (err) {
    console.error('[getCompare] error', err);
    return fail('INTERNAL', '服务异常，请稍后重试');
  }
};
