const envConfig = require('./config/env');

App({
  globalData: {
    envConfigured: false,
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
      return;
    }

    const envId = envConfig.cloudEnvId;
    const options = { traceUser: false };

    if (envId && envId !== 'YOUR_CLOUD_ENV_ID') {
      options.env = envId;
      this.globalData.envConfigured = true;
    }

    wx.cloud.init(options);
  },
});
