const Guides = require('../../utils/guide-index');
const Plans = require('../../utils/guide-plans');
const { openPage } = require('../../utils/local');
const { dateOK } = require('../../utils/diary');
const { todayStr } = require('../../utils/format');

const batch = 20;
Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    areas: Guides.areas, stages: Guides.stages, stage: 0, area: 0, search: '',
    tabs: ['分类查找', '按训练日'], tab: 0, list: [], count: 0, filtered: false,
    days: Plans.plans.map((p) => p.title), day: 0, plan: null, date: '', dateLabel: '',
    showTop: false, all: false, featured: true, allCount: Guides.guides.length,
  },

  onLoad({ date }) {
    if (dateOK(date)) this.setData({ date, dateLabel: date === todayStr() ? '今天' : date });
    this.filter();
  },
  filter(patch = {}) {
    const { stage, area, search, all } = { ...this.data, ...patch };
    const featured = !all && !stage && !search.trim();
    const results = Guides.search(stage, area, search);
    this.matches = featured ? Guides.selection(area) : results;
    this.setData({
      ...patch, featured, allCount:results.length, filtered: !!(stage || area || search), count: this.matches.length,
      list: this.matches.slice(0, batch).map(Plans.row),
    });
  },
  choose(e) {
    const { field, index } = e.currentTarget.dataset;
    const i = Number(index);
    if (field !== 'stage' && field !== 'area') return;
    if (!(field === 'stage' ? Guides.stages : Guides.areas)[i]) return;
    this.filter({ [field]: i === this.data[field] ? 0 : i, all:false });
  },
  input(e) { this.filter({ search: e.detail.value }); },
  clear() { this.filter({ search: '' }); },
  reset() { this.filter({ stage: 0, area: 0, search: '', all: false }); },
  toggleAll() { this.filter({ all:!this.data.all }); },
  more() {
    const n = this.data.list.length;
    if (this.data.tab || n >= this.matches.length) return;
    this.setData({ list: this.data.list.concat(this.matches.slice(n, n + batch).map(Plans.row)) });
  },
  onReachBottom() { this.more(); },
  onPageScroll({ scrollTop }) {
    const showTop = scrollTop > 520;
    if (showTop !== this.data.showTop) this.setData({ showTop });
  },
  top() { wx.pageScrollTo({ scrollTop: 0, duration: 180 }); },
  switchTab(e) {
    const tab = Number(e.currentTarget.dataset.index);
    if (![0, 1].includes(tab) || this.data.tab === tab) return;
    this.setData({ tab, plan: Plans.describe(Plans.plans[this.data.day]) });
  },
  chooseDay(e) {
    const day = Number(e.currentTarget.dataset.index);
    if (!Plans.plans[day]) return;
    this.setData({ day, plan: Plans.describe(Plans.plans[day]) });
  },
  open(e) {
    const { id } = e.currentTarget.dataset;
    if (!Guides.get(id)) return;
    const { tab, plan, date } = this.data;
    const url = '/pages/guide/guide?id=' + id + (date ? '&date=' + date : '') +
      (tab ? '&plan=' + plan.key : '');
    openPage(this, {
      url,
      events: { add: (item) => {
        if (!date || !Guides.get(item)) return;
        const fromPlan = tab && plan.work.some((x) => x.id === item);
        this.getOpenerEventChannel().emit('add', fromPlan ? { id:item, planKey:plan.key } : { id:item });
      } },
    });
  },
  addPlan() {
    if (this.data.date && this.data.tab) {
      this.getOpenerEventChannel().emit('add', { planKey: this.data.plan.key });
    }
  },
});
