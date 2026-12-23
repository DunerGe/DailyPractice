#!/usr/bin/env node
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DB_DIR = path.join(ROOT, 'database');
const SEED_DIR = process.argv[2] ? path.resolve(process.argv[2]) : path.join(DB_DIR, 'seed');

const errors = [];
const warnings = [];

function addError(message) {
  errors.push(message);
}

function addWarning(message) {
  warnings.push(message);
}

function readJsonl(file) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const docs = [];

  lines.forEach((line, index) => {
    try {
      docs.push(JSON.parse(line));
    } catch (err) {
      addError(`${path.basename(file)} 第 ${index + 1} 行 JSON 解析失败：${err.message}`);
    }
  });

  return docs;
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function validateSchema(value, schema, pointer) {
  if (!schema || typeof schema !== 'object') return;

  if (schema.type) {
    const actual = typeOf(value);
    const expected = schema.type;
    const ok = expected === 'number' ? actual === 'number' && Number.isFinite(value) : actual === expected;
    if (!ok) {
      addError(`${pointer} 类型应为 ${expected}，实际为 ${actual}`);
      return;
    }
  }

  if (schema.enum && !schema.enum.includes(value)) {
    addError(`${pointer} 的值 ${JSON.stringify(value)} 不在允许范围 ${JSON.stringify(schema.enum)}`);
  }

  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      addError(`${pointer} 长度不足 ${schema.minLength}`);
    }
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      addError(`${pointer} 长度超过 ${schema.maxLength}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      addError(`${pointer} 不匹配格式 ${schema.pattern}`);
    }
  }

  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) {
      addError(`${pointer} 不能小于 ${schema.minimum}`);
    }
    if (schema.maximum !== undefined && value > schema.maximum) {
      addError(`${pointer} 不能大于 ${schema.maximum}`);
    }
  }

  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      addError(`${pointer} 至少需要 ${schema.minItems} 项`);
    }
    if (schema.items) {
      value.forEach((item, index) => validateSchema(item, schema.items, `${pointer}[${index}]`));
    }
  }

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties || {};
    if (Array.isArray(schema.required)) {
      schema.required.forEach((key) => {
        if (value[key] === undefined) {
          addError(`${pointer}.${key} 为必填字段`);
        }
      });
    }
    Object.keys(value).forEach((key) => {
      if (!(key in props)) {
        if (schema.additionalProperties === false) {
          addError(`${pointer}.${key} 不在 schema 定义中`);
        }
        return;
      }
      validateSchema(value[key], props[key], `${pointer}.${key}`);
    });
  }
}

const CATEGORY_RULES = {
  cat_food: { species: 'cat', contentType: 'food', basis: 'per_kg' },
  dog_food: { species: 'dog', contentType: 'food', basis: 'per_kg' },
  cat_supplement: { species: 'cat', contentType: 'supplement', basis: 'per_100g' },
  dog_supplement: { species: 'dog', contentType: 'supplement', basis: 'per_100g' },
};

const BANNED_WORDS = ['最安全', '全网最低', '绝对安全', '药到病除', '毒粮', '治愈', '治疗'];
const FORBIDDEN_KEYS = /efficacy|indication|treatment|disease|therapeutic/i;

function validateProductSemantics(doc, index) {
  const pointer = `products[${index}] ${doc._id || '(缺少 _id)'}`;
  const rule = CATEGORY_RULES[doc.category];
  if (!rule) return;

  if (doc.species !== rule.species) {
    addError(`${pointer} species 应为 ${rule.species}`);
  }
  if (doc.contentType !== rule.contentType) {
    addError(`${pointer} contentType 应为 ${rule.contentType}`);
  }

  const summary = doc.priceSummary;
  if (summary && summary.basis !== rule.basis) {
    addError(`${pointer} priceSummary.basis 应为 ${rule.basis}`);
  }

  if (doc.contentType === 'food') {
    ['lifeStage', 'foodForm', 'foodType'].forEach((field) => {
      if (doc[field] === undefined) addError(`${pointer} 缺少犬粮/猫粮必填字段 ${field}`);
    });
    if (doc.status === 'published' && doc.foodType && doc.foodType !== 'complete') {
      addError(`${pointer} 首版仅发布全价粮（foodType=complete）`);
    }
  }

  if (doc.contentType === 'supplement') {
    ['supplementForm', 'regulatoryType', 'caution'].forEach((field) => {
      if (!doc[field]) addError(`${pointer} 缺少营养品必填字段 ${field}`);
    });
    if (doc.status === 'published' && doc.regulatoryType === 'other_pending') {
      addError(`${pointer} regulatoryType 未核实，不得发布`);
    }
    Object.keys(doc).forEach((key) => {
      if (FORBIDDEN_KEYS.test(key)) {
        addError(`${pointer} 含禁止字段 ${key}（营养品不得记录功效或治疗信息）`);
      }
    });
  }

  const scanText = `${doc.name || ''} ${doc.brandName || ''}`;
  BANNED_WORDS.forEach((word) => {
    if (scanText.includes(word)) {
      addError(`${pointer} 名称含禁用词“${word}”`);
    }
  });

  if (summary) {
    if (summary.n >= 3) {
      ['avg', 'min', 'max'].forEach((key) => {
        if (typeof summary[key] !== 'number') {
          addError(`${pointer} priceSummary.${key} 在 n>=3 时必填`);
        }
      });
      if (typeof summary.avg === 'number' && typeof summary.min === 'number' && typeof summary.max === 'number') {
        if (summary.min > summary.avg || summary.avg > summary.max) {
          addError(`${pointer} priceSummary 的 min/avg/max 关系不一致`);
        }
      }
    } else if (summary.avg !== undefined || summary.min !== undefined || summary.max !== undefined) {
      addError(`${pointer} 有效样本不足 3 个时不应给出均价`);
    }
  }

  if (doc.isDemo && !doc.demoNote) {
    addWarning(`${pointer} isDemo=true 但未提供 demoNote`);
  }
}

function validateConfig(docs) {
  if (!Array.isArray(docs) || docs.length === 0) {
    addError('config 集合缺少配置文档');
    return;
  }
  const meta = docs.find((doc) => doc._id === 'meta');
  if (!meta) {
    addError('config 集合缺少 _id=meta 文档');
    return;
  }
  if (!meta.dataVersion) addError('config.dataVersion 不能为空');
  const expectedKeys = ['cat_food', 'dog_food', 'cat_supplement', 'dog_supplement'];
  const categories = Array.isArray(meta.categories) ? meta.categories : [];
  expectedKeys.forEach((key) => {
    if (!categories.some((item) => item.key === key)) {
      addError(`config.categories 缺少类目 ${key}`);
    }
  });
  ['general', 'price', 'supplement', 'compare'].forEach((key) => {
    if (!meta.disclaimers || !meta.disclaimers[key]) {
      addError(`config.disclaimers 缺少 ${key}`);
    }
  });
}

function validateBrands(docs) {
  const ids = new Set();
  docs.forEach((doc, index) => {
    const pointer = `brands[${index}] ${doc._id || ''}`;
    if (!doc.name) addError(`${pointer} 缺少 name`);
    if (!doc.status) addError(`${pointer} 缺少 status`);
    ids.add(doc._id);
  });
  return ids;
}

function calcUnitPrice(price, specG, basis) {
  return basis === 'per_kg' ? price / (specG / 1000) : price / (specG / 100);
}

function validatePrices({ products, priceSamples, priceStats }) {
  const productMap = new Map(products.map((item) => [item._id, item]));
  const grouped = new Map();

  priceSamples.forEach((sample, index) => {
    const pointer = `price_samples[${index}] ${sample._id || ''}`;
    const product = productMap.get(sample.productId);
    if (!product) {
      addError(`${pointer} 引用了不存在的产品 ${sample.productId}`);
      return;
    }
    if (!sample.basis || sample.basis !== product.priceSummary.basis) {
      addError(`${pointer} basis 与产品 priceSummary.basis 不一致`);
    }
    if (sample.included === true) {
      const expected = calcUnitPrice(sample.price, sample.specG, sample.basis);
      if (Math.abs(expected - sample.unitPrice) > 0.05) {
        addError(`${pointer} unitPrice=${sample.unitPrice} 与换算值 ${expected.toFixed(4)} 不一致`);
      }
      const key = `${sample.productId}|${sample.period}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key).push(sample);
    }
  });

  grouped.forEach((samples, key) => {
    const [productId, period] = key.split('|');
    const product = productMap.get(productId);
    if (!product) return;

    if (samples.length < 3) {
      addError(`${key} 有效样本不足 3 个，不能计算均价`);
      return;
    }

    const values = samples.map((item) => item.unitPrice);
    const avg = values.reduce((sum, value) => sum + value, 0) / values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const summary = product.priceSummary;

    if (summary.period !== period) {
      addError(`products ${productId} priceSummary.period=${summary.period} 与样本周期 ${period} 不一致`);
    }
    if (summary.n !== samples.length) {
      addError(`products ${productId} priceSummary.n=${summary.n} 与样本数 ${samples.length} 不一致`);
    }
    if (Math.abs(summary.avg - avg) > 0.01 || Math.abs(summary.min - min) > 0.01 || Math.abs(summary.max - max) > 0.01) {
      addError(`products ${productId} priceSummary 与样本统计结果不一致`);
    }
  });

  priceStats.forEach((stat, index) => {
    const pointer = `price_stats[${index}] ${stat._id || ''}`;
    const product = productMap.get(stat.productId);
    if (!product) {
      addError(`${pointer} 引用了不存在的产品 ${stat.productId}`);
      return;
    }
    if (stat.basis !== product.priceSummary.basis) {
      addError(`${pointer} basis 与产品不一致`);
    }
    if (stat.n !== product.priceSummary.n || stat.n < 3) {
      addError(`${pointer} 样本数与产品不一致或不足 3 个`);
      return;
    }
    ['avg', 'min', 'max'].forEach((field) => {
      if (Math.abs(stat[field] - product.priceSummary[field]) > 0.01) {
        addError(`${pointer}.${field} 与产品 priceSummary 不一致`);
      }
    });
  });

  products.forEach((product) => {
    if (product.priceSummary.n >= 3) {
      const matched = priceStats.some(
        (stat) => stat.productId === product._id && stat.period === product.priceSummary.period
      );
      if (!matched) {
        addError(`products ${product._id} 缺少对应的 price_stats 快照`);
      }
    }
  });
}

