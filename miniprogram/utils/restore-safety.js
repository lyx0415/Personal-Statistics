// 完整覆盖跨多个存储键。只在写入期间保留一份本机原数据，异常退出后由用户选择是否找回。
// 临时文件以程序的键前缀命名，隔离测试工程不得读取正式工程的副本。
const D = require('./diary');

function file() {
  if (!wx.env || !wx.env.USER_DATA_PATH || !wx.getFileSystemManager) return null;
  const fs = wx.getFileSystemManager();
  const name = D.prefix('training').replace(/[^a-z0-9-]/gi, '_') + 'restore-pending.csv';
  return { fs, path:wx.env.USER_DATA_PATH + '/' + name };
}
function exists() {
  const f = file();
  if (!f) return false;
  // 上次若中断在 rename 之前，存储尚未改动。只清理未提交的临时文件。
  try { f.fs.accessSync(f.path + '.tmp'); f.fs.unlinkSync(f.path + '.tmp'); }
  catch (ignored) { /* 通常没有未提交的临时文件 */ }
  try { f.fs.accessSync(f.path); return true; }
  catch (err) { return false; }
}
function read() {
  const { fs, path } = file();
  try { return fs.readFileSync(path, 'utf8'); }
  catch (err) { throw new Error('无法读取恢复前的副本，请先检查本机存储'); }
}
function remove() {
  const f = file();
  if (!f) return false;
  try { f.fs.unlinkSync(f.path); return true; }
  catch (err) { return false; }
}
function protect(makeBackup) {
  const f = file();
  if (!f) return false;
  if (exists()) throw new Error('请先处理上次恢复留下的副本');
  const { fs, path } = f;
  const tmp = path + '.tmp';
  try {
    const data = makeBackup().replace(/^\uFEFF/, '');
    fs.writeFileSync(tmp, data, 'utf8');
    if (fs.readFileSync(tmp, 'utf8') !== data) throw new Error();
    fs.renameSync(tmp, path);
    return true;
  } catch (err) {
    try { fs.unlinkSync(tmp); } catch (ignored) { /* 未创建临时文件 */ }
    throw new Error('无法保存恢复前的副本，本机未更改。请检查可用空间');
  }
}
module.exports = { exists, read, remove, protect };
