const app = getApp();

Page({
  data: {
    envConfigured: false,
    loading: false,
    meta: null,
    error: '',
  },

  onLoad() {
    this.setData({ envConfigured: app.globalData.envConfigured });
  },

  async checkCloud() {
    if (!wx.cloud) {
      this.setData({ error: '当前基础库不支持云能力，请升级微信开发者工具或基础库版本。' });
      return;
    }

    this.setData({ loading: true, error: '' });

    try {
      const res = await wx.cloud.callFunction({ name: 'getMeta' });
      const result = (res && res.result) || {};

      if (!result.ok) {
        throw new Error(result.message || '云环境尚未初始化');
      }

      this.setData({ meta: result.data });
    } catch (err) {
      const message = err && err.message ? err.message : '调用失败，请检查云函数是否已部署';
      this.setData({ error: message });
    } finally {
      this.setData({ loading: false });
    }
  },
});
