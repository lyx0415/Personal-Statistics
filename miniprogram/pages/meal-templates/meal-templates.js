const D = require('../../utils/diary');
const M = require('../../utils/meals');
const { failure, openPage } = require('../../utils/local');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: { date: '', templates: [] },
  onLoad(o) { this.setData({ date: o.date }); },
  onShow() {
    try {
      const templates = D.templates('meals').map((row) => Object.assign({}, row, { label: M.describe([row]) }));
      this.setData({ templates });
    } catch (err) { failure(err); }
  },
  edit(e) {
    openPage(this, { url: '/pages/meal-edit/meal-edit?mode=template&id=' + (e.currentTarget.dataset.id || '') });
  },
  use(e) {
    openPage(this, {
      url: '/pages/meal-edit/meal-edit?mode=use&date=' + this.data.date + '&use=' + e.currentTarget.dataset.id,
      events: { saved: (date, id) => this.getOpenerEventChannel().emit('saved', date, id) },
    });
  },
});
