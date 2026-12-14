// 分享的是工具本身。固定封面和入口，避免转发当前页面截图、学生信息或编辑参数。
const title = '个人统计助手 · 记训练、饮食和家教课时';

function onShareAppMessage() {
  return { title, path: '/pages/training/training', imageUrl: '/images/share-card.jpg' };
}

// 朋友圈只能打开当前页。仅在五个可独立打开的主页面注册，覆盖原有查询参数。
function onShareTimeline() {
  return { title, query: 'from=timeline', imageUrl: '/images/share-icon.jpg' };
}

// 微信朋友圈单页模式不能正常跳转。只展示介绍，不读写本机记录。
function showPreview(page) {
  const entry = wx.getEnterOptionsSync ? wx.getEnterOptionsSync() :
    (wx.getLaunchOptionsSync ? wx.getLaunchOptionsSync() : null);
  const preview = !!entry && entry.scene === 1154;
  if (preview !== !!page.data.sharePreview) page.setData({ sharePreview: preview });
  return preview;
}

module.exports = { onShareAppMessage, onShareTimeline, showPreview };
