const share = require('../../utils/share');
const R = require('../../utils/recipes');
const F = require('../../utils/format');
const M = require('../../utils/meals');
const { openPage, guard, tip, failure } = require('../../utils/local');

const BLANK = { kcal: '—', carb: '—', protein: '—', fat: '—' };

Page({
  onShareAppMessage: share.onShareAppMessage,
  data: {
    id: '', item: null, missing: false, noSauce: false,
    view: { kcal: '—', carb: '—', protein: '—', fat: '—', shares: [], hasEnergy: false, noSauceActive: false },
    portion: '100',
    portionView: BLANK,
  },

  onLoad(query) {
    this.id = query && query.id ? String(query.id) : '';
    this.setData({ id: this.id });
  },

  onShow() { this.refresh(); },

  refresh() {
    try {
      const raw = this.id ? R.get('food', this.id) : null;
      this.raw = raw;
      if (!raw) {
        if (this.data.item || !this.data.missing) this.setData({ item: null, missing: true });
        return;
      }
      const item = R.foodDetail(raw);
      const patch = { item, missing: false };
      if (this.portionId !== this.id) {
        this.portionId = this.id;
        patch.portion = item.defaultPortion;
        patch.noSauce = false;
      }
      if (!item.hasSauce) patch.noSauce = false;
      this.setData(patch);
      this.updateView();
    } catch (error) { failure(error); }
  },

  // 当前生效的营养值：普通显示原值，开启去酱后使用扣除酱料的值。
  active() {
    const item = this.data.item;
    if (!item) return null;
    return this.data.noSauce && item.noSauce ? item.noSauce : item.base;
  },

  updateView() {
    const item = this.data.item;
    if (!item) return;
    const active = this.active();
    this.setData({
      view: {
        kcal: active.kcal, carb: active.carb, protein: active.protein, fat: active.fat,
        shares: active.shares, hasEnergy: active.hasEnergy,
        noSauceActive: !!(this.data.noSauce && item.noSauce),
      },
    });
    const v = R.scaleValues(active, item.basis, this.data.portion);
    this.setData({
      portionView: v ? { kcal: String(v.kcal), carb: String(v.carb), protein: String(v.protein), fat: String(v.fat) } : BLANK,
    });
  },

  toggleSauce() {
    if (!this.data.item || !this.data.item.hasSauce) return;
    this.setData({ noSauce: !this.data.noSauce }, () => this.updateView());
  },

  portionInput(e) {
    const value = e.detail.value;
    if (!/^\d{0,5}(?:\.\d{0,2})?$/.test(value)) {
      tip('请输入数字，最多两位小数');
      return this.data.portion;
    }
    this.setData({ portion: value });
    this.updateView();
  },

  logMeal() {
    if (!this.raw || !this.data.item) return;
    const active = this.active();
    const scaled = R.scaleValues(active, this.data.item.basis, this.data.portion);
    if (!scaled) return tip('请先填写有效的' + this.data.item.portionLabel);
    const perServing = this.raw.basis === '份';
    const amount = Number(this.data.portion);
    let name = perServing && amount !== 1 ? this.raw.name + ' ×' + amount : String(this.raw.name || '未命名食材');
    if (this.data.noSauce && this.data.item.noSauce) name += '（去酱）';
    const go = (index) => {
      if (!(index >= 0) || index >= M.slots.length) return;
      const query = [
        'date=' + F.todayStr(), 'slot=' + index, 'food=' + encodeURIComponent(name),
        'grams=' + (perServing ? '' : encodeURIComponent(this.data.portion)),
        'carb=' + scaled.carb, 'protein=' + scaled.protein, 'fat=' + scaled.fat,
      ];
      openPage(this, { url: '/pages/meal-edit/meal-edit?' + query.join('&') });
    };
    if (!wx.showActionSheet) return go(0);
    wx.showActionSheet({ itemList: M.slots.slice(), success: (res) => go(res.tapIndex), fail: () => {} });
  },

  back() { wx.navigateBack({ fail: () => tip('请点击左上角返回') }); },

  edit() {
    if (!this.data.item) return;
    openPage(this, { url: '/pages/food-edit/food-edit?id=' + this.id });
  },

  moveUp() { this.step(-1); },
  moveDown() { this.step(1); },
  step(delta) {
    if (!this.raw) return;
    try {
      const at = R.move('food', this.id, delta);
      if (at === null) return tip(delta < 0 ? '已经是第一个食材' : '已经是最后一个食材');
      this.refresh();
    } catch (error) { failure(error); }
  },

  remove() {
    if (!this.raw || this.removing) return;
    this.removing = true;
    const name = this.raw.name || '未命名食材';
    wx.showModal({
      title: '删除这个食材？',
      content: '「' + name + '」将从食材库移除，无法撤销。',
      confirmText: '删除',
      confirmColor: '#be3f25',
      success: (res) => {
        if (!res.confirm) return;
        guard(this, () => {
          const item = R.remove('food', this.id);
          if (!item) return tip('食材已不存在');
          R.dropImage(item.image);
          wx.navigateBack({ fail: () => { this.raw = null; this.refresh(); } });
        });
      },
      complete: () => { this.removing = false; },
    });
  },
});
