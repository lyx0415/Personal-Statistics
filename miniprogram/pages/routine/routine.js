const D = require('../../utils/diary');
const T = require('../../utils/training');
const editor = require('../../utils/training-editor');
const { tip, failure } = require('../../utils/local');

Page(Object.assign({}, editor, {
  data: { editPlan: true, id: '', name: '', items: [], summary: T.summary([]) },

  onLoad(options) {
    try {
      let plan = { name: '', items: [] };
      if (options.id) plan = D.templates('training').find((t) => t.id === options.id);
      if (options.date) plan.items = D.day('training', options.date);
      if (options.group) {
        plan = T.plans(decodeURIComponent(options.group))[Number(options.index)];
        plan.name = plan.group + ' · ' + plan.name;
      }
      this.setData({ id: options.id || '', name: plan.name });
      this.commit(T.copyPlan(plan.items));
      if (wx.enableAlertBeforeUnload) wx.enableAlertBeforeUnload({ message: '退出将放弃未保存的模板修改。' });
    } catch (err) { failure(err); }
  },

  nameInput(e) { this.setData({ name: e.detail.value }); },

  save() {
    if (this.leaving) return;
    const name = this.data.name.trim();
    if (!name || !this.data.items.length) return tip('请填写名称并添加动作');
    try {
      D.saveTemplate('training', { id: this.data.id, name, items: T.copyPlan(this.data.items) });
      this.leaving = true;
      if (wx.disableAlertBeforeUnload) wx.disableAlertBeforeUnload();
      this.getOpenerEventChannel().emit('saved');
      wx.navigateBack();
    } catch (err) { failure(err); }
  },
}));
