const R = require('../../utils/restore');
const { maxBytes } = require('../../utils/csv-import');
const Backup = require('../../utils/backup');
const CsvShare = require('../../utils/csv-share');
const Safety = require('../../utils/restore-safety');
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

function comparison(plan) {
  const fields = [
    ['exercises', '训练动作'], ['sets', '训练组'], ['meals', '饮食记录'], ['plans', '训练模板'],
    ['recipes', '餐食模板'], ['library', '自建动作'], ['students', '学生'], ['sessions', '课时'],
    ['goals', '每日营养目标'], ['rest', '组间休息'], ['settings', '家教设置'],
  ];
  const format = (v) => typeof v === 'boolean' ? (v ? '有' : '无') : String(v);
  return fields.map(([kind, name]) => ({
    kind, name, before:format(plan.local[kind]), after:format(plan.counts[kind]),
    fewer: plan.counts[kind] < plan.local[kind],
  }));
}

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    full:false, changed:false, replacing:false, pasting:false, busy:false, error:'', summaries:[], added:0, conflicts:0, skipped:0, done:false,
  },

  onLoad() { this.setData({ hasRecovery:Safety.exists() }); },
  onUnload() { this.closed = true; this.pasted = ''; this.undoPlan = null; this.plan = null; },

  recover() {
    if (this.data.busy || this.confirming) return;
    this.reset();
    try {
      this.preview([Safety.read()]);
      if (this.plan && this.plan.full) {
        this.plan.recovering = true;
        this.setData({ recovering:true });
      }
    } catch (error) { this.setData({ error:error.message }); }
  },

  discardRecovery() {
    if (this.data.busy || this.confirming) return;
    this.confirming = true;
    wx.showModal({
      title:'保留当前数据？', content:'仅删除上次恢复前的临时副本，保留当前本机记录。', confirmText:'删除副本',
      success:(r) => {
        if (!r.confirm || this.closed) return;
        if (Safety.remove()) {
          this.plan = null;
          this.setData({ hasRecovery:false, recovering:false, summaries:[], full:false, error:'' });
        }
        else tip('清理失败，请检查本机存储');
      },
      complete:() => { this.confirming = false; },
    });
  },

  reset() {
    if (this.data.busy || this.confirming) return;
    this.pasted = '';
    this.plan = null;
    this.undoPlan = null;
    this.setData({ full:false, changed:false, replacing:false, pasting:false, recovering:false, summaries:[], error:'', added:0, skipped:0, conflicts:0, done:false });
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
      const size = files.reduce((sum, file) => sum + Number(file.size || 0), 0);
      if (size > Backup.maxBytes) throw new Error('文件超过 24 MB，请选择原始备份');
      if (files.length > 1 && size > maxBytes) throw new Error('分类明细合计超过 6 MB，请分批导入');
      const texts = [];
      for (const file of files) {
        if (this.closed) return;
        texts.push(await readCsv(file));
      }
      if (size > maxBytes && !Backup.matches(texts[0])) throw new Error('分类明细超过 6 MB，请分批导入');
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
      this.plan = plan;
      this.pasted = '';
      const { added = 0, skipped = 0, conflicts = 0, full = false, changed = false, replacing = false } = plan;
      this.setData({
        summaries:full ? comparison(plan) : plan.summaries, full, changed, replacing,
        added, skipped, conflicts, pasting:false, error:'', busy:false, done:false,
      });
    } catch (error) {
      this.setData({ summaries:[], error:error.message, busy:false });
    }
  },

  backup: CsvShare.backup,

  confirm() {
    const plan = this.plan;
    if (!plan || !(plan.full ? plan.changed : plan.added) || this.confirming || this.data.busy) return;
    this.confirming = true;
    wx.showModal({
      title:plan.full ? (plan.replacing ? '替换本机全部数据？' : '恢复完整备份？') : '确认导入 ' + plan.added + ' 条记录？',
      content:plan.full ? (plan.replacing ? '记录、模板和设置将恢复到备份时的状态。本机独有的内容会被移除，建议先备份。' :
        '将恢复文件中的全部记录、模板和个人设置。') :
        '仅追加至本机，保留已有记录。' + (plan.conflicts ? '将跳过 ' + plan.conflicts + ' 条编号冲突的记录。' : ''),
      confirmText:plan.full ? '确认恢复' : '确认导入',
      confirmColor:plan.replacing ? '#be3f25' : '#235edc',
      success:(res) => { if (res.confirm && this.plan === plan && !this.closed) this.commit(); },
      fail:() => tip('操作取消，请重试'),
      complete:() => { this.confirming = false; },
    });
  },

  commit() {
    if (!this.plan || !(this.plan.full ? this.plan.changed : this.plan.added)) return;
    const plan = this.plan;
    this.plan = null;
    try {
      R.apply(plan);
      if (plan.full && plan.replacing) this.undoPlan = { full:true, before:plan.after, after:plan.before };
      this.setData({ done:true, error:'', hasRecovery:Safety.exists() });
    } catch (error) {
      this.setData({ summaries:[], error:error.message, hasRecovery:Safety.exists() });
    }
  },

  undo() {
    if (!this.undoPlan || this.confirming) return;
    this.confirming = true;
    wx.showModal({
      title:'撤销本次恢复？', content:'将还原刚才恢复前的本机数据。', confirmText:'确认撤销',
      success:(res) => {
        if (!res.confirm || !this.undoPlan || this.closed) return;
        try {
          R.apply(this.undoPlan);
          this.undoPlan = null;
          this.setData({ summaries:[], full:false, done:false, error:'', hasRecovery:Safety.exists() });
          tip('已撤销本次恢复');
        } catch (error) { this.setData({ error:error.message }); }
      },
      complete:() => { this.confirming = false; },
    });
  },

  finish() { wx.navigateBack(); },
});
