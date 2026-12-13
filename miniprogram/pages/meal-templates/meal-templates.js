const D = require('../../utils/diary');
const M = require('../../utils/meals');
const { failure } = require('../../utils/local');

Page({
  data: { date: '', templates: [] },
  onLoad(o) { this.setData({ date: o.date }); },
  onShow() {
    try {
      const templates = D.templates('meals').map((row) => Object.assign({}, row, { label: M.describe([row]) }));
      this.setData({ templates });
    } catch (err) { failure(err); }
  },
  edit(e) {
    wx.navigateTo({ url: '/pages/meal-edit/meal-edit?mode=template&id=' + (e.currentTarget.dataset.id || '') });
  },
  use(e) {
    wx.navigateTo({ url: '/pages/meal-edit/meal-edit?mode=use&date=' + this.data.date + '&use=' + e.currentTarget.dataset.id });
  },
});
