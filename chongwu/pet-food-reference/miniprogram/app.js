const { CLOUD_ENV_ID } = require('./config/env');

App({
  globalData: {
    envId: CLOUD_ENV_ID,
    envConfigured: Boolean(CLOUD_ENV_ID),
    meta: null,
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('当前基础库不支持云开发，请升级微信开发者工具或基础库版本');
      return;
    }

    const options = { traceUser: true };
    if (CLOUD_ENV_ID) {
      options.env = CLOUD_ENV_ID;
    }

    wx.cloud.init(options);
  },
});
