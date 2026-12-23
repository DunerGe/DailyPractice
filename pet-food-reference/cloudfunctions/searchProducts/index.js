const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

const CATEGORIES = ['cat_food', 'dog_food', 'cat_supplement', 'dog_supplement'];
const SORTS = ['updated_desc', 'price_asc', 'price_desc', 'protein_asc', 'protein_desc'];
const PAGE_SIZE = 20;
const MAX_FETCH = 500;

function fail(code, message) {
  return { ok: false, code, message };
}

function normalizeText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function toNumberOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : NaN;
}

function getPrice(item) {
  if (!item.priceSummary) return null;
  return typeof item.priceSummary.avg === 'number' ? item.priceSummary.avg : null;
}

function getProtein(item) {
  if (!Array.isArray(item.guaranteedAnalysis)) return null;
  const row = item.guaranteedAnalysis.find((entry) => entry && entry.itemCode === 'crude_protein');
  return row && typeof row.value === 'number' ? row.value : null;
}

function compareNullable(a, b, direction) {
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (a === b) return 0;
  const result = a < b ? -1 : 1;
  return direction === 'asc' ? result : -result;
}

function sortItems(items, sort) {
  const getters = {
    price_asc: { get: getPrice, direction: 'asc' },
    price_desc: { get: getPrice, direction: 'desc' },
    protein_asc: { get: getProtein, direction: 'asc' },
    protein_desc: { get: getProtein, direction: 'desc' },
  };

  if (sort === 'updated_desc' || !getters[sort]) {
    return items.slice().sort((a, b) => {
      const ta = a.updatedAt ? Date.parse(a.updatedAt) : 0;
      const tb = b.updatedAt ? Date.parse(b.updatedAt) : 0;
      return tb - ta;
    });
  }

  const { get, direction } = getters[sort];
  return items.slice().sort((a, b) => compareNullable(get(a), get(b), direction));
}

function toCard(item) {
  return {
    _id: item._id,
    category: item.category,
    species: item.species,
    contentType: item.contentType,
    brandName: item.brandName,
    name: item.name,
    spec: item.spec || null,
    lifeStage: item.lifeStage || [],
    foodForm: item.foodForm || '',
    foodType: item.foodType || '',
    breedSize: item.breedSize || [],
    supplementForm: item.supplementForm || '',
    standardCodes: item.standardCodes || [],
    priceSummary: item.priceSummary || null,
    recallSummary: item.recallSummary || { count: 0 },
    updatedAt: item.updatedAt,
    isDemo: !!item.isDemo,
  };
}

exports.main = async (event) => {
  try {
    const params = event || {};
    const category = normalizeText(params.category, 30);

    if (!CATEGORIES.includes(category)) {
      return fail('INVALID_PARAM', '不支持的类目');
    }

    const keyword = normalizeText(params.keyword, 30).toLowerCase();
    const filters = params.filters && typeof params.filters === 'object' ? params.filters : {};
    const lifeStage = normalizeText(filters.lifeStage, 20);
    const form = normalizeText(filters.form, 20);
    const standardCode = normalizeText(filters.standardCode, 40).toUpperCase();
    const priceMin = toNumberOrNull(filters.priceMin);
    const priceMax = toNumberOrNull(filters.priceMax);
    const hasRecallFilter = typeof filters.hasRecall === 'boolean' ? filters.hasRecall : null;
    const sort = SORTS.includes(params.sort) ? params.sort : 'updated_desc';

    if (Number.isNaN(priceMin) || Number.isNaN(priceMax)) {
      return fail('INVALID_PARAM', '价格区间不合法');
    }
    if (priceMin !== null && priceMax !== null && priceMin > priceMax) {
      return fail('INVALID_PARAM', '最低价不能高于最高价');
    }

    const pageInput = parseInt(params.page, 10);
    const page = Number.isFinite(pageInput) && pageInput > 0 ? pageInput : 1;

    // 每个类目首版不超过 300 条，直接按类目拉取后在云函数内过滤，避免依赖模糊搜索索引。
    const res = await db
      .collection('products')
      .where({ category, status: 'published' })
      .orderBy('updatedAt', 'desc')
      .limit(MAX_FETCH)
      .get();

    let items = Array.isArray(res.data) ? res.data : [];

    items = items.filter((item) => {
      if (keyword) {
        const haystack = `${item.brandName || ''} ${item.name || ''}`.toLowerCase();
        if (!haystack.includes(keyword)) return false;
      }

      if (lifeStage && !(Array.isArray(item.lifeStage) && item.lifeStage.includes(lifeStage))) {
        return false;
      }

      if (form) {
        const currentForm = item.foodForm || item.supplementForm || '';
        if (currentForm !== form) return false;
      }

      if (standardCode) {
        const codes = Array.isArray(item.standardCodes) ? item.standardCodes : [];
        const matched = codes.some((entry) => String(entry.code || '').toUpperCase().includes(standardCode));
        if (!matched) return false;
      }

      if (hasRecallFilter !== null) {
        const count = item.recallSummary && typeof item.recallSummary.count === 'number'
          ? item.recallSummary.count
          : 0;
        if (hasRecallFilter && count <= 0) return false;
        if (!hasRecallFilter && count > 0) return false;
      }

      if (priceMin !== null || priceMax !== null) {
        const price = getPrice(item);
        if (price === null) return false;
        if (priceMin !== null && price < priceMin) return false;
        if (priceMax !== null && price > priceMax) return false;
      }

      return true;
    });

    items = sortItems(items, sort);

    const total = items.length;
    const start = (page - 1) * PAGE_SIZE;
    const pageItems = items.slice(start, start + PAGE_SIZE).map(toCard);

    return {
      ok: true,
      data: {
        items: pageItems,
        total,
        page,
        pageSize: PAGE_SIZE,
        hasMore: start + PAGE_SIZE < total,
      },
    };
  } catch (err) {
    console.error('[searchProducts] failed:', err);
    return fail('INTERNAL', '服务异常，请稍后重试');
  }
};
