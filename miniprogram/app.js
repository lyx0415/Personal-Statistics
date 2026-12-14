// 用户记录只保存在本机微信中。
const diary = require('./utils/diary');
App({
  globalData: {},
  onLaunch() {
    if (wx.onMemoryWarning) wx.onMemoryWarning(diary.clearHistoryCache);
  },
});
