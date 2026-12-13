const format = require('../../utils/format');
const store = require('../../utils/store');
const D = require('../../utils/diary');
const T = require('../../utils/training');
const Export = require('../../utils/export');
const { guard, tip, failure } = require('../../utils/local');
const DemoData = require('../../utils/demo');

Page({
  data: {
    overview: { students: 0, sessions: 0, income: '¥0', training: 0, meals: 0 },
    exports: [
      { kind: 'tutoring', title: '家教课时', detail: '学生、时间、费率、收入与备注' },
      { kind: 'training', title: '训练明细', detail: '部位、动作、组次、重量与完成状态' },
      { kind: 'meals', title: '饮食记录', detail: '餐次、食物与三大营养素克数' },
    ],
  },

  onShow() { this.refresh().catch(failure); },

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

  exportCsv(e) {
    return guard(this, async () => {
      const { kind, title } = this.data.exports[e.currentTarget.dataset.index];
      const rows = kind === 'tutoring' ? Export.tutoring(await store.getSessions()) : Export.diary(kind);
      if (rows.length < 2) return tip('暂无记录可导出');
      const csv = Export.csv(rows);
      const fileName = title + '_' + format.todayStr() + '.csv';
      const copy = () => wx.setClipboardData({ data: csv, fail: () => tip('复制失败') });
      const share = () => {
        const fs = wx.getFileSystemManager();
        const filePath = wx.env.USER_DATA_PATH + '/' + fileName;
        fs.writeFile({
          filePath, data: csv, encoding: 'utf8',
          success: () => wx.shareFileMessage({
            filePath, fileName,
            fail: (error) => { if (!/cancel/.test(error.errMsg)) tip('文件分享失败，可改用复制'); },
            complete: () => fs.unlink({ filePath }),
          }),
          fail: () => tip('写入文件失败，请检查存储空间'),
        });
      };
      const canShare = typeof wx.shareFileMessage === 'function';
      wx.showActionSheet({
        itemList: canShare ? ['分享 CSV 文件', '复制 CSV 内容'] : ['复制 CSV 内容'],
        success: (res) => {
          try { if (canShare && res.tapIndex === 0) share(); else copy(); }
          catch (error) { failure(error); }
        },
      });
    });
  },

  loadDemo() {
    wx.showModal({
      title: '体验家教记账',
      content: '将加入 6 名示例学生和近期课时。不影响训练和饮食。',
      confirmText: '加载',
      success: (r) => {
        if (!r.confirm) return;
        guard(this, async () => {
          if ((await store.getStudents()).length || (await store.getSessions()).length) return tip('已有家教数据，已取消加载');
          const d = DemoData.generate(75);
          await store.importData(d.students, d.sessions);
          await this.refresh();
          tip('已加载家教示例');
        });
      },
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
