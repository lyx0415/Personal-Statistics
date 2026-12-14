const D = require('../../utils/diary');
const M = require('../../utils/meals');
const T = require('../../utils/training');
const F = require('../../utils/format');
const { failure } = require('../../utils/local');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: { days: [], hasMore: false, training: false, search: '', total: 0 },

  onLoad(o) {
    const training = o.kind === 'training';
    wx.setNavigationBarTitle({ title: training ? '训练历史' : '饮食历史' });
    this.setData({ training });
    this.all = [];
    try {
      D.visit(o.kind, (items, date) => {
        const info = training ? T.summary(items) : M.summary(items);
        const names = items.map((x) => training ? x.name : x.food).join('、');
        const tags = items.map((x) => training ? x.part : x.slot);
        const row = {
          date, day: F.fmtWeekday(F.parseDateStr(date)),
          title: training ? info.done + ' / ' + info.total + ' 组' : info.mealCount + ' 个餐次',
          detail: training ? (info.body || '仅计划，尚未完成') : M.describe(items) + (info.partial ? '（部分未填）' : ''),
          names: names.slice(0, 100),
        };
        this.all.push({ row, text: [date, names, ...tags].join(' ').toLowerCase() });
      });
      this.filter('');
    } catch (err) { failure(err); }
  },

  search(e) { this.filter(e.detail.value); },
  clear() { this.filter(''); },
  filter(search) {
    const words = search.trim().toLowerCase().split(/\s+/);
    this.matches = this.all.filter((x) => words.every((word) => x.text.includes(word)));
    this.setData({ search, total: this.matches.length });
    this.pageResults(30);
  },
  more() { this.pageResults(this.data.days.length + 30); },
  pageResults(n) {
    this.setData({ days: this.matches.slice(0, n).map((x) => x.row), hasMore: n < this.matches.length });
  },
  select(e) {
    if (this.leaving) return;
    this.leaving = true;
    this.getOpenerEventChannel().emit('selectDate', e.currentTarget.dataset.date);
    wx.navigateBack({ fail: () => { this.leaving = false; } });
  },
});
