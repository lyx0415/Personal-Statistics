const share = require('../../utils/share');
const R = require('../../utils/recipes');
const { openPage, guard, tip, failure } = require('../../utils/local');

const ALL = { id: '', name: '全部' };

function chips(list) {
  return [ALL].concat(list.map(({ id, name }) => ({ id, name })));
}

Page({
  onShareAppMessage: share.onShareAppMessage,
  data: {
    tab: 0, cats: chips(R.foodCategories), category: '', search: '',
    list: [], count: 0, foodTotal: 0, dishTotal: 0,
  },

  onLoad(query) {
    if (query && query.tab === 'dish') this.setData({ tab: 1, cats: chips(R.recipeCategories) });
  },

  onShow() {
    this.refresh();
  },

  refresh(patch = {}) {
    const state = { tab: this.data.tab, category: this.data.category, search: this.data.search, ...patch };
    try {
      const foods = R.load('food');
      const dishes = R.load('dish');
      const isFood = state.tab === 0;
      const source = isFood ? foods : dishes;
      const matched = isFood
        ? R.filterFoods(source, { category: state.category, search: state.search })
        : R.filterDishes(source, { category: state.category, search: state.search });
      const list = matched.map(isFood ? R.foodCard : R.dishCard);
      this.setData({
        ...state, list, count: list.length, foodTotal: foods.length, dishTotal: dishes.length,
        cats: chips(isFood ? R.foodCategories : R.recipeCategories),
      });
    } catch (error) { failure(error); }
  },

  switchTab(e) {
    const tab = Number(e.currentTarget.dataset.index);
    if ((tab !== 0 && tab !== 1) || tab === this.data.tab) return;
    this.refresh({ tab, category: '', search: '' });
    if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  },

  input(e) { this.refresh({ search: e.detail.value }); },
  clear() { this.refresh({ search: '' }); },

  chooseCat(e) {
    const { id } = e.currentTarget.dataset;
    if (id !== '' && !R.foodCategories.concat(R.recipeCategories).some((c) => c.id === id)) return;
    this.refresh({ category: this.data.category === id ? '' : id });
  },

  resetFilter() { this.refresh({ category: '', search: '' }); },

  openFood(e) {
    const { id } = e.currentTarget.dataset;
    if (id) openPage(this, { url: '/pages/food/food?id=' + id });
  },

  openDish(e) {
    const { id } = e.currentTarget.dataset;
    if (id) openPage(this, { url: '/pages/recipe/recipe?id=' + id });
  },

  add() {
    openPage(this, { url: this.data.tab === 0 ? '/pages/food-edit/food-edit' : '/pages/recipe-edit/recipe-edit' });
  },

  resetLibrary() {
    if (this.confirming) return;
    const foods = R.defaultCount('food');
    const dishes = R.defaultCount('dish');
    this.confirming = true;
    wx.showModal({
      title: '恢复默认食谱库？',
      content: '将用内置的 ' + foods + ' 种食材和 ' + dishes + ' 道菜谱覆盖本机食谱库。你新增、修改、排序和删除的内容都会丢失，训练与饮食记录不受影响。',
      confirmText: '恢复默认',
      confirmColor: '#be3f25',
      success: (res) => {
        this.confirming = false;
        if (!res.confirm) return;
        guard(this, () => {
          R.resetDefaults('food');
          R.resetDefaults('dish');
          this.refresh({ category: '', search: '' });
          tip('已恢复默认食谱库');
        });
      },
      fail: () => { this.confirming = false; },
    });
  },
});
