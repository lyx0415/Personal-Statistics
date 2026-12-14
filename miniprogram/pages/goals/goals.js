const M = require('../../utils/meals');
const N = require('../../utils/nutrition');
const { tip, failure, warnOnExit } = require('../../utils/local');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: { macros: M.macros, form: {}, kcal: '', ready: false },
  onLoad() {
    try {
      const form = N.goals();
      this.setData({ form, kcal: N.energy(form), ready: true });
    } catch (error) { failure(error); }
  },
  input(e) {
    const { key } = e.currentTarget.dataset;
    const value = e.detail.value;
    if (!M.validGrams(value) && !/^\d{0,5}\.$/.test(value)) {
      tip('请输入克数，最多两位小数');
      return this.data.form[key];
    }
    const form = { ...this.data.form, [key]: value };
    this.setData({ form, kcal: N.energy(form) });
    warnOnExit(this, true);
  },
  save() {
    if (!this.data.ready || this.leaving) return;
    try {
      if (!N.saveGoals(this.data.form)) return tip('目标请填正数，取消目标请留空');
      this.leaving = true;
      warnOnExit(this, false);
      wx.navigateBack({ fail: () => { this.leaving = false; tip('已保存，请返回饮食页'); } });
    } catch (error) { failure(error); }
  },
});
