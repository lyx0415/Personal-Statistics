const F = require('../../utils/format');
const T = require('../../utils/training');
const D = require('../../utils/diary');
const editor = require('../../utils/training-editor');
const { tip, failure } = require('../../utils/local');

Page(Object.assign({}, D.navigation, editor, {
  kind: 'training',
  data: { editPlan: false, date: '', items: [], days: [], summary: T.summary([]), trained: 0, last: null },

  onShow() {
    const today = F.todayStr();
    this.changeDay(!this.data.date || this.data.date === this.data.today ? today : this.data.date);
  },

  changeDay(date) {
    try {
      const week = D.week(this.kind, date, (items) => T.summary(items).done);
      const items = D.day(this.kind, date);
      let last = null;
      if (!items.length) {
        D.visit(this.kind, (list, d) => {
          const completed = list.map((x) => Object.assign({}, x, { sets: x.sets.filter((s) => s.done) }))
            .filter((x) => x.sets.length);
          if (!completed.length) return;
          this.previous = completed;
          last = { date: d, body: T.summary(completed).body };
          return false;
        }, date);
      }
      this.setData(Object.assign(week, {
        items, summary: T.summary(items), trained: week.days.filter((d) => d.value).length, last,
      }));
    } catch (err) { failure(err); }
  },

  choosePlan() {
    wx.navigateTo({
      url: '/pages/plans/plans?date=' + this.data.date,
      events: { apply: (items) => this.apply(items) },
    });
  },

  apply(items) {
    const date = this.data.date;
    const append = () => {
      if (this.data.date !== date) return tip('日期已变更，请重新选择模板');
      if (this.commit(this.data.items.concat(T.copyPlan(items)))) tip('已加入，完成后点勾');
    };
    if (!this.data.items.length) return append();
    wx.showModal({
      title: '追加到当天？', content: '保留已有记录，再加入 ' + items.length + ' 个动作。',
      confirmText: '追加', success: (r) => { if (r.confirm) append(); },
    });
  },

  repeatLast() { this.apply(this.previous); },
  saveAsPlan() { wx.navigateTo({ url: '/pages/routine/routine?date=' + this.data.date }); },
}));
