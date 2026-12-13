const T = require('../../utils/training');
const D = require('../../utils/diary');
const { failure } = require('../../utils/local');

Page({
  data: { date: '', group: '', groups: ['我的', ...T.splits.map((s) => s[0])], plans: [] },

  onLoad(options) { this.setData({ date: options.date }); },

  onShow() {
    try {
      const mine = D.templates('training');
      const group = this.data.group || (mine.length ? '我的' : '三分化');
      const plans = (group === '我的' ? mine : T.plans(group)).map((p) => Object.assign({}, p, {
        description: p.items.map((item) => item.name + ' ×' + item.sets.length).join('  /  '),
        count: T.summary(p.items).total,
      }));
      this.setData({ group, plans });
    } catch (err) { failure(err); }
  },

  select(e) { this.setData({ group: e.currentTarget.dataset.group }); this.onShow(); },

  apply(e) {
    if (this.leaving) return;
    this.leaving = true;
    const plan = this.data.plans[e.currentTarget.dataset.i];
    this.getOpenerEventChannel().emit('apply', plan.items);
    wx.navigateBack();
  },

  edit(e) {
    const i = e.currentTarget.dataset.i;
    const plan = this.data.plans[i];
    const query = plan ? (this.data.group === '我的' ? '?id=' + plan.id :
      '?group=' + encodeURIComponent(this.data.group) + '&index=' + i) : '';
    wx.navigateTo({
      url: '/pages/routine/routine' + query,
      events: { saved: () => this.setData({ group: '我的' }) },
    });
  },

  remove(e) {
    const plan = this.data.plans[e.currentTarget.dataset.i];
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
