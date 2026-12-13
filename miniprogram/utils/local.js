// 读写异常时保留原数据，交给页面提示。空键才使用默认值。
function read(key, fallback) {
  const value = wx.getStorageSync(key);
  if (value === '' || value === null || value === undefined) return fallback;
  if (typeof value !== 'object' || Array.isArray(value) !== Array.isArray(fallback)) {
    throw new Error('本地数据格式异常 ' + key);
  }
  return value;
}

function write(key, value) {
  wx.setStorageSync(key, value);
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function tip(title) {
  wx.showToast({ title, icon: 'none', duration: 2200 });
}

function failure(error) {
  console.error('本地操作失败', error);
  tip('操作失败，请检查本机存储后重试');
}

// 避免一次连点产生两条记录。读写失败时不会运行后面的成功提示或跳转。
async function guard(page, work) {
  if (page._busy) return;
  page._busy = true;
  try { return await work(); }
  catch (error) { failure(error); }
  finally { page._busy = false; }
}

// 页面切换完成之前，连点只打开一个子页面。保留原生返回手势和 EventChannel。
function openPage(page, options) {
  if (page.opening) return;
  page.opening = true;
  wx.navigateTo({
    ...options,
    fail: () => tip('页面打开失败，请重试'),
    complete: () => { page.opening = false; },
  });
}

function warnOnExit(page, dirty) {
  if (!!page.dirty === dirty) return;
  page.dirty = dirty;
  if (dirty && wx.enableAlertBeforeUnload) {
    wx.enableAlertBeforeUnload({ message: '还有未保存的修改，确定离开吗？' });
  } else if (!dirty && wx.disableAlertBeforeUnload) {
    wx.disableAlertBeforeUnload();
  }
}

module.exports = { uid, read, write, tip, failure, guard, openPage, warnOnExit };
