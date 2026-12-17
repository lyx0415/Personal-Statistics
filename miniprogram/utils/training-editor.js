const T = require('./training');
const D = require('./diary');
const F = require('./format');
const Guides = require('./guide-index');
const { tip, failure, openPage, warnOnExit } = require('./local');

function updateSummary(page, items) {
  const summary = T.summary(items);
  if (page.data.editPlan) return { summary };
  const days = page.data.days.map((d) => d.date === page.data.date ?
    { ...d, marked: !!items.length, value: summary.done } : d
  );
  return { summary, days, ...T.weekStats(days) };
}

function hints(page, items) {
  return items.map((item) => {
    const entry = page.memory && page.memory.get(T.keyOf(item));
    const complete = item.sets.every((s) => s.done);
    const guide = Guides.guideId(item);
    if (!entry) return { label: '', changed: false, complete, guide };
    const next = T.remember(item, entry.item, true);
    const changed = next.sets.some((s, i) =>
      s.weight !== item.sets[i].weight || s.reps !== item.sets[i].reps);
    return { complete, guide, label: entry.date.slice(5) + '  ·  ' + T.describe(entry.item), changed };
  });
}

// 迟到的失焦事件不能写到已换日、删除或重排后的组。
function locate(page, data) {
  const item = page.data.items[data.i];
  const set = item && item.sets[data.j];
  if (!set || (data.sid && data.sid !== set.id)) return null;
  return set;
}

