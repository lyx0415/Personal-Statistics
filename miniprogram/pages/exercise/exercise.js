const T = require('../../utils/training');
const D = require('../../utils/diary');
const { tip, failure } = require('../../utils/local');

Page({
  data: {
    parts: T.parts, units: T.units, filters: ['全部', ...T.parts], filter: '全部', search: '',
    name: '', part: '胸部', unit: '次', count: '1', weight: '', reps: '', editing: false,
    selected: [], list: [], custom: false,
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
    const recent = [];
    try {
      D.visit('training', (rows, date) => {
        for (const x of rows) {
          if (recent.some((p) => p.name === x.name && p.part === x.part)) continue;
          if (!x.sets.some((s) => s.done)) continue;
          recent.push(Object.assign({}, x, {
            sets: x.sets.filter((s) => s.done), last: date.slice(5) + ' · ' + T.describe(x),
          }));
        }
        if (recent.length >= 12) return false;
      }, o.date);
    } catch (err) { failure(err); }
    this.library = recent.concat(T.exercises.filter((x) => !recent.some((p) => p.name === x.name && p.part === x.part)))
      .map((x, i) => Object.assign({}, x, { index: i }));
    this.filterList();
  },

  filterList() {
    const { filter, search, selected } = this.data;
    const list = this.library.filter((x) => (filter === '全部' || x.part === filter) && x.name.includes(search.trim()))
      .map((x) => Object.assign({}, x, { checked: selected.includes(x.index) }));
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
    this.setData({ custom, name: this.data.search, part: this.data.filter === '全部' ? '胸部' : this.data.filter });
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
    if (custom) {
      if (!name.trim()) return tip('请填写动作名称');
      if (editing) channel.emit('rename', { name: name.trim(), part });
      else {
        if (!/^\d{1,2}$/.test(count) || !Number(count)) return tip('组数请填写 1 至 99');
        if (!T.validNumber(weight, 'weight', unit) || !T.validNumber(reps, 'reps', unit)) return tip('请检查重量与次数或时长');
        channel.emit('add', [T.makeExercise({ name: name.trim(), part, unit, weight, reps }, Number(count))]);
      }
    } else {
      if (!selected.length) return tip('请选择动作');
      const items = selected.map((index) => {
        const x = this.library[index];
        return x.sets ? T.copyPlan([x])[0] : T.makeExercise(x, x.part === '有氧' ? 1 : 3);
      });
      channel.emit('add', items);
    }
    this.leaving = true;
    wx.navigateBack();
  },
});
