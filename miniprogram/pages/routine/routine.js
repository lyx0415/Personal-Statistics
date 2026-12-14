const D = require('../../utils/diary');
const T = require('../../utils/training');
const F = require('../../utils/format');
const editor = require('../../utils/training-editor');
const { tip, failure, warnOnExit } = require('../../utils/local');

Page(Object.assign({}, editor, {
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: { editPlan: true, id: '', name: '', items: [], summary: T.summary([]), hints: [], effect: null, ready: false },

  onLoad(options) {
    try {
      this.referenceDate = options.date || options.reference || F.todayStr();
      try { this.inputs = T.history(this.referenceDate).inputs; }
      catch (error) { tip('历史读取失败，仍可手动填写'); }
      const plan = options.id ? D.templates('training').find((t) => t.id === options.id) : {
        name: '', items: options.date ? D.day('training', options.date) : [],
      };
      if (!plan) return tip('模板已删除');
      const items = T.copyPlan(plan.items);
      this.setData({ id: plan.id || '', name: plan.name, items, summary: T.summary(items), ready: true });
      wx.setNavigationBarTitle({ title: plan.id ? '编辑训练模板' : '新建训练模板' });
    } catch (err) { failure(err); }
  },

  onShow() { this.revealAdded(); },

  nameInput(e) {
    this.setData({ name: e.detail.value });
    warnOnExit(this, true);
  },

  save() {
    if (this.leaving || !this.data.ready) return;
    const name = this.data.name.trim();
    if (!name) return tip('请填写模板名称');
    if (!this.data.items.length) return tip('请至少添加一个动作');
    try {
      const id = this.data.id;
      if (D.templates('training').some((x) => x.id !== id && x.name === name)) return tip('已有同名模板，请换个名称');
      D.saveTemplate('training', { id, name, items: T.copyPlan(this.data.items) });
      this.leaving = true;
      warnOnExit(this, false);
      wx.navigateBack();
    } catch (err) { failure(err); }
  },
}));
