const share = require('../../utils/share');
// pages/calendar/calendar.js 家教账本：月历 + 本月概览 + 今日课程提醒
const format = require('../../utils/format');
const store = require('../../utils/store');
const D = require('../../utils/diary');
const { failure, openPage } = require('../../utils/local');

function compact(v) {
  if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return String(Math.round(v * 100) / 100);
}

Page({
  ...require('../../utils/swipe').monthly,
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  data: {
    weekdays: ['日', '一', '二', '三', '四', '五', '六'],
    year: 0,
    month: 0,
    monthTitle: '',
    cells: [],
    todayIncome: '¥0',
    todayCount: 0,
    todayHours: '0',
    monthIncome: '¥0',
    monthHours: '0',
    monthCount: '0',
    todayLessons: [],
    noStudent: false,
  },

  onLoad() {
    const n = new Date();
    this.setData({ year: n.getFullYear(), month: n.getMonth() + 1 });
  },

  onShow() {
    if (share.showPreview(this)) return;
    const changed = D.enterTab('calendar');
    if (this.data.inactive) this.setData({ inactive: false, motion: '' });
    if (changed) return this.backToday();
    this.refresh().catch(failure);
  },

  onHide() { this.swipeCancel(); this.setData({ inactive: true }); },
  onTabItemTap() {
    if (!this.data.sharePreview && this.data.otherMonth) this.backToday();
  },

  async refresh() {
    const [students, sessions] = await Promise.all([store.getStudents(), store.getSessions()]);
    const { year, month } = this.data;
    this.buildCells(sessions, year, month);
    this.buildTodayLessons(students);
    this.setData({ noStudent: students.length === 0 });
  },

  buildCells(sessions, year, month) {
    const byDate = {};
    let mIncome = 0;
    let mHours = 0;
    let mCount = 0;
    const ym = `${year}-${format.pad2(month)}`;
    sessions.forEach((r) => {
      const g = (byDate[r.date] = byDate[r.date] || { income: 0, count: 0 });
      g.income += Number(r.amount || 0);
      g.count += 1;
      if (r.date.slice(0, 7) === ym) {
        mIncome += Number(r.amount || 0);
        mHours += Number(r.hours || 0);
        mCount += 1;
      }
    });

    const first = new Date(year, month - 1, 1);
    const startWeekday = first.getDay();
    const today = format.todayStr();
    const cells = [];
    const slots = Math.ceil((startWeekday + new Date(year, month, 0).getDate()) / 7) * 7;
    for (let i = 0; i < slots; i++) {
      const d = new Date(year, month - 1, 1 - startWeekday + i);
      const dateStr = format.toDateStr(d);
      const g = byDate[dateStr] || { income: 0, count: 0 };
      cells.push({
        date: dateStr,
        day: d.getDate(),
        income: g.income > 0 ? compact(g.income) : '',
        narrow: compact(g.income).length > 6,
        count: g.count || 0,
        isToday: dateStr === today,
        inMonth: d.getMonth() === month - 1,
        hasData: g.count > 0,
        weekend: d.getDay() === 0 || d.getDay() === 6,
      });
    }

    // 今日收入（hero 大数字）
    const todayAgg = byDate[today] || { income: 0, count: 0 };
    let todayHours = 0;
    sessions.forEach((r) => {
      if (r.date === today) todayHours += Number(r.hours || 0);
    });

    this.setData({
      otherMonth: ym !== today.slice(0, 7),
      monthTitle: `${year}年${month}月`,
      cells,
      todayIncome: format.money(todayAgg.income),
      todayCount: todayAgg.count,
      todayHours: format.fmtHours(todayHours),
      monthIncome: format.money(mIncome),
      monthHours: format.fmtHours(mHours),
      monthCount: String(mCount),
    });
  },

  buildTodayLessons(students) {
    const t = new Date();
    const weekdayName = '周' + format.WEEKDAYS[t.getDay()];
    const lessons = students
      .filter((s) => s.classTime && s.classTime.indexOf(weekdayName) >= 0)
      .map((s) => ({ id: s.id, name: s.name, subject: s.subject, classTime: s.classTime }));
    this.setData({ todayLessons: lessons });
  },

  prevMonth() { this.stepMonth(-1); },
  nextMonth() { this.stepMonth(1); },
  stepMonth(step, motion = '') {
    const d = new Date(this.data.year, this.data.month - 1 + step, 1);
    this.setData({ year: d.getFullYear(), month: d.getMonth() + 1, motion });
    this.refresh().catch(failure);
  },

  backToday() {
    const n = new Date();
    this.setData({ year: n.getFullYear(), month: n.getMonth() + 1, motion: '' });
    this.refresh().catch(failure);
  },

  onDayTap(e) {
    const date = e.currentTarget.dataset.date;
    openPage(this, { url: `/pages/day-detail/day-detail?date=${date}` });
  },

  goStudents() { openPage(this, { url: '/pages/students/students' }); },
  goStats() { openPage(this, { url: '/pages/stats/stats' }); },

  goAdd() {
    if (this.data.noStudent) return openPage(this, { url: '/pages/student-edit/student-edit' });
    openPage(this, { url: `/pages/day-detail/day-detail?date=${format.todayStr()}` });
  },
});
