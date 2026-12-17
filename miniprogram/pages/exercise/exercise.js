const T = require('../../utils/training');
const F = require('../../utils/format');
const L = require('../../utils/exercise-library');
const catalog = require('../../utils/exercise-catalog');
const Guides = require('../../utils/guide-index');
const { tip, failure, openPage } = require('../../utils/local');

const batch = 28;
const initial = { name: '', part: '胸部', unit: '次', count: String(T.DEFAULT_SETS), weight: '', reps: '', libraryId: '', retry: false };

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    ...initial, parts: T.parts, units: T.units, filters: ['全部', '最近', '自建', ...T.parts],
    filter: '全部', search: '', editing: false, selected: [], list: [], matches: 0,
    custom: false, forPlan: false, review: false, manage: false,
  },

  onLoad(o) {
    if (o.edit) {
      wx.setNavigationBarTitle({ title: '修改动作' });
      this.setData({
        editing: true, custom: true, name: decodeURIComponent(o.name),
        part: decodeURIComponent(o.part), unit: decodeURIComponent(o.unit),
      });
      return;
    }
    const manage = o.manage === '1';
    if (manage) wx.setNavigationBarTitle({ title: '我的动作库' });
    this.setData({ forPlan: o.plan === '1', manage, filter: manage ? '自建' : '全部' });
    this.memory = new Map();
    this.counts = new Map();
    try { this.memory = T.history(o.date || F.todayStr()).byExercise; }
    catch (err) { tip('历史读取失败，仍可选择动作'); }
    this.refresh();
  },

  // 重建索引时按动作身份还原多选顺序，编辑自建动作时跟随其 ID。
  refresh(patch = {}) {
    const selected = this.data.selected.map((i) => this.library[i]);
    let custom = [];
    try { custom = L.read(); }
    catch (err) { failure(err); }
    this.library = L.merge(custom, this.memory);
    const indices = [...new Set(selected.map((old) => this.library.findIndex((x) =>
      old.id ? old.id === x.id : T.keyOf(old) === T.keyOf(x))).filter((i) => i >= 0))];
    this.setData({ ...patch, selected: indices, total: this.library.length });
    this.filterList();
  },

  filterList(limit = batch) {
    const { filter, search, selected, review } = this.data;
    const items = review ? selected.map((i) => this.library[i]) : this.library.filter((x) =>
      (filter === '全部' || (filter === '最近' && x.last) || (filter === '自建' && x.id) || x.part === filter) &&
      catalog.matches(x, search));
    const list = items.slice(0, limit).map((x) => {
      const order = selected.indexOf(x.index) + 1;
      const defaults = x.count ? x.count + ' 组  ' + T.formatSet(x, x.unit) : '';
      return {
        index: x.index, name: x.name, part: x.part, unit: x.unit, order, saved: !!x.id,
        count: this.counts.get(T.keyOf(x)) || L.defaultCount(x),
        last: x.last || '', detail: x.last || defaults, guide: Guides.guideId(x),
      };
    });
    this.setData({ list, matches: items.length });
  },
  more() { this.filterList(this.data.list.length + batch); },
  viewGuide(e) {
    const index = Number(e.currentTarget.dataset.index);
    const x = this.library[index];
    const id = x && Guides.guideId(x);
    if (!id) return;
    const canPick = !this.data.manage && !this.data.selected.includes(index);
    openPage(this, {
      url: '/pages/guide/guide?id=' + id + (canPick ? '&pick=1' : ''),
      events: { pick: () => {
        if (this.library[index] !== x || !canPick || this.data.selected.includes(index)) return;
        this.setData({ selected: this.data.selected.concat(index) });
        this.filterList(Math.max(batch, this.data.list.length));
        wx.navigateBack();
      } },
    });
  },
  onReachBottom() {
    if (!this.data.custom && this.data.matches > this.data.list.length) this.more();
  },
  top() { if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 }); },
  review() {
    if (this.data.manage) return;
    this.setData({ review: !this.data.review });
    this.filterList();
    this.top();
  },
  adjustCount(e) {
    const { row, step } = e.currentTarget.dataset;
    const x = this.data.list[row];
    if (!this.data.review || !x) return;
    const count = x.count + Number(step);
    if (count < 1 || count > 99) return tip('每个动作可设 1 至 99 组');
    this.counts.set(T.keyOf(x), count);
    this.setData({ ['list[' + row + '].count']: count });
  },
  choosePart(e) { this.setData({ filter: e.currentTarget.dataset.part }); this.filterList(); },
  input(e) {
    const key = e.currentTarget.dataset.field;
    this.setData({ [key]: e.detail.value });
    if (key === 'search') this.filterList();
  },
  clearSearch() { this.setData({ search: '' }); this.filterList(); },
  pick(e) {
    const { field, value } = e.currentTarget.dataset;
    this.setData({ [field]: value });
    if (field === 'part' && !this.data.reps && !this.data.libraryId && !this.choseUnit) {
      this.setData({ unit: value === '有氧' ? '分钟' : value === '拉伸' ? '秒' : '次' });
    }
    if (field === 'unit') this.choseUnit = true;
  },
  custom() {
    this.choseUnit = false;
    if (this.data.custom) {
      this.refresh({ custom: false, ...initial });
    } else {
      const { filter, search } = this.data;
      this.setData({
        ...initial, custom: true, name: search, part: T.parts.includes(filter) ? filter : initial.part,
        unit: filter === '有氧' ? '分钟' : filter === '拉伸' ? '秒' : '次',
      });
    }
    this.top();
  },

  editSaved(e) {
    const x = this.library[e.currentTarget.dataset.index];
    if (!x || !x.id) return;
    const { id, name, part, unit, weight, reps, count } = x;
    this.setData({ custom: true, libraryId: id, name, part, unit, weight, reps, count: String(count) });
    this.top();
  },

  removeSaved() {
    const id = this.data.libraryId;
    if (!id) return;
    wx.showModal({
      title: '从自建动作中移除？', content: '保留以往训练和模板，已完成的动作仍能在最近记录中找到。',
      confirmText: '移除', confirmColor: '#c43b43',
      success: (r) => {
        if (!r.confirm) return;
        try {
          L.remove(id);
          this.refresh({ ...initial, custom: false, review: false });
          this.top();
        } catch (error) { failure(error); }
      },
    });
  },

  toggle(e) {
    if (this.data.manage) return this.editSaved(e);
    const i = Number(e.currentTarget.dataset.index);
    if (!this.library[i]) return;
    const selected = this.data.selected.slice();
    if (selected.includes(i)) {
      this.counts.delete(T.keyOf(this.library[i]));
      selected.splice(selected.indexOf(i), 1);
    } else selected.push(i);
    this.setData({ selected, review: this.data.review && !!selected.length });
    this.filterList(Math.max(batch, this.data.list.length));
  },

  saveLibrary() {
    try {
      const { item, error } = L.save(this.data, this.data.libraryId);
      if (error) return tip(error);
      // 父页落盘失败时可原地重试，不重复建库。
      this.setData({ libraryId: item.id, retry: !this.data.libraryId || this.data.retry });
      return item;
    } catch (error) { failure(error); }
  },

  saveOnly() {
    const item = this.saveLibrary();
    if (!item) return;
    this.refresh({ ...initial, filter: '自建', custom: false, review: false, search: '' });
    this.top();
    tip('已存入自建动作');
  },

  submit() {
    if (this.leaving) return;
    const { custom, editing, name, part, selected, forPlan } = this.data;
    if (this.data.manage) return this.saveOnly();
    const channel = this.getOpenerEventChannel();
    if (editing) {
      if (!name.trim()) return tip('请填写动作名称');
      channel.emit('rename', { name: name.trim(), part });
    } else {
      const items = selected.map((index) => {
        const x = this.library[index];
        return L.toExercise(x, this.memory, forPlan, this.counts.get(T.keyOf(x)));
      });
      if (custom) {
        if (items.some((x) => T.keyOf(x) === T.keyOf(this.data))) return tip('已选择该动作，请返回动作库确认');
        const saved = this.saveLibrary();
        if (!saved) return;
        const item = T.makeExercise(saved, saved.count);
        const entry = this.memory.get(T.keyOf(item));
        items.push(entry && !forPlan ? T.remember(item, entry.item) : item);
      }
      if (!items.length) return tip('请选择动作');
      channel.emit('add', items);
    }
    this.leaving = true;
    setTimeout(() => { this.leaving = false; }, 500);
  },
});
