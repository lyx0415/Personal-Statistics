const D = require('../../utils/diary');
const M = require('../../utils/meals');
const { tip, failure, uid } = require('../../utils/local');

function formOf(row) {
  const { food, carb, fat, protein } = row;
  return { food, carb, fat, protein };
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
      let slot = M.slots[Number(o.slot)] || M.slots[0];
      const presets = D.templates('meals');
      const patch = { date, slot, mode: o.mode || '', id: o.id || '', presets };
      if (o.id || o.use) {
        const list = template || o.use ? presets : D.day('meals', date);
        const row = list.find((x) => x.id === (o.use || o.id));
        if (!row) return tip('记录已不存在');
        slot = row.slot;
        Object.assign(patch, formOf(row), { slot, templateName: template ? row.name : '' });
      }
      const recent = [];
      let scanned = 0;
      if (!template && !o.id) {
        D.visit('meals', (rows, d) => {
          rows.slice().reverse().forEach((x) => {
            if (recent.filter((r) => r.slot === x.slot).length >= 4) return;
            if (!recent.some((r) => r.slot === x.slot && r.food === x.food)) {
              recent.push(Object.assign({}, x, { last: d.slice(5) }));
            }
          });
          if (recent.length === 16 || ++scanned >= 30) return false;
        }, date);
      }
      this.recent = recent;
      patch.recent = recent.filter((r) => r.slot === slot);
      patch.ready = true;
      this.setData(patch);
      wx.setNavigationBarTitle({
        title: template ? (o.id ? '编辑餐食模板' : '新建餐食模板') : (o.id ? '编辑饮食' : '记录饮食'),
      });
    } catch (err) { failure(err); }
  },

  selectSlot(e) {
    const slot = e.currentTarget.dataset.slot;
    this.setData({ slot, recent: this.recent.filter((r) => r.slot === slot) });
  },

  use(e) {
    const { source, index } = e.currentTarget.dataset;
    const patch = formOf(this.data[source][index]);
    const fill = () => this.setData(patch);
    if (!this.data.food && M.macros.every((m) => this.data[m.key] === '')) return fill();
    wx.showModal({
      title: '替换当前输入？', content: '仅替换表单里的食物和克数，保存后生效。', confirmText: '替换',
      success: (r) => { if (r.confirm) fill(); },
    });
  },

  input(e) { this.setData({ [e.currentTarget.dataset.field]: e.detail.value }); },
  toggleCopy(e) { this.setData({ saveCopy: e.detail.value }); },

  save() {
    if (this.leaving || !this.data.ready) return;
    const { date, id, mode, saveCopy, templateName } = this.data;
    const row = M.normalize(this.data);
    if (!row) return tip(!this.data.food.trim() ? '请填写吃了什么' : '克数请填非负数，最多两位小数');
    const name = templateName.trim() || row.food.slice(0, 20);
    try {
      if (mode === 'template') {
        D.saveTemplate('meals', Object.assign({ id, name }, row));
      } else {
        const list = D.day('meals', date);
        if (id) {
          const index = list.findIndex((r) => r.id === id);
          if (index === -1) return tip('记录已不存在');
          list[index] = Object.assign({ id }, row);
        } else {
          list.push(Object.assign({ id: uid() }, row));
        }
        D.saveDay('meals', date, list);
        if (saveCopy) {
          try { D.saveTemplate('meals', Object.assign({ name }, row)); }
          catch (err) {
            this.leaving = true;
            wx.showModal({
              title: '饮食已记录', content: '模板保存失败，请检查本机存储。无需重复记餐。',
              showCancel: false, success: () => wx.navigateBack({ delta: this.data.mode === 'use' ? 2 : 1 }),
            });
            return;
          }
        }
      }
      this.leaving = true;
      wx.navigateBack({ delta: mode === 'use' ? 2 : 1 });
    } catch (err) { failure(err); }
  },

  remove() {
    const { id, date, mode } = this.data;
    if (!id) return;
    wx.showModal({
      title: mode === 'template' ? '删除餐食模板？' : '删除这条饮食？',
      content: mode === 'template' ? '不会影响已保存的饮食记录。' : date + ' · ' + this.data.food,
      confirmText: '删除', confirmColor: '#c43b43',
      success: (r) => {
        if (!r.confirm || this.leaving) return;
        try {
          if (mode === 'template') D.removeTemplate('meals', id);
          else D.saveDay('meals', date, D.day('meals', date).filter((x) => x.id !== id));
          this.leaving = true;
          wx.navigateBack();
        } catch (err) { failure(err); }
      },
    });
  },
});
