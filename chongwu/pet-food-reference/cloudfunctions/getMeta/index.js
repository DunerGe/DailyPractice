const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

function fail(code, message) {
  return { ok: false, code, message };
}

exports.main = async () => {
  try {
    const res = await db.collection('config').doc('meta').get();
    const meta = res && res.data;

    if (!meta) {
      return fail('CONFIG_NOT_FOUND', '缺少 config.meta 配置，请先执行数据库初始化。');
    }

    return {
      ok: true,
      data: {
        dataVersion: meta.dataVersion || '',
        schemaVersion: meta.schemaVersion || 1,
        categories: meta.categories || [],
        disclaimers: meta.disclaimers || {},
        priceMethod: meta.priceMethod || {},
        updatedAt: meta.updatedAt || null,
      },
    };
  } catch (err) {
    console.error('[getMeta] error', err);
    return fail('CONFIG_NOT_FOUND', '云环境尚未初始化，请先创建集合并导入 config.meta。');
  }
};
