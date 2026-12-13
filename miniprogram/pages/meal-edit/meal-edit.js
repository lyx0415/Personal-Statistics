const D = require('../../utils/diary');
const M = require('../../utils/meals');
const { tip, failure, uid, warnOnExit } = require('../../utils/local');

function formOf(row) {
  const { food, carb, fat, protein } = row;
  return { food, carb, fat, protein };
}

function recentMeals(date) {
  const recent = [];
  let scanned = 0;
  D.visit('meals', (rows, d) => {
    rows.slice().reverse().forEach((x) => {
      if (recent.filter((r) => r.slot === x.slot).length >= 4) return;
      if (!recent.some((r) => r.slot === x.slot && r.food === x.food)) {
        recent.push({ ...x, last: d.slice(5) });
      }
    });
    if (recent.length === 16 || ++scanned >= 30) return false;
  }, date);
  return recent;
}

Page({
  data: {
    slots: M.slots, macros: M.macros, id: '', slot: M.slots[0], food: '',
    carb: '', fat: '', protein: '', date: '', mode: '', templateName: '', presets: [], recent: [],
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
      if (o.id || o.use) {
        const list = template || o.use ? this.presets : D.day('meals', date);
        const row = list.find((x) => x.id === (o.use || o.id));
        if (!row) return tip('记录已不存在');
        Object.assign(patch, formOf(row), { slot: row.slot, templateName: template ? row.name : '' });
      }
      this.recent = [];
      if (!template && !o.id) {
        try { this.recent = recentMeals(date); }
        catch (err) { tip('近期记录读取失败，仍可手动填写'); }
      }
      this.setData({ ...patch, ...this.quick(patch.slot), ready: true });
      wx.setNavigationBarTitle({
        title: template ? (o.id ? '编辑餐食模板' : '新建餐食模板') : (o.id ? '编辑饮食' : '记录饮食'),
      });
    } catch (err) { failure(err); }
  },

  quick(slot) {
    const presets = this.presets.filter((x) => x.slot === slot).concat(this.presets.filter((x) => x.slot !== slot));
    const recent = this.recent.filter((r) => r.slot === slot && !presets.some((p) => M.matches(p, r)));
    return { presets, recent };
  },

  selectSlot(e) {
    const slot = e.currentTarget.dataset.slot;
    if (slot === this.data.slot) return;
    this.setData({ slot, ...this.quick(slot) });
    if (this.data.food || this.data.id) warnOnExit(this, true);
  },

  use(e) {
    const { source, index } = e.currentTarget.dataset;
    const patch = formOf(this.data[source][index]);
    const fill = () => {
      this.setData(patch);
      warnOnExit(this, true);
    };
    if (!this.data.food && M.macros.every((m) => this.data[m.key] === '')) return fill();
    wx.showModal({
      title: '替换当前输入？', content: '只替换食物和克数，仍记在' + this.data.slot + '。', confirmText: '替换',
      success: (r) => { if (r.confirm) fill(); },
    });
  },

  input(e) {
    const field = e.currentTarget.dataset.field;
    const v = e.detail.value;
    if (M.macros.some((m) => m.key === field) && !M.validGrams(v) && !/^\d{0,5}\.$/.test(v)) {
      tip('克数最多五位整数、两位小数');
      return this.data[field];
    }
    this.setData({ [field]: v });
    warnOnExit(this, true);
  },

  toggleCopy(e) {
    this.setData({ saveCopy: e.detail.value });
    warnOnExit(this, true);
  },

  leave(delta = 1) {
    warnOnExit(this, false);
    this.leaving = true;
    if (this.data.mode !== 'template' && this.getOpenerEventChannel) {
      this.getOpenerEventChannel().emit('saved', this.data.date);
    }
    wx.navigateBack({ delta });
  },

  save(e) {
    if (this.leaving || this.confirming || !this.data.ready) return;
    const { date, id, mode, saveCopy, templateName } = this.data;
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
      if (id) {
        const index = list.findIndex((r) => r.id === id);
        if (index === -1) return tip('记录已不存在');
        list[index] = { id, ...row };
      } else {
        list.push({ id: uid(), ...row });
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
            showCancel: false, success: () => this.leave(delta),
          });
          return;
        }
      }
      if (more) {
        this.setData({ food: '', carb: '', fat: '', protein: '', saveCopy: false, templateName: '', ...this.quick(row.slot) });
        this.leaving = false;
        tip('已记入' + row.slot + '，可继续添加');
        return;
      }
      this.leave(delta);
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
