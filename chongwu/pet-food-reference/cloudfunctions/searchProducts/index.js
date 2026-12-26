const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();
const MAX_FETCH = 500;
const PAGE_SIZE = 20;
const CATEGORIES = ['cat_food', 'dog_food', 'cat_supplement', 'dog_supplement'];
const SORTS = ['updated_desc', 'price_asc', 'price_desc', 'protein_asc', 'protein_desc'];

function fail(code, message) {
  return { ok: false, code, message };
}

function normalizeText(value, maxLength) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function toNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function getProtein(product) {
  const list = Array.isArray(product.guaranteedAnalysis) ? product.guaranteedAnalysis : [];
  const item = list.find((entry) => entry && entry.itemCode === 'crude_protein');
  if (!item) return null;
  const value = Number(item.value);
  return Number.isFinite(value) ? value : null;
}

function getPrice(product) {
  const summary = product.priceSummary || {};
  const value = Number(summary.avg);
  return summary.n >= 3 && Number.isFinite(value) ? value : null;
}

function sortItems(items, sort) {
  if (sort === 'updated_desc') {
    return items.sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
  }

  const pick = sort.startsWith('price') ? getPrice : getProtein;
  const direction = sort.endsWith('_asc') ? 1 : -1;

  return items.sort((a, b) => {
    const left = pick(a);
    const right = pick(b);
    if (left === null && right === null) return 0;
    if (left === null) return 1;
    if (right === null) return -1;
    return (left - right) * direction;
  });
}

function toCard(product) {
  return {
    _id: product._id,
    category: product.category,
    species: product.species,
    contentType: product.contentType,
    brandName: product.brandName,
    name: product.name,
    spec: product.spec,
    lifeStage: product.lifeStage || [],
    foodForm: product.foodForm || '',
    foodType: product.foodType || '',
    supplementForm: product.supplementForm || '',
    regulatoryType: product.regulatoryType || '',
    standardCodes: product.standardCodes || [],
    priceSummary: product.priceSummary,
    recallSummary: product.recallSummary || { count: 0 },
    updatedAt: product.updatedAt,
    isDemo: Boolean(product.isDemo),
  };
}

exports.main = async (event) => {
  try {
    const params = event || {};
    const category = params.category;

    if (!CATEGORIES.includes(category)) {
      return fail('INVALID_PARAM', '类目参数不合法');
    }

    const keyword = normalizeText(params.keyword, 30).toLowerCase();
    const filters = params.filters && typeof params.filters === 'object' ? params.filters : {};
    const sort = SORTS.includes(params.sort) ? params.sort : 'updated_desc';
    const page = Math.max(1, parseInt(params.page, 10) || 1);

    const res = await db
      .collection('products')
      .where({ category, status: 'published' })
      .orderBy('updatedAt', 'desc')
      .limit(MAX_FETCH)
      .get();

    let items = res.data || [];

    if (keyword) {
      items = items.filter((item) => {
        const haystack = `${item.brandName || ''} ${item.name || ''}`.toLowerCase();
        return haystack.includes(keyword);
      });
    }

    if (filters.lifeStage) {
      items = items.filter(
        (item) => Array.isArray(item.lifeStage) && item.lifeStage.includes(filters.lifeStage)
      );
    }

    if (filters.form) {
      items = items.filter(
        (item) => item.foodForm === filters.form || item.supplementForm === filters.form
      );
    }

    if (filters.standardCode) {
      const target = normalizeText(filters.standardCode, 30).toUpperCase();
      items = items.filter((item) => {
        const codes = Array.isArray(item.standardCodes) ? item.standardCodes : [];
        return codes.some((entry) => String(entry.code || '').toUpperCase().includes(target));
      });
    }

    if (typeof filters.hasRecall === 'boolean') {
      items = items.filter((item) => {
        const count = (item.recallSummary && item.recallSummary.count) || 0;
        return filters.hasRecall ? count > 0 : count === 0;
      });
    }

    const priceMin = toNumber(filters.priceMin);
    const priceMax = toNumber(filters.priceMax);
    if (priceMin !== null || priceMax !== null) {
      items = items.filter((item) => {
        const price = getPrice(item);
        if (price === null) return false;
        if (priceMin !== null && price < priceMin) return false;
        if (priceMax !== null && price > priceMax) return false;
        return true;
      });
    }

    items = sortItems(items, sort);

    const total = items.length;
    const start = (page - 1) * PAGE_SIZE;
    const paged = items.slice(start, start + PAGE_SIZE).map(toCard);

    return {
      ok: true,
      data: {
        items: paged,
        total,
        page,
        pageSize: PAGE_SIZE,
        hasMore: start + PAGE_SIZE < total,
      },
    };
  } catch (err) {
    console.error('[searchProducts] error', err);
    return fail('INTERNAL', '服务异常，请稍后重试');
  }
};
