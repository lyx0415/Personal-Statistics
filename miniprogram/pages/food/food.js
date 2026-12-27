const share = require('../../utils/share');
const R = require('../../utils/recipes');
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
      const raw = this.id ? R.get('food', this.id) : null;
      this.raw = raw;
      if (!raw) {
        if (this.data.item || !this.data.missing) this.setData({ item: null, missing: true });
        return;
      }
      this.setData({ item: R.foodDetail(raw), missing: false });
    } catch (error) { failure(error); }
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
