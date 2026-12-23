const cloud = require('wx-server-sdk');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

const db = cloud.database();

function fail(code, message) {
  return { ok: false, code, message };
}

exports.main = async () => {
  try {
    const res = await db.collection('config').doc('meta').get();
    return { ok: true, data: res.data };
  } catch (err) {
    console.error('[getMeta] failed:', err);
    return fail('CONFIG_NOT_FOUND', '配置尚未初始化，请先执行数据库初始化脚本');
  }
};
