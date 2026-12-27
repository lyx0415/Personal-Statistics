const share = require('../../utils/share');
const format = require('../../utils/format');
const store = require('../../utils/store');
const D = require('../../utils/diary');
const T = require('../../utils/training');
const Export = require('../../utils/export');
const CsvShare = require('../../utils/csv-share');
const Safety = require('../../utils/restore-safety');
const { guard, tip, failure, openPage } = require('../../utils/local');

Page({
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  data: {
    overview: { students: 0, sessions: 0, income: '¥0', training: 0, meals: 0 },
    exports: [
      { kind: 'training', title: '训练明细', detail: '部位、动作、组次、重量与完成状态' },
      { kind: 'meals', title: '饮食记录', detail: '餐次、食物与三大营养素克数' },
      { kind: 'tutoring', title: '家教课时', detail: '学生、时间、费率、收入与备注' },
    ],
  },

  onShow() {
    if (share.showPreview(this)) return;
    D.enterTab('profile');
    this.setData({ hasRecovery: Safety.exists() });
    if (this.data.inactive) this.setData({ inactive: false });
    this.refresh().catch(failure);
  },

  onHide() { this.setData({ inactive: true }); },

  async refresh() {
    const [students, sessions] = await Promise.all([store.getStudents(), store.getSessions()]);
    const income = sessions.reduce((sum, r) => sum + Number(r.amount), 0);
    let training = 0, meals = 0;
    D.visit('training', (list) => { if (T.summary(list).done) training++; });
    D.visit('meals', () => { meals++; });
    this.setData({ overview: {
      students: students.length, sessions: sessions.length, income: format.money(income), training, meals,
    } });
  },

  library() { openPage(this, { url: '/pages/exercise/exercise?manage=1' }); },
  goals() { openPage(this, { url: '/pages/goals/goals' }); },
  recipes() { openPage(this, { url: '/pages/recipes/recipes' }); },

  restore() { openPage(this, { url: '/pages/restore/restore' }); },

  backup: CsvShare.backup,
  toggleDetails() { this.setData({ details: !this.data.details }); },

  exportCsv(e) {
    return guard(this, async () => {
      D.requireSaved();
      const { kind, title } = this.data.exports[e.currentTarget.dataset.index];
      const rows = kind === 'tutoring' ? Export.tutoring(await store.getSessions()) : Export.diary(kind);
      if (rows.length < 2) return tip('暂无记录可导出');
      CsvShare.share(Export.csv(rows), title);
    });
  },

  clearData() {
    wx.showModal({
      title: '清空家教数据？', content: '仅删除全部学生和课时记录，保留训练、饮食和模板。此操作无法撤回。',
      confirmText: '继续', confirmColor: '#c43b43',
      success: (r) => {
        if (!r.confirm) return;
        wx.showModal({
          title: '最后确认', content: '确认已备份需要的课时明细，并清空家教数据？',
          confirmText: '确认清空', confirmColor: '#c43b43',
          success: (r2) => {
            if (r2.confirm) guard(this, async () => {
              await store.clearAll();
              await this.refresh();
              tip('已清空家教数据');
            });
          },
        });
      },
    });
  },
});
