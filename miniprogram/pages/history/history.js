const D = require('../../utils/diary');
const M = require('../../utils/meals');
const T = require('../../utils/training');
const F = require('../../utils/format');
const { failure } = require('../../utils/local');

Page({
  data: { days: [], hasMore: false, training: false },

  onLoad(o) {
    const training = o.kind === 'training';
    wx.setNavigationBarTitle({ title: training ? '训练历史' : '饮食历史' });
    this.setData({ training });
    this.all = [];
    try {
      D.visit(o.kind, (items, date) => {
        const info = training ? T.summary(items) : M.summary(items);
        this.all.push({
          date, day: F.fmtWeekday(F.parseDateStr(date)),
          title: training ? info.done + ' / ' + info.total + ' 组' : info.mealCount + ' 个餐次',
          detail: training ? (info.body || '仅计划，尚未完成') : M.describe(items) + (info.partial ? '（部分未填）' : ''),
          names: items.map((x) => training ? x.name : x.food).join('、').slice(0, 100),
        });
      });
      this.more();
    } catch (err) { failure(err); }
  },

  more() {
    const n = this.data.days.length + 30;
    this.setData({ days: this.all.slice(0, n), hasMore: n < this.all.length });
  },
  select(e) {
    if (this.leaving) return;
    this.leaving = true;
    this.getOpenerEventChannel().emit('selectDate', e.currentTarget.dataset.date);
    wx.navigateBack({ fail: () => { this.leaving = false; } });
  },
});