module.exports = {
  getHints(items) { return hints(this, items); },
  viewGuide(e) {
    const item = this.data.items[e.currentTarget.dataset.i];
    const id = item && Guides.guideId(item);
    if (id && this.flush()) openPage(this, { url: '/pages/guide/guide?id=' + id });
  },

  // 输入期间只更新当前字段，连续按键合并写入。切日、离开、勾选前同步落盘。
  flush() {
    clearTimeout(this.saveTimer);
    if (!this.pending) return true;
    try {
      D.saveDay('training', this.data.date, this.data.items);
      this.pending = false;
      if (this.data.unsaved) this.setData({ unsaved: false });
      return true;
    } catch (err) {
      this.setData({ unsaved: true });
      failure(err);
      return false;
    }
  },

  commit(items, effect = null) {
    const patch = { items, hints: hints(this, items), effect, assist: null, ...updateSummary(this, items) };
    try {
      if (this.data.editPlan) {
        warnOnExit(this, true);
      } else {
        D.saveDay('training', this.data.date, items);
        clearTimeout(this.saveTimer);
        this.pending = false;
        patch.unsaved = false;
      }
      this.setData(patch);
      if (this.afterCommit) this.afterCommit(effect);
      return true;
    } catch (err) { failure(err); return false; }
  },

  revealAdded() {
    if (!this.focusItem || !wx.pageScrollTo) return;
    const id = this.focusItem;
    this.focusItem = '';
    if (this.data.items.some((item) => item.id === id)) {
      wx.pageScrollTo({ selector: '#movement-' + id, duration: 220, offsetTop: -8 });
    }
  },

  addExercise() {
    if (!this.flush()) return;
    const date = this.data.date || this.referenceDate || F.todayStr();
    openPage(this, {
      url: '/pages/exercise/exercise?date=' + date + (this.data.editPlan ? '&plan=1' : ''),
      events: { add: (items) => {
        if (this.data.date && this.data.date !== date) return tip('日期已改变，请重新选择');
        const hadItems = this.data.items.length > 0;
        if (this.commit(this.data.items.concat(items))) {
          if (hadItems || this.data.editPlan) this.focusItem = items[0].id;
          if (!this.data.editPlan) this.selectedDate = date;
          wx.navigateBack();
        }
      } },
    });
  },

  onSetFocus(e) {
    this.chosenField = null;
    this.showOptions(e.currentTarget.dataset);
  },

  showOptions(data, prefix) {
    const { i, j, field } = data;
    const set = locate(this, data);
    if (!set || !['weight', 'reps'].includes(field)) return;
    const item = this.data.items[i];
    const options = T.suggestions(item, j, field, this.memory, this.inputs, prefix, this.data.items);
    const unit = field === 'weight' ? 'kg' : item.unit;
    this.setData({ assist: options.length ? { i, j, sid: set.id, field, unit, options } : null });
  },

  hideOptions() { this.setData({ assist: null }); },

  chooseOption(e) {
    const active = this.data.assist;
    const { sid, value, field } = e.currentTarget.dataset;
    if (!active || sid !== active.sid || field !== active.field || !locate(this, active)) return;
    if (!active.options.some((x) => x.value === value)) return;
    this.chosenField = { sid, field };
    this.modify(active.i, (x) => {
      x.sets[active.j] = { ...x.sets[active.j], [field]: value };
    });
  },

  onSetInput(e) {
    const data = e.currentTarget.dataset;
    const { i, j, field } = data;
    const set = locate(this, data);
    if (!set || !['weight', 'reps'].includes(field)) return;
    this.chosenField = null;
    const item = this.data.items[i];
    const old = set[field];
    const v = e.detail.value;
    const decimal = field === 'weight' || item.unit === '分钟';
    if (decimal && (/^\d{0,5}\.$/.test(v) || (field === 'reps' && /^0(\.0)?$/.test(v)))) return v;
    if (!T.validNumber(v, field, item.unit)) {
      tip(field === 'weight' ? '重量最多两位小数' : item.unit === '分钟' ? '时长须为正数，最多两位小数' : '请填写正整数');
      return old;
    }
    if (v === old) return;
    const path = 'items[' + i + '].sets[' + j + '].' + field;
    this.setData({ [path]: v });
    this.showOptions(data, v);
    if (set.done) this.setData({ summary: T.summary(this.data.items) });
    if (this.data.editPlan) return warnOnExit(this, true);
    this.pending = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), 240);
  },

  onSetBlur(e) {
    const data = e.currentTarget.dataset;
    const { i, j, field } = data;
    if (!locate(this, data) || !['weight', 'reps'].includes(field)) return;
    if (this.chosenField && this.chosenField.sid === data.sid && this.chosenField.field === field) return;
    const v = e.detail.value;
    const item = this.data.items[i];
    if (v !== '' && v !== '.' && /^\d*\.?\d*$/.test(v) && T.validNumber(String(Number(v)), field, item.unit)) {
      this.onSetInput({ currentTarget: e.currentTarget, detail: { value: String(Number(v)) } });
    }
    if (v === '.' || (v && field === 'reps' && Number(v) === 0)) tip('无效数值，已保留上次输入');
    this.setData({
      ['items[' + i + '].sets[' + j + '].' + field]: this.data.items[i].sets[j][field],
      hints: hints(this, this.data.items),
    });
    this.flush();
  },

  modify(i, fn, effect) {
    const items = this.data.items.slice();
    if (!items[i]) return false;
    const item = { ...items[i], sets: items[i].sets.slice() };
    items[i] = item;
    fn(item, items);
    return this.commit(items, effect);
  },

  toggleSet(e) {
    const data = e.currentTarget.dataset;
    const { i, j } = data;
    const set = locate(this, data);
    if (!set || this.data.editPlan) return;
    const item = this.data.items[i];
    const complete = !set.done && item.sets.every((s) => s.done || s.id === set.id);
    this.modify(i, (x) => {
      x.sets[j] = { ...set, done: !set.done };
    }, set.done ? null : { set: set.id, exercise: complete ? item.id : '' });
  },

  finishExercise(e) {
    const i = Number(e.currentTarget.dataset.i);
    const item = this.data.items[i];
    if (this.data.editPlan || !item) return;
    const left = item.sets.filter((s) => !s.done).length;
    const finish = () => this.modify(i, (x) => {
      x.sets = x.sets.map((s) => ({ ...s, done: !!left }));
    }, left ? { exercise: item.id } : null);
    if (left === 1) return finish();
    wx.showModal({
      title: left ? '完成剩余 ' + left + ' 组？' : '撤销这个动作的全部勾选？',
      content: '「' + item.name + '」的重量和' + (item.unit === '次' ? '次数' : '时长') + '会保留。',
      confirmText: left ? '完成' : '撤销',
      success: (r) => { if (r.confirm) finish(); },
    });
  },

  useMemory(e) {
    const { i } = e.currentTarget.dataset;
    const item = this.data.items[i];
    const entry = this.memory.get(T.keyOf(item));
    if (!entry) return;
    const next = T.remember(item, entry.item, true);
    const fill = () => this.modify(i, (x) => { x.sets = next.sets; });
    const overwrite = item.sets.some((s, j) => ['weight', 'reps'].some((f) =>
      s[f] !== '' && s[f] !== next.sets[j][f]));
    if (!overwrite) return fill();
    wx.showModal({
      title: '用上次的数据替换？', content: '按组填入 ' + entry.date + ' 的数据。已完成的组和模板原件保持不变。',
      confirmText: '替换', success: (r) => { if (r.confirm) fill(); },
    });
  },

  fillSets(e) {
    const i = e.currentTarget.dataset.i;
    const item = this.data.items[i];
    const sets = item.sets.slice();
    let count = 0;
    for (let j = 1; j < sets.length; j++) {
      const prev = sets[j - 1];
      const s = sets[j];
      if (s.done) continue;
      const weight = s.weight || prev.weight;
      const reps = s.reps || prev.reps;
      if (weight === s.weight && reps === s.reps) continue;
      sets[j] = { ...s, weight, reps };
      count++;
    }
    if (!count) return tip('先填上一组，只补齐未完成组的空格');
    this.modify(i, (x) => { x.sets = sets; });
  },

  addSet(e) {
    const i = e.currentTarget.dataset.i;
    if (this.data.items[i].sets.length >= 99) return tip('每个动作最多 99 组');
    const sets = this.data.items[i].sets;
    const added = T.makeSet(sets[sets.length - 1]);
    this.modify(i, (item) => item.sets.push(added), { added: added.id });
  },

  removeSet(e) {
    const { i, j } = e.currentTarget.dataset;
    const item = this.data.items[i];
    if (!locate(this, e.currentTarget.dataset)) return;
    if (item.sets.length === 1) return this.removeExercise(i);
    const remove = () => this.modify(i, (x) => x.sets.splice(j, 1));
    if (!item.sets[j].done && !item.sets[j].weight && !item.sets[j].reps) return remove();
    wx.showModal({
      title: '删除第 ' + (Number(j) + 1) + ' 组？', content: item.name, confirmText: '删除', confirmColor: '#c43b43',
      success: (res) => { if (res.confirm) remove(); },
    });
  },

  removeExercise(i) {
    const x = this.data.items[i];
    wx.showModal({
      title: '移除动作？', content: '将移除「' + x.name + '」及其 ' + x.sets.length + ' 组数据。',
      confirmText: '移除', confirmColor: '#c43b43',
      success: (res) => { if (res.confirm) this.modify(i, (_, items) => items.splice(i, 1)); },
    });
  },

  progress(e) {
    const item = this.data.items[e.currentTarget.dataset.i];
    if (!this.data.editPlan && item && this.data.date) require('./progress').open(this, this.data.date, T.keyOf(item), item.name);
  },

  exerciseMenu(e) {
    if (!this.flush()) return;
    const i = Number(e.currentTarget.dataset.i);
    const x = this.data.items[i];
    const options = [['修改名称和部位', () => openPage(this, {
      url: '/pages/exercise/exercise?edit=1&name=' + encodeURIComponent(x.name) + '&part=' +
        encodeURIComponent(x.part) + '&unit=' + encodeURIComponent(x.unit),
      events: { rename: (patch) => {
        if (this.modify(i, (item) => Object.assign(item, patch))) wx.navigateBack();
      } },
    })]];
    const move = (delta) => this.modify(i, (_, items) => items.splice(i + delta, 0, items.splice(i, 1)[0]));
    if (i > 0) options.push(['向上移', () => move(-1)]);
    if (i < this.data.items.length - 1) options.push(['向下移', () => move(1)]);
    options.push(['移除动作', () => this.removeExercise(i)]);
    wx.showActionSheet({ itemList: options.map((a) => a[0]), success: (r) => options[r.tapIndex][1]() });
  },
};
