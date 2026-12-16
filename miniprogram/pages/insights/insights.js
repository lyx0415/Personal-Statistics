const share = require('../../utils/share');
const F = require('../../utils/format');
const D = require('../../utils/diary');
const M = require('../../utils/meals');
const N = require('../../utils/nutrition');
const P = require('../../utils/progress');
const T = require('../../utils/training');
const R = require('../../utils/month-report');
const { tip } = require('../../utils/local');

const metrics = {
  training: [{ key: 'done', label: '组数', unit: '组' }, { key: 'volume', label: '容量', unit: 'kg' }],
  meals: M.macros.map((m) => ({ ...m, unit: 'g' })).concat({ key:'kcal', label:'热量', unit:'千卡' }),
};

Page({
  ...require('../../utils/swipe').daily,
  kind: 'insights',
  onTabItemTap: D.onTabItemTap,
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  data: {
    week: ['一', '二', '三', '四', '五', '六', '日'],
    cells: [], date: '', today: '', section: 'training', metric: 0,
    training: null, meals: null, distribution: [], averages: [], chart: null,
  },

  onShow() {
    if (share.showPreview(this)) return;
    const { date, section } = D.showDay(this);
    this.refresh(date, section || this.data.section);
  },
  onHide() { this.swipeCancel(); this.setData({ inactive: true }); },

  refresh(date, section = this.data.section, motion = '') {
    if (!D.dateOK(date)) return tip('请选择有效日期');
    // 某个板块读取失败时，另一个板块仍可使用。失败的一侧不能伪装成空记录。
    try { this.training = R.trainingReport(D.month('training', date)); }
    catch (err) { this.training = null; }
    try { this.meals = R.mealsReport(D.month('meals', date)); }
    catch (err) { this.meals = null; }
    try { this.goals = N.goals(); this.goals.kcal = N.energy(this.goals); }
    catch (err) { this.goals = {}; tip('营养目标读取失败'); }
    const ym = date.slice(0, 7);
    this.setData({
      today: F.todayStr(), ym, title: F.fmtMonth(ym), motion, inactive: false,
      cells: R.cells(date, this.training, this.meals),
      training: this.training && this.training.counts, meals: this.meals && this.meals.counts,
      distribution: this.training ? this.training.distribution : [],
      exercises: this.training ? this.training.exercises.slice(0, 3) : [],
      exerciseCount: this.training ? this.training.exercises.length : 0,
      averageKcal: this.meals ? this.meals.averageKcal : '',
      averages: this.meals ? this.meals.averages : [],
      ...this.selected(date), ...this.chart(section, this.data.section === section ? this.data.metric : 0, date),
    });
  },

  selected(date) {
    const d = F.parseDateStr(date);
    const i = d.getDate() - 1;
    return {
      date, dayIndex:i, label: F.fmtDay(d) + ' · ' + F.fmtWeekday(d),
      workout: this.training && this.training.daily[i], food: this.meals && this.meals.daily[i],
    };
  },

  chart(section, metric, date = this.data.date) {
    const { key, unit } = metrics[section][metric];
    const chart = R.trend(this[section], key, this.goals[key]);
    const range = section === 'meals' ? R.detailRange(chart, F.parseDateStr(date).getDate() - 1) : null;
    return { section, metrics: metrics[section], metric, unit, chart, range };
  },
  shiftRange(e) {
    const { range, chart, dayIndex } = this.data;
    const step = Number(e.currentTarget.dataset.step);
    if (!range || (step < 0 ? !range.start : range.end === chart.bars.length)) return;
    const next = Math.min(chart.bars.length - 1, Math.max(0, dayIndex + step * range.span));
    this.changeDay(chart.bars[next].date);
  },
  selectSection(e) {
    const section = e.currentTarget.dataset.section;
    if (section !== this.data.section) this.setData(this.chart(section, 0));
  },
  selectMetric(e) { this.setData(this.chart(this.data.section, Number(e.currentTarget.dataset.index))); },
  moreExercises() {
    const count = this.data.exercises.length + 20;
    this.setData({ exercises: this.training.exercises.slice(0, count) });
  },
  progress(e) {
    const { part, index } = e.currentTarget.dataset;
    const item = this.data.exercises[index];
    P.open(this, this.data.date, part || (item && T.keyOf(item)), part || (item && item.name));
  },
  openWorkout(e) { D.switchDay(this, 'training', e.currentTarget.dataset.date); },
  pick(e) { this.changeDay(e.currentTarget.dataset.date); },
  changeDay(date, motion = '') {
    if (!D.dateOK(date)) return;
    if (date.slice(0, 7) !== this.data.ym) return this.refresh(date, this.data.section, motion);
    const selected = this.selected(date);
    if (this.data.section === 'meals') selected.range = R.detailRange(this.data.chart, selected.dayIndex);
    this.setData({ ...selected, motion });
  },
  pickMonth(e) {
    const [year, month] = e.detail.value.split('-').map(Number);
    const d = F.parseDateStr(this.data.date);
    this.refresh(R.move(this.data.date, (year - d.getFullYear()) * 12 + month - 1 - d.getMonth()));
  },
  shift(e) { this.refresh(R.move(this.data.date, Number(e.currentTarget.dataset.step))); },
  today() { this.refresh(F.todayStr()); },
  open(e) { D.switchDay(this, e.currentTarget.dataset.kind, this.data.date); },
});
