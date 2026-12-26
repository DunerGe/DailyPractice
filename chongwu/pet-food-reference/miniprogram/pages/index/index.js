const app = getApp();

Page({
  data: {
    envConfigured: false,
    loading: false,
    error: '',
    dataVersion: '',
    categories: [],
    disclaimers: null,
  },

  onLoad() {
    this.setData({ envConfigured: app.globalData.envConfigured });
  },

  async checkCloud() {
    if (!wx.cloud) {
      this.setData({ error: '当前基础库不支持云开发，请升级微信开发者工具。' });
      return;
    }

    this.setData({ loading: true, error: '' });

    try {
      const res = await wx.cloud.callFunction({ name: 'getMeta' });
      const result = res.result || {};

      if (!result.ok) {
        throw new Error(result.message || '云环境未初始化，请先执行数据库初始化。');
      }

      const data = result.data || {};
      app.globalData.meta = data;

      this.setData({
        dataVersion: data.dataVersion || '',
        categories: data.categories || [],
        disclaimers: data.disclaimers || null,
      });
    } catch (err) {
      const message = err && err.message ? err.message : '云函数调用失败';
      this.setData({ error: message });
    } finally {
      this.setData({ loading: false });
    }
  },
});
