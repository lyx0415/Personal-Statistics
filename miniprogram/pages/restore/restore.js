const R = require('../../utils/restore');
const { maxBytes } = require('../../utils/csv-import');
const { tip } = require('../../utils/local');

function readCsv(file) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath:file.path, encoding:'utf8',
      success:({ data }) => resolve(data),
      fail:() => reject(new Error('文件读取失败，请重新选择或粘贴 CSV')),
    });
  });
}

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    pasting:false, busy:false, error:'', summaries:[], added:0, conflicts:0, skipped:0, done:false,
  },

  onUnload() { this.closed = true; this.pasted = ''; this.plan = null; },

  reset() {
    if (this.data.busy || this.confirming) return;
    this.pasted = '';
    this.plan = null;
    this.setData({ pasting:false, summaries:[], error:'', added:0, skipped:0, conflicts:0, done:false });
  },

  choose() {
    if (this.data.busy || this.confirming) return;
    this.reset();
    const fallback = () => this.setData({ error:'无法选择文件，请手动粘贴 CSV 内容', pasting:true, busy:false });
    if (!wx.chooseMessageFile || !wx.getFileSystemManager) return fallback();
    this.setData({ busy:true });
    try {
      wx.chooseMessageFile({
        count:3, type:'file', extension:['csv','CSV'],
        success:({ tempFiles }) => this.loadFiles(tempFiles),
        fail:(err) => {
          if (this.closed) return;
          if (/cancel/i.test(err.errMsg)) this.setData({ busy:false });
          else fallback();
        },
      });
    } catch (err) { fallback(); }
  },

  async loadFiles(files) {
    try {
      if (!files || !files.length || files.length > 3 || files.some((f) => !f.path || !/\.csv$/i.test(f.name))) {
        throw new Error('请选择 1 到 3 份 CSV 文件');
      }
      if (files.reduce((sum, file) => sum + Number(file.size || 0), 0) > maxBytes) {
        throw new Error('文件合计超过 6 MB，请分批导入');
      }
      const texts = [];
      for (const file of files) {
        if (this.closed) return;
        texts.push(await readCsv(file));
      }
      if (!this.closed) this.preview(texts);
    } catch (error) {
      if (!this.closed) this.setData({ error:error.message, busy:false });
    }
  },

  paste() { this.reset(); this.setData({ pasting:true }); },
  input(e) { this.pasted = e.detail.value; },
  inspect() { this.preview([this.pasted || '']); },

  preview(texts) {
    this.plan = null;
    try {
      const plan = R.preview(texts);
      const { summaries, added, skipped, conflicts } = plan;
      this.plan = plan;
      this.pasted = '';
      this.setData({ summaries, added, skipped, conflicts, pasting:false, error:'', busy:false, done:false });
    } catch (error) {
      this.setData({ error:error.message, busy:false });
    }
  },

  confirm() {
    const plan = this.plan;
    if (!plan || !plan.added || this.confirming || this.data.busy) return;
    this.confirming = true;
    wx.showModal({
      title:'确认导入 ' + plan.added + ' 条记录？',
      content:'仅追加至本机，保留已有记录。' + (plan.conflicts ? '将跳过 ' + plan.conflicts + ' 条编号冲突的记录。' : ''),
      confirmText:'确认导入',
      success:(res) => { if (res.confirm && this.plan === plan && !this.closed) this.commit(); },
      fail:() => tip('操作取消，请重试'),
      complete:() => { this.confirming = false; },
    });
  },

  commit() {
    if (!this.plan || !this.plan.added) return;
    const plan = this.plan;
    this.plan = null;
    try {
      R.apply(plan);
      this.setData({ done:true, error:'' });
    } catch (error) {
      this.setData({ summaries:[], error:error.message });
    }
  },

  finish() { wx.navigateBack(); },
});
