const P = require('../../utils/progress');
const D = require('../../utils/diary');
const F = require('../../utils/format');
const { matches } = require('../../utils/exercise-catalog');

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    ranges:P.ranges, range:1, choosing:false, search:'', list:[], groups:[], metrics:[],
    points:[], chart:null, current:null, loaded:false,
  },

  onLoad(o) {
    const date = D.dateOK(o.date) ? o.date : F.todayStr();
    const end = P.endOfPeriod(date);
    this.setData({ end, range:o.all === '1' ? 3 : 1 });
    try { this.entries = P.collect(end); }
    catch (error) { this.setData({ error:true }); return; }
    this.catalog = this.entries.map(({ name, part, unit, days, group }, index) => ({
      index, name, part, unit, group, count:days.length, recent:days[days.length - 1].date,
    }));
    this.setData({ loaded:true, groups:this.catalog.filter((x) => x.group) });
    if (!this.entries.length) return;
    this.choose(0);
    if (this.getOpenerEventChannel) this.getOpenerEventChannel().on('focus', (key, name) => {
      const index = this.entries.findIndex((x) => x.key === key);
      if (index !== -1) this.choose(index);
      else if (key) this.setData({ unmatched:true, name:name || '该动作', count:0, chart:null, points:[], indexSelected:-1 });
    });
  },

  choose(index) {
    const entry = this.entries[index];
    if (!entry) return;
    this.entry = entry;
    this.setData({ ...this.catalog[index], indexSelected:index, choosing:false, search:'', unmatched:false, metrics:entry.metrics });
    this.render(entry.primary, this.data.range);
  },
  select(e) { this.choose(e.currentTarget.dataset.index); },
  toggle() {
    if (this.data.choosing) return this.setData({ choosing:false });
    this.setData({ choosing:true, search:'' });
    this.filter('');
  },
  search(e) { this.filter(e.detail.value); },
  filter(search) {
    this.filtered = this.catalog.filter((x) => !x.group && matches(x, search));
    this.setData({ search, list:this.filtered.slice(0, 24), total:this.filtered.length });
  },
  moreChoices() { this.setData({ list:this.filtered.slice(0, this.data.list.length + 24) }); },
  metric(e) { this.render(e.currentTarget.dataset.key, this.data.range); },
  period(e) { this.render(this.data.metricKey, Number(e.currentTarget.dataset.index)); },

  render(key, range) {
    const start = P.rangeStart(this.data.end, range);
    const metric = this.entry.metrics.find((m) => m.key === key);
    if (!metric) return;
    const { chart, points } = P.series(this.entry, key, start);
    this.all = points;
    this.setData({
      range, metricKey:key, metricLabel:metric.label, suffix:metric.unit,
      start:start || this.entry.days[0].date, chart, current:chart && chart.last,
      points:points.slice(-12).reverse(),
    });
  },

  inspect(e) {
    if (this.all.length < 2) return;
    const x = e.detail.x;
    const all = this.all;
    wx.createSelectorQuery().in(this).select('.plot').boundingClientRect((rect) => {
      if (!rect || !rect.width || all !== this.all) return;
      const offset = (x - rect.left) * 100 / rect.width;
      const closest = all.reduce((a, b) => Math.abs(a.x - offset) < Math.abs(b.x - offset) ? a : b);
      this.setData({ current:closest });
    }).exec();
  },

  more() { this.setData({ points:this.all.slice(-(this.data.points.length + 20)).reverse() }); },
  openDay(e) { D.switchDay(this, 'training', e.currentTarget.dataset.date); },
});
