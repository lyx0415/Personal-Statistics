// app.js 家教、训练与饮食记录
App({
  globalData: {
    // 当前用户标识：云开发模式用 openid，本地模式用固定值（数据隔离命名空间）
    userId: 'local-user',
  },

  onLaunch() {
    // 若已配置云开发环境，可在此初始化：
    // if (wx.cloud) {
    //   wx.cloud.init({ env: 'YOUR_ENV_ID', traceUser: true });
    // }
  },
});
