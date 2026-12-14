// 只模拟页面和本机读写，不连接微信账号。
const mem = new Map();
const toasts = [];
let page;
global.Page = (definition) => { page = definition; };

function instance(name, options = {}) {
  const p = require.resolve('../miniprogram/pages/' + name + '/' + name + '.js');
  delete require.cache[p];
  require(p);
  const obj = Object.assign({}, page, {
    data: structuredClone(page.data),
    setData(patch, done) {
      for (const [key, value] of Object.entries(patch)) {
        const keys = key.split(/[.\[\]]/).filter(Boolean);
        const field = keys.pop();
        keys.reduce((target, k) => target[k], this.data)[field] = value;
      }
      if (done) done();
    },
  });
  if (obj.onLoad) obj.onLoad(options);
  return obj;
}
const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
function reset() {
  require('../miniprogram/utils/diary').clearHistoryCache();
  mem.clear();
  toasts.length = 0;
  global.wx = {
    getStorageSync: (k) => structuredClone(mem.get(k)),
    setStorageSync: (k, v) => mem.set(k, structuredClone(v)),
    removeStorageSync: (k) => mem.delete(k),
    getStorageInfoSync: () => ({ keys: [...mem.keys()] }),
    showToast: (o) => toasts.push(o.title),
    showModal: (o) => { o.success({ confirm: true }); if (o.complete) o.complete(); },
    setNavigationBarTitle: () => {},
    navigateBack: () => {},
  };
}

module.exports = { reset, mem, toasts, instance, event };
