// 新、旧 CSV 共用事务。null 表示键不存在，空数组和空对象必须按原样写回。
const D = require('./diary');

function read(key) {
  const raw = wx.getStorageSync(key);
  return raw == null || raw === '' ? null : JSON.stringify(raw);
}
function write(key, raw) {
  if (raw === null) wx.removeStorageSync(key);
  else wx.setStorageSync(key, JSON.parse(raw));
  if (read(key) !== raw) throw new Error('写入核对失败');
}

function writeChanges(changes) {
  const touched = [];
  try {
    for (const item of changes) {
      touched.push(item);
      write(item.key, item.after);
    }
  } catch (error) {
    let failed = false;
    for (const { key, before } of touched.reverse()) {
      try { if (read(key) === before) continue; }
      catch (ignored) { /* 即使读取失败，也尽力写回预览时保存的原值 */ }
      try { write(key, before); }
      catch (err) { failed = true; }
    }
    if (failed) throw new Error('部分写入未能恢复，请先核对本机记录，保留原文件');
    throw new Error('导入失败，原数据已保留。请检查本机存储空间');
  } finally {
    D.afterRestore();
  }
}

module.exports = { writeChanges };
