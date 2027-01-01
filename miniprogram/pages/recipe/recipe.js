const share = require('../../utils/share');
const R = require('../../utils/recipes');
const F = require('../../utils/format');
const M = require('../../utils/meals');
const { openPage, guard, tip, failure } = require('../../utils/local');

Page({
  onShareAppMessage: share.onShareAppMessage,
  data: { id: '', item: null, missing: false },

  onLoad(query) {
    this.id = query && query.id ? String(query.id) : '';
    this.setData({ id: this.id });
  },

  onShow() { this.refresh(); },

  refresh() {
    try {
      const raw = this.id ? R.get('dish', this.id) : null;
      this.raw = raw;
      if (!raw) {
        if (this.data.item || !this.data.missing) this.setData({ item: null, missing: true });
        return;
      }
      this.setData({ item: R.dishDetail(raw), missing: false });
    } catch (error) { failure(error); }
  },

  back() { wx.navigateBack({ fail: () => tip('请点击左上角返回') }); },

  edit() {
    if (!this.data.item) return;
    openPage(this, { url: '/pages/recipe-edit/recipe-edit?id=' + this.id });
  },

  logMeal() {
    const item = this.data.item;
    if (!item) return;
    if (!item.hasNutrition) return tip('这道菜还没有营养估算，编辑后可记入饮食');
    const n = item.nutrition;
    const go = (index) => {
      if (!(index >= 0) || index >= M.slots.length) return;
      const query = [
        'date=' + F.todayStr(), 'slot=' + index, 'food=' + encodeURIComponent(item.name),
        'carb=' + (n.carb === '—' ? '' : n.carb), 'protein=' + (n.protein === '—' ? '' : n.protein),
        'fat=' + (n.fat === '—' ? '' : n.fat),
      ];
      openPage(this, { url: '/pages/meal-edit/meal-edit?' + query.join('&') });
    };
    if (!wx.showActionSheet) return go(0);
    wx.showActionSheet({ itemList: M.slots.slice(), success: (res) => go(res.tapIndex), fail: () => {} });
  },

  moveUp() { this.step(-1); },
  moveDown() { this.step(1); },
  step(delta) {
    if (!this.raw) return;
    try {
      const at = R.move('dish', this.id, delta);
      if (at === null) return tip(delta < 0 ? '已经是第一道菜谱' : '已经是最后一道菜谱');
      this.refresh();
    } catch (error) { failure(error); }
  },

  remove() {
    if (!this.raw || this.removing) return;
    this.removing = true;
    const name = this.raw.name || '未命名菜谱';
    wx.showModal({
      title: '删除这道菜谱？',
      content: '「' + name + '」将从菜谱库移除，无法撤销。',
      confirmText: '删除',
      confirmColor: '#be3f25',
      success: (res) => {
        if (!res.confirm) return;
        guard(this, () => {
          const item = R.remove('dish', this.id);
          if (!item) return tip('菜谱已不存在');
          R.dropImage(item.image);
          wx.navigateBack({ fail: () => { this.raw = null; this.refresh(); } });
        });
      },
      complete: () => { this.removing = false; },
    });
  },
});
