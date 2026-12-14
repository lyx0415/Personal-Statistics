// pages/stats/stats.js 统计图表页：收入趋势 / 科目分布 / 学生排行 / 星期分布
const format = require('../../utils/format');
const store = require('../../utils/store');
const stats = require('../../utils/stats');
const Charts = require('../../utils/charts');
const { failure, tip } = require('../../utils/local');

function amountLabel(v) {
  return v >= 10000 ? compact(v) : String(Math.round(v * 100) / 100);
}

// 轴标签压缩：>=10000 用万，>=1000 用 k
function compact(v) {
  if (v >= 10000) return (v / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  if (v >= 1000) return (v / 1000).toFixed(1).replace(/\.0$/, '') + 'k';
  return String(Math.round(v));
}

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    ranges: [
      { key: '7d', label: '近7天' },
      { key: '30d', label: '近30天' },
      { key: 'week', label: '本周' },
      { key: 'month', label: '本月' },
      { key: 'all', label: '全部' },
    ],
    rangeIndex: 1,
    from: '',
    to: '',
    rangeText: '',
    hero: { incomeText: '¥0', count: 0, hoursText: '0', sessions: 0, studentCount: 0 },
    subjectLegend: [],
    isEmpty: false,
  },

  onShow() {
    this.refresh();
  },

  rangeBounds(key) {
    const today = new Date();
    const t = format.todayStr();
    switch (key) {
      case '7d': return { from: format.toDateStr(format.addDays(today, -6)), to: t };
      case '30d': return { from: format.toDateStr(format.addDays(today, -29)), to: t };
      case 'week': {
        // 本周：周一 00:00 → 今天
        const day = today.getDay();
        const diff = day === 0 ? 6 : day - 1;
        return { from: format.toDateStr(format.addDays(today, -diff)), to: t };
      }
      case 'month': return { from: format.toDateStr(format.monthRange(today.getFullYear(), today.getMonth() + 1).first), to: t };
      default: return { from: '', to: '' };
    }
  },

  onRangeTap(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    if (idx === -1) {
      const bounds = this.data.from && this.data.to ? {} : this.rangeBounds('30d');
      this.setData(Object.assign({ rangeIndex: -1 }, bounds));
      this.refreshCustom();
      return;
    }
    this.setData({ rangeIndex: idx });
    this.refresh();
  },

  onFromPick(e) {
    this.setData({ from: e.detail.value });
    this.refreshCustom();
  },

  onToPick(e) {
    this.setData({ to: e.detail.value });
    this.refreshCustom();
  },

  refreshCustom() {
    // 自定义范围：把已选起止作为过滤依据
    this.setData({ rangeIndex: -1 });
    if (this.data.from > this.data.to) {
      this.setData({ isEmpty: true, rangeText: '日期范围无效', hero: { incomeText: '—', hoursText: '—', sessions: 0, studentCount: 0 } });
      tip('开始日期不能晚于结束日期');
      return;
    }
    this.applyRange(null, this.data.from, this.data.to).catch(failure);
  },

  async refresh() {
    const r = this.data.ranges[this.data.rangeIndex];
    if (!r) return this.refreshCustom();
    const b = this.rangeBounds(r.key);
    this.setData({ from: b.from, to: b.to });
    this.applyRange(r, b.from, b.to).catch(failure);
  },

  async applyRange(r, from, to) {
    const sessions = await store.getSessions();
    const filtered = stats.filterByRange(sessions, from || undefined, to || undefined);
    this.computeAndDraw(filtered, r ? r.key : 'custom', from, to);
  },

  computeAndDraw(filtered, key, from, to) {
    const agg = stats.aggregate(filtered);

    let rangeText;
    if (key === 'all') rangeText = '全部时间';
    else if (key === 'custom') rangeText = `${from} ~ ${to}`;
    else rangeText = this.data.ranges.find((r) => r.key === key).label;

    this.setData({
      hero: {
        incomeText: format.money(agg.income),
        hoursText: format.fmtHours(agg.hours),
        sessions: agg.count,
        studentCount: agg.studentCount,
      },
      rangeText,
      isEmpty: agg.count === 0,
    });

    // 趋势数据
    const { monthly, points } = stats.rangeTrend(filtered, from, to);
    this.setData({ monthly });
    const trend = points.map((p) => ({
      x: monthly ? p.month.slice(2).replace('-', '/') : this.trendLabel(p.date, points.length),
      y: p.income,
    }));

    // 分布数据
    const subject = stats.subjectBreakdown(filtered);
    const student = stats.studentBreakdown(filtered).slice(0, 8);
    const weekday = stats.weekdayBreakdown(filtered);

    const subjectLegend = subject.map((s, i) => ({
      label: s.label,
      count: s.count,
      pct: s.pct,
      amountText: format.money(s.income),
      color: Charts.CATEGORICAL[i % Charts.CATEGORICAL.length],
    }));

    this.setData({ subjectLegend });

    clearTimeout(this.timer);
    if (!agg.count) return;
    this.timer = setTimeout(() => {
      this.drawCharts(trend, subject, student, weekday);
    }, 60);
  },

  onUnload() { clearTimeout(this.timer); },

  trendLabel(dateStr, nDays) {
    const d = format.parseDateStr(dateStr);
    if (nDays <= 7) return format.fmtWeekday(d);
    return `${d.getMonth() + 1}/${d.getDate()}`;
  },

  drawCharts(trend, subject, student, weekday) {
    const chartData = subject.map((s, i) => ({
      label: s.label,
      value: s.income,
      color: Charts.CATEGORICAL[i % Charts.CATEGORICAL.length],
    }));
    const stuData = student.map((s) => ({ label: s.label, value: s.income }));
    const wdData = weekday.map((w) => ({ label: w.label, value: w.income }));

    this.renderCanvas('trendChart', (ctx, w, h) =>
      Charts.drawLine(ctx, w, h, { data: trend, color: Charts.PALETTE.blue, formatY: compact })
    );
    this.renderCanvas('subjectChart', (ctx, w, h) =>
      Charts.drawDonut(ctx, w, h, {
        data: chartData,
        centerSub: '总收入',
        formatY: amountLabel,
      })
    );
    this.renderCanvas('studentChart', (ctx, w, h) =>
      Charts.drawBars(ctx, w, h, { data: stuData, horizontal: true, formatY: amountLabel })
    );
    this.renderCanvas('weekdayChart', (ctx, w, h) =>
      Charts.drawBars(ctx, w, h, { data: wdData, barColor: Charts.PALETTE.orange, formatY: compact })
    );
  },

  renderCanvas(id, drawFn) {
    const query = wx.createSelectorQuery().in(this);
    query
      .select('#' + id)
      .fields({ node: true, size: true })
      .exec((res) => {
        if (!res || !res[0] || !res[0].node) return;
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        let dpr = 2;
        try {
          dpr = wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio;
        } catch (e) { /* ignore */ }
        canvas.width = res[0].width * dpr;
        canvas.height = res[0].height * dpr;
        ctx.scale(dpr, dpr);
        ctx.clearRect(0, 0, res[0].width, res[0].height);
        drawFn(ctx, res[0].width, res[0].height);
      });
  },
});
