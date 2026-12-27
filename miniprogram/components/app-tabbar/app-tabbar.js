// 六个一级栏目共用的底部导航。全部用 reLaunch 平级切换，不依赖原生 tabBar（上限 5 个）。
const { tip } = require('../../utils/local');

const TABS = [
  { key: 'training', text: '训练', icon: '/images/tab-training.png', active: '/images/tab-training-active.png', url: '/pages/training/training' },
  { key: 'meals', text: '饮食', icon: '/images/tab-meals.png', active: '/images/tab-meals-active.png', url: '/pages/meals/meals' },
  { key: 'recipes', text: '食谱', icon: '/images/tab-recipes.png', active: '/images/tab-recipes-active.png', url: '/pages/recipes/recipes' },
  { key: 'insights', text: '月历', icon: '/images/tab-insights.png', active: '/images/tab-insights-active.png', url: '/pages/insights/insights' },
  { key: 'calendar', text: '家教', icon: '/images/tab-calendar.png', active: '/images/tab-calendar-active.png', url: '/pages/calendar/calendar' },
  { key: 'profile', text: '我的', icon: '/images/tab-profile.png', active: '/images/tab-profile-active.png', url: '/pages/profile/profile' },
];

Component({
  properties: {
    selected: { type: String, value: 'training' },
  },
  data: { tabs: TABS, keyboard: false },

  lifetimes: {
    attached() { this.listenKeyboard(true); },
    detached() { this.listenKeyboard(false); },
  },
  pageLifetimes: {
    show() { this.listenKeyboard(true); if (this.data.keyboard) this.setData({ keyboard: false }); },
    hide() { this.listenKeyboard(false); },
  },

  methods: {
    // 键盘弹起时隐藏底栏，避免被顶到键盘上方遮挡输入；收起后恢复。
    listenKeyboard(on) {
      if (on) {
        if (this.keyboardHandler || !wx.onKeyboardHeightChange) return;
        this.keyboardHandler = (res) => {
          const open = !!(res && res.height > 0);
          if (open !== this.data.keyboard) this.setData({ keyboard: open });
        };
        wx.onKeyboardHeightChange(this.keyboardHandler);
      } else if (this.keyboardHandler) {
        if (wx.offKeyboardHeightChange) wx.offKeyboardHeightChange(this.keyboardHandler);
        this.keyboardHandler = null;
        if (this.data.keyboard) this.setData({ keyboard: false });
      }
    },

    tap(e) {
      const key = e.currentTarget.dataset.key;
      const tab = TABS.find((x) => x.key === key);
      if (!tab || this.navigating) return;
      if (key === this.data.selected) return this.reselect(key);
      this.navigating = true;
      const done = () => { this.navigating = false; };
      wx.reLaunch({
        url: tab.url,
        fail: () => tip('页面切换失败，请重试'),
        complete: done,
      });
    },

    // 重复点当前栏目：沿用各页的回到今天/顶部逻辑，再滚动到顶。
    reselect(key) {
      if (key !== 'recipes' && typeof getCurrentPages === 'function') {
        const pages = getCurrentPages();
        const page = pages[pages.length - 1];
        if (page && typeof page.onTabItemTap === 'function') {
          try { page.onTabItemTap({}); } catch (err) { /* 仍回到顶部 */ }
        }
      }
      if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
    },
  },
});
