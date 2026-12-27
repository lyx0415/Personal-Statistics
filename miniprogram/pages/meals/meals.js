const share = require('../../utils/share');
const D = require('../../utils/diary');
const N = require('../../utils/nutrition');
const M = require('../../utils/meals');
const R = require('../../utils/recipes');
const { failure, openPage, tip, uid } = require('../../utils/local');

Page(Object.assign({}, D.navigation, {
  onShareAppMessage: share.onShareAppMessage,
  onShareTimeline: share.onShareTimeline,
  kind: 'meals',
  data: { date: '', days: [], groups: [], values: [], loggedDays: 0, partial: false, mealCount: 0, recipeDesc: '食材营养与菜谱做法' },

  onShow() {
    if (share.showPreview(this)) return;
    if (this.data.inactive) this.setData({ inactive: false });
    this.lastDate = null;
    this.loadRecipeEntry();
    this.changeDay(D.showDay(this).date);
  },

  // 只读计数，不在饮食页首次进入时写入食谱库。
  loadRecipeEntry() {
    try {
      this.setData({ recipeDesc: R.peekCount('food') + ' 种食材营养 · ' + R.peekCount('dish') + ' 道做法' });
    } catch (error) {
      this.setData({ recipeDesc: '食材营养与菜谱做法' });
    }
  },

  openRecipes() { openPage(this, { url: '/pages/recipes/recipes' }); },

  onHide() { this.setData({ inactive: true }); },

  changeDay(date) {
    try {
      const { week, data, items } = D.viewDay(this.kind, date, (list) => list.length);
      const summary = M.summary(items);
      if (this.lastDate !== date) {
        try { this.previous = M.lastMeals(date, data); }
        catch (err) {
          this.previous = new Map();
          tip('历史记录读取失败，仍可手动记录');
        }
        this.lastDate = date;
      }
      summary.groups.forEach((g) => {
        g.kcal = N.dashboard(M.totals(g.items), {}).kcal;
        g.items = g.items.map((row) => ({ ...row, macros: M.totals([row]) }));
        g.canRepeat = !g.items.length && this.previous.has(g.slot);
      });
      let targets = {};
      try { targets = N.goals(); }
      catch (err) { tip('营养目标读取失败，仍可记餐'); }
      const highlight = this.savedId || '';
      this.savedId = '';
      this.setData({
        ...week, ...summary, ...N.dashboard(summary.values, targets), highlight,
        loggedDays: week.days.filter((d) => d.marked).length,
      }, () => this.reveal(highlight));
    } catch (err) { failure(err); }
  },

  reveal(id) {
    if (!id || !wx.createSelectorQuery || !wx.getWindowInfo || !wx.pageScrollTo) return;
    const selector = '#food-' + id;
    wx.createSelectorQuery().in(this).select(selector).boundingClientRect((rect) => {
      if (!rect || this.data.highlight !== id || this.data.inactive) return;
      if (rect.top < 0 || rect.bottom > wx.getWindowInfo().windowHeight) {
        wx.pageScrollTo({ selector, offsetTop: -76, duration: 180 });
      }
    }).exec();
  },

  saved(date, id) {
    this.selectedDate = date;
    this.savedId = id;
  },

  repeat(e) {
    const slot = M.slots[e.currentTarget.dataset.index];
    const meal = this.previous && this.previous.get(slot);
    if (this.confirming || !meal) return;
    const date = this.data.date;
    const names = meal.items.map((x) => x.food + (x.grams ? ' ' + x.grams + 'g' : '')).join('、');
    this.confirming = true;
    wx.showModal({
      title: '复用上次' + slot + '？',
      content: meal.date + ' · ' + meal.items.length + ' 条\n' + (names.length > 64 ? names.slice(0, 64) + '…' : names) +
        '\n' + M.describe(meal.items) + '\n记入 ' + date + '，之后可逐条修改。',
      confirmText: '记入' + slot,
      success: (r) => {
        if (!r.confirm || date !== this.data.date) return;
        try {
          const list = D.day(this.kind, date);
          if (list.some((x) => x.slot === slot)) return tip('这餐已有记录，请逐条添加');
          const copies = meal.items.map((x) => {
            const row = M.normalize(x);
            if (!row) throw new Error('餐食格式异常');
            return { ...row, id: uid() };
          });
          D.saveDay(this.kind, date, list.concat(copies));
          this.savedId = copies[0].id;
          this.changeDay(date);
          tip('已记入' + slot);
        } catch (err) { failure(err); }
      },
      complete: () => { this.confirming = false; },
    });
  },

  edit(e) {
    if (!this.data.date) return;
    const { index, id } = e.currentTarget.dataset;
    openPage(this, {
      url: '/pages/meal-edit/meal-edit?date=' + this.data.date + '&slot=' + index + '&id=' + (id || ''),
      events: { saved: (date, savedId) => this.saved(date, savedId) },
    });
  },

  goals() {
    openPage(this, { url: '/pages/goals/goals' });
  },

  templates() {
    if (this.data.date) openPage(this, {
      url: '/pages/meal-templates/meal-templates?date=' + this.data.date,
      events: { saved: (date, id) => this.saved(date, id) },
    });
  },
}));