function main() {
  if (!fs.existsSync(SEED_DIR)) {
    console.error(`种子目录不存在：${SEED_DIR}`);
    process.exit(1);
  }

  const collectionsPath = path.join(DB_DIR, 'schema', 'collections.json');
  const schemaPath = path.join(DB_DIR, 'schema', 'products.schema.json');
  const collections = JSON.parse(fs.readFileSync(collectionsPath, 'utf8')).collections;
  const productSchema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const allowedCollections = new Set(collections.map((item) => item.name));

  const seed = {};
  const files = fs.readdirSync(SEED_DIR).filter((name) => name.endsWith('.jsonl'));

  files.forEach((file) => {
    const collection = file.replace(/\.jsonl$/, '');
    if (!allowedCollections.has(collection)) {
      addError(`种子文件 ${file} 对应的集合不在 collections.json 中`);
    }
    const docs = readJsonl(path.join(SEED_DIR, file));
    const seen = new Set();
    docs.forEach((doc, index) => {
      if (!doc._id) {
        addError(`${file} 第 ${index + 1} 条缺少 _id`);
      } else if (seen.has(doc._id)) {
        addError(`${file} 存在重复 _id：${doc._id}`);
      } else {
        seen.add(doc._id);
      }
    });
    seed[collection] = docs;
  });

  validateConfig(seed.config || []);
  validateBrands(seed.brands || []);

  (seed.products || []).forEach((doc, index) => {
    validateSchema(doc, productSchema, `products[${index}]`);
    validateProductSemantics(doc, index);
  });

  validatePrices({
    products: seed.products || [],
    priceSamples: seed.price_samples || [],
    priceStats: seed.price_stats || [],
  });

  const summary = Object.keys(seed)
    .sort()
    .map((name) => `${name}: ${seed[name].length}`)
    .join('，');

  if (errors.length > 0) {
    console.error(`\n校验失败，共 ${errors.length} 个问题：`);
    errors.forEach((message) => console.error(`  - ${message}`));
    if (warnings.length > 0) {
      console.error(`\n警告 ${warnings.length} 条：`);
      warnings.forEach((message) => console.error(`  - ${message}`));
    }
    process.exit(1);
  }

  console.log(`数据校验通过：${summary}`);
  if (warnings.length > 0) {
    console.log(`警告 ${warnings.length} 条：`);
    warnings.forEach((message) => console.log(`  - ${message}`));
  }
}

main();
