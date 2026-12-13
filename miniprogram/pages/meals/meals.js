const D = require('../../utils/diary');
const M = require('../../utils/meals');
const F = require('../../utils/format');
const { failure } = require('../../utils/local');

Page(Object.assign({}, D.navigation, {
  kind: 'meals',
  data: { date: '', days: [], groups: [], values: [], loggedDays: 0, partial: false, mealCount: 0 },

  onShow() {
    this.changeDay(!this.data.date || this.data.date === this.data.today ? F.todayStr() : this.data.date);
  },

  changeDay(date) {
    try {
      const week = D.week(this.kind, date, (list) => list.length);
      const summary = M.summary(D.day(this.kind, date));
      summary.groups.forEach((g) => {
        g.items = g.items.map((row) => Object.assign({}, row, { detail: M.describe([row]) }));
      });
      this.setData(Object.assign(week, summary, { loggedDays: week.days.filter((d) => d.marked).length }));
    } catch (err) { failure(err); }
  },

  edit(e) {
    const { index, id } = e.currentTarget.dataset;
    wx.navigateTo({ url: '/pages/meal-edit/meal-edit?date=' + this.data.date + '&slot=' + index + '&id=' + (id || '') });
  },

  templates() { wx.navigateTo({ url: '/pages/meal-templates/meal-templates?date=' + this.data.date }); },
}));
