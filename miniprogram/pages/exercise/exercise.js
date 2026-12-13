const T = require('../../utils/training');
const F = require('../../utils/format');
const { tip, failure } = require('../../utils/local');

Page({
  data: {
    parts: T.parts, units: T.units, filters: ['全部', ...T.parts], filter: '全部', search: '',
    name: '', part: '胸部', unit: '次', count: '1', weight: '', reps: '', editing: false,
    selected: [], list: [], custom: false, forPlan: false,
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
    this.setData({ forPlan: o.plan === '1' });
    this.memory = new Map();
    try { this.memory = T.history(o.date || F.todayStr()).byExercise; }
    catch (err) { failure(err); }
    const recent = Array.from(this.memory.values(), ({ date, item }) => ({
      ...item, last: date.slice(5) + '  ·  ' + T.describe(item),
    }));
    this.library = recent.concat(T.exercises.filter((x) => !this.memory.has(T.keyOf(x))))
      .map((x, i) => ({ ...x, index: i }));
    this.filterList();
  },

  filterList() {
    const { filter, search, selected } = this.data;
    const list = this.library.filter((x) => (filter === '全部' || x.part === filter) && x.name.toLowerCase().includes(search.trim().toLowerCase()))
      .map(({ index, name, part, unit, last }) => ({ index, name, part, unit, last: last || '', checked: selected.includes(index) }));
    this.setData({ list });
  },

  choosePart(e) { this.setData({ filter: e.currentTarget.dataset.part }); this.filterList(); },
  input(e) {
    const key = e.currentTarget.dataset.field;
    this.setData({ [key]: e.detail.value });
    if (key === 'search') this.filterList();
  },
  pick(e) { this.setData({ [e.currentTarget.dataset.field]: e.currentTarget.dataset.value }); },
  custom() {
    const custom = !this.data.custom;
    if (!custom) return this.setData({ custom });
    this.setData({ custom, name: this.data.name || this.data.search,
      part: this.data.filter === '全部' ? this.data.part : this.data.filter });
  },

  toggle(e) {
    const i = Number(e.currentTarget.dataset.index);
    const selected = this.data.selected.slice();
    if (selected.includes(i)) selected.splice(selected.indexOf(i), 1);
    else selected.push(i);
    this.setData({ selected });
    this.filterList();
  },

  submit() {
    if (this.leaving) return;
    const { custom, editing, name, part, unit, count, weight, reps, selected } = this.data;
    const channel = this.getOpenerEventChannel();
    const items = selected.map((index) => {
      const x = this.library[index];
      if (!x.sets) return T.makeExercise(x, x.part === '有氧' ? 1 : 3);
      // 计划留空的字段在开练当天再填，否则创建模板时的重量会被当作固定目标。
      if (this.data.forPlan) return T.makeExercise(x, x.sets.length);
      return T.copyPlan([x])[0];
    });
    if (custom) {
      if (!name.trim()) return tip('请填写动作名称');
      if (!T.parts.includes(part) || !T.units.includes(unit)) return tip('请选择部位和单位');
      if (editing) channel.emit('rename', { name: name.trim(), part });
      else {
        if (!/^\d{1,2}$/.test(count) || !Number(count)) return tip('组数请填写 1 至 99');
        if (!T.validNumber(weight, 'weight', unit) || !T.validNumber(reps, 'reps', unit)) return tip('请检查重量与次数或时长');
        const item = T.makeExercise({ name: name.trim(), part, unit, weight, reps }, Number(count));
        const entry = this.memory.get(T.keyOf(item));
        if (items.some((x) => T.keyOf(x) === T.keyOf(item))) return tip('已选择该动作，请返回动作库确认');
        items.push(entry && !this.data.forPlan ? T.remember(item, entry.item) : item);
        channel.emit('add', items);
      }
    } else {
      if (!selected.length) return tip('请选择动作');
      channel.emit('add', items);
    }
    this.leaving = true;
    setTimeout(() => { this.leaving = false; }, 500);
  },
});
