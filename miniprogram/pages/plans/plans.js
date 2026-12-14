const T = require('../../utils/training');
const D = require('../../utils/diary');
const { failure, openPage, tip } = require('../../utils/local');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: { date: '', plans: [], append: false },

  onLoad(options) { this.setData({ date: options.date || '', append: options.append === '1' }); },

  onShow() {
    try {
      this.templates = D.templates('training');
      this.setData({ plans: this.templates.map(T.planCard) });
    } catch (err) { failure(err); }
  },

  apply(e) {
    if (this.leaving) return;
    const plan = this.templates[e.currentTarget.dataset.i];
    if (!plan || !this.data.date) return tip('请从训练页选择日期后使用');
    const use = () => {
      this.leaving = true;
      this.getOpenerEventChannel().emit('apply', plan.items);
      setTimeout(() => { this.leaving = false; }, 500);
    };
    if (!this.data.append) return use();
    wx.showModal({
      title: '追加训练模板？',
      content: '保留 ' + this.data.date + ' 的记录，并加入「' + plan.name + '」的 ' + plan.items.length + ' 个动作。',
      confirmText: '追加', success: (r) => { if (r.confirm) use(); },
    });
  },

  edit(e) {
    const id = e.currentTarget.dataset.id;
    openPage(this, { url: '/pages/routine/routine?reference=' + this.data.date + (id ? '&id=' + id : '') });
  },

  moveFirst(e) {
    try {
      D.moveTemplateFirst('training', e.currentTarget.dataset.id);
      this.onShow();
      wx.pageScrollTo({ scrollTop: 0, duration: 200 });
    } catch (err) { failure(err); }
  },

  remove(e) {
    const plan = this.templates[e.currentTarget.dataset.i];
    wx.showModal({
      title: '删除模板？', content: '删除「' + plan.name + '」，保留已记录的训练。',
      confirmText: '删除', confirmColor: '#c43b43',
      success: (res) => {
        if (!res.confirm) return;
        try { D.removeTemplate('training', plan.id); this.onShow(); } catch (err) { failure(err); }
      },
    });
  },
});
