const D = require('../../utils/diary');
const M = require('../../utils/meals');
const Memory = require('../../utils/food-memory');
const N = require('../../utils/nutrition');
const { tip, failure, uid, warnOnExit } = require('../../utils/local');

function formOf(row) {
  const { food, carb = '', protein = '', fat = '', grams = '' } = row;
  return { food, carb, protein, fat, grams };
}

function decodeQuery(value) {
  const text = String(value == null ? '' : value);
  try { return decodeURIComponent(text); } catch (err) { return text; }
}

// 从食材详情或菜谱详情「记入今日饮食」进入时，预填食物名与每份营养。
function prefillFromQuery(query) {
  if (!query || !query.food) return null;
  const food = decodeQuery(query.food).trim();
  if (!food) return null;
  const patch = { food: food.slice(0, 60) };
  for (const key of ['carb', 'protein', 'fat', 'grams']) {
    const value = query[key] == null ? '' : String(query[key]).trim();
    if (value !== '' && M.validGrams(value)) patch[key] = String(Number(value));
  }
  return patch;
}

Page({
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    slots: M.slots, macros: M.macros, id: '', slot: M.slots[0], food: '',
    carb: '', fat: '', protein: '', date: '', mode: '', templateName: '', grams: '',
    suggestions: [], tabs: [], shelf: '', expanded: false, matchCount: 0, scaleFrom: '', kcal: '',
    saveCopy: false, ready: false,
  },

  onLoad(o) {
    try {
      const date = o.date || '';
      const template = o.mode === 'template';
      if (!template && !D.dateOK(date)) return tip('请返回选择有效的记录日期');
      const slot = M.slots[Number(o.slot)] || M.slots[0];
      this.presets = D.templates('meals');
      const patch = { date, slot, mode: o.mode || '', id: o.id || '' };
      const filled = !template && !o.id && !o.use ? prefillFromQuery(o) : null;
      if (o.id || o.use) {
        const list = template || o.use ? this.presets : D.day('meals', date);
        const row = list.find((x) => x.id === (o.use || o.id));
        if (!row) return tip('记录已不存在');
        Object.assign(patch, this.fillValues(row), { slot: row.slot, templateName: template ? row.name : '' });
      }
      this.entries = [];
      if (!template) this.loadMemory(date, o.id);
      if (filled) Object.assign(patch, filled, { kcal: N.energy({ ...patch, ...filled }) });
      this.setData({ ...patch, ...(!o.id && !o.use ? this.quick(patch.slot, '', false, date) : {}), ready: true });
      wx.setNavigationBarTitle({
        title: template ? (o.id ? '编辑餐食模板' : '新建餐食模板') : (o.id ? '编辑饮食' : '记录饮食'),
      });
    } catch (err) { failure(err); }
  },

  loadMemory(date, id) {
    const result = Memory.build(this.presets, date, id);
    this.entries = result.entries;
    this.shelfSlot = null;
    if (result.incomplete) tip('部分历史读取失败，仍可手动填写');
  },

  quick(slot, food, expanded = false, date = this.data.date, mode, limit = 12) {
    if (!this.entries.length) return { tabs:[], shelf:'', suggestions:[], matchCount:0, expanded:false };
    if (this.shelfSlot !== slot) {
      this.shelves = Memory.shelves(this.entries, slot, date);
      this.shelfSlot = slot;
    }
    const tabs = food.trim() ? [] : this.shelves.map(({ id, label }) => ({ id, label }));
    const list = tabs.length && (this.shelves.find((x) => x.id === mode) || this.shelves[0]);
    return {
      ...Memory.suggest(this.entries, slot, food, date, expanded ? limit : 2, list),
      expanded, tabs, shelf:list ? list.id : '',
    };
  },

  shelf(e) {
    const { slot, date } = this.data;
    this.setData(this.quick(slot, '', false, date, e.currentTarget.dataset.id));
  },

  more() {
    const { slot, food, expanded, shelf, date, suggestions, matchCount } = this.data;
    if (expanded && suggestions.length < matchCount) {
      this.setData(this.quick(slot, food, true, date, shelf, suggestions.length + 12));
    }
  },

  focusFood() {
    if (this.entries.length) this.setData(this.quick(this.data.slot, this.data.food));
  },

  expand() {
    this.setData(this.quick(this.data.slot, this.data.food, !this.data.expanded, this.data.date, this.data.shelf));
  },

  hideSuggestions() { this.setData({ suggestions: [], matchCount: 0 }); },

  selectSlot(e) {
    const slot = e.currentTarget.dataset.slot;
    if (slot === this.data.slot) return;
    this.setData({ slot, ...this.quick(slot, this.data.food) });
    if (this.data.food || this.data.id) warnOnExit(this, true);
  },

  fillValues(row) {
    const patch = formOf(row);
    this.source = patch.grams && M.macros.some(({ key }) => patch[key] !== '') ? patch : null;
    return { ...patch, kcal: N.energy(patch), scaleFrom: this.source ? row.grams : '', scaleError: false };
  },

  use(e) {
    const row = this.data.suggestions[e.currentTarget.dataset.index];
    if (!row || this.confirming) return;
    const fill = () => {
      this.setData({ ...this.fillValues(row), suggestions: [], matchCount: 0 });
      warnOnExit(this, true);
    };
    if (!this.data.grams && M.macros.every((m) => this.data[m.key] === '') && !this.data.id) return fill();
    this.confirming = true;
    wx.showModal({
      title: '替换当前输入？', content: '食物、重量和营养将换成所选记录，仍记在' + this.data.slot + '。', confirmText: '替换',
      success: (r) => { if (r.confirm) fill(); },
      complete: () => { this.confirming = false; },
    });
  },

  input(e) {
    const field = e.currentTarget.dataset.field;
    const v = e.detail.value;
    const macro = M.macros.some((m) => m.key === field);
    if ((macro || field === 'grams') && !M.validGrams(v) && !/^\d{0,5}\.$/.test(v)) {
      tip('克数最多五位整数、两位小数');
      return this.data[field];
    }
    const patch = { [field]: v };
    if (field === 'food') Object.assign(patch, this.quick(this.data.slot, v));
    if (macro || field === 'grams') {
      if (macro) {
        // 手填任一营养素后停止联动，继续修改重量也不会覆盖手填值。
        this.source = null;
        Object.assign(patch, { scaleFrom: '', scaleError: false });
      } else if (this.source) {
        const values = N.scale(this.source, v);
        Object.assign(patch, values || {}, { scaleError: !!v && !values });
      }
      patch.kcal = patch.scaleError ? '' : N.energy({ ...this.data, ...patch });
    }
    this.setData(patch);
    warnOnExit(this, true);
  },

  toggleCopy(e) {
    this.setData({ saveCopy: e.detail.value });
    warnOnExit(this, true);
  },

  notifySaved(id) {
    if (this.data.mode !== 'template' && this.getOpenerEventChannel) {
      this.getOpenerEventChannel().emit('saved', this.data.date, id || '');
    }
  },

  leave(delta = 1, id) {
    warnOnExit(this, false);
    this.leaving = true;
    this.notifySaved(id);
    wx.navigateBack({ delta });
  },

  save(e) {
    if (this.leaving || this.confirming || !this.data.ready) return;
    const { date, id, mode, saveCopy, templateName } = this.data;
    if (this.data.scaleError || (this.data.grams && Number(this.data.grams) <= 0)) {
      return tip('请检查食物重量和换算范围');
    }
    const row = M.normalize(this.data);
    if (!row) return tip(!this.data.food.trim() ? '请填写吃了什么' : '克数请填非负数，最多两位小数');
    const name = templateName.trim() || row.food.slice(0, 20);
    const more = !id && !mode && e && e.currentTarget.dataset.more;
    try {
      if (mode === 'template' || saveCopy) {
        if (D.templates('meals').some((p) => p.id !== id && p.name === name && p.slot === row.slot)) {
          return tip('这餐已有同名模板，请换个名称');
        }
      }
      if (mode === 'template') {
        D.saveTemplate('meals', { id, name, ...row });
        return this.leave();
      }
      const list = D.day('meals', date);
      if (id && !list.some((r) => r.id === id)) return tip('记录已不存在');
      if (list.some((r) => r.id !== id && M.matches(r, row))) {
        this.confirming = true;
        wx.showModal({
          title: '这餐已有相同记录',
          content: row.slot + '已有相同食物和克数，继续会重复计入。',
          confirmText: '继续保存',
          success: (r) => { if (r.confirm) this.writeMeal(row, name, more); },
          complete: () => { this.confirming = false; },
        });
        return;
      }
      this.writeMeal(row, name, more);
    } catch (err) { failure(err); }
  },

  writeMeal(row, name, more) {
    const { date, id, mode, saveCopy } = this.data;
    const delta = mode === 'use' ? 2 : 1;
    try {
      const list = D.day('meals', date);
      const savedId = id || uid();
      if (id) {
        const index = list.findIndex((r) => r.id === id);
        if (index === -1) return tip('记录已不存在');
        list[index] = { id, ...row };
      } else {
        list.push({ id: savedId, ...row });
      }
      D.saveDay('meals', date, list);
      this.leaving = true;
      warnOnExit(this, false);
      if (saveCopy) {
        try {
          D.saveTemplate('meals', { name, ...row });
          this.presets = D.templates('meals');
        } catch (err) {
          wx.showModal({
            title: '饮食已记录', content: '模板保存失败，请检查本机存储。无需重复记餐。',
            showCancel: false, success: () => this.leave(delta, savedId),
          });
          return;
        }
      }
      if (more) {
        this.notifySaved(savedId);
        this.loadMemory(date);
        this.setData({
          ...this.fillValues({ food: '', carb: '', fat: '', protein: '' }),
          saveCopy: false, templateName: '', ...this.quick(row.slot, ''),
        });
        this.leaving = false;
        tip('已记入' + row.slot + '，可继续添加');
        return;
      }
      this.leave(delta, savedId);
    } catch (err) { failure(err); }
  },

  remove() {
    const { id, date, mode } = this.data;
    if (!id || this.leaving) return;
    wx.showModal({
      title: mode === 'template' ? '删除餐食模板？' : '删除这条饮食？',
      content: mode === 'template' ? '不会影响已保存的饮食记录。' : date + ' · ' + this.data.food,
      confirmText: '删除', confirmColor: '#c43b43',
      success: (r) => {
        if (!r.confirm || this.leaving) return;
        try {
          if (mode === 'template') D.removeTemplate('meals', id);
          else D.saveDay('meals', date, D.day('meals', date).filter((x) => x.id !== id));
          this.leave();
        } catch (err) { failure(err); }
      },
    });
  },
});
