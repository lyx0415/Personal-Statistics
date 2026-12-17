const F = require('../../utils/format');
const D = require('../../utils/diary');
const Data = require('../../utils/poster-data');
const Art = require('../../utils/poster-draw');
const { tip } = require('../../utils/local');

function discard(filePath) {
  if (!filePath || !wx.getFileSystemManager) return;
  try { wx.getFileSystemManager().unlink({ filePath, fail() {} }); }
  catch (err) { /* 临时文件仍由微信回收。 */ }
}

Page({
  // 系统转发卡片仍指向固定首页。图片只在用户主动点击后进入微信图片菜单。
  onShareAppMessage: require('../../utils/share').onShareAppMessage,
  data: {
    date: '', title: '', theme: Art.themes[0].id, themes: Art.themes,
    scopes: ['全部', '仅训练', '仅饮食'], scope: 0, weights: true, foods: true,
    hasTraining: false, hasMeals: false, hasWeight: false,
    image: '', message: '', empty: false, working: false, sending: false,
  },

  onLoad({ date }) {
    if (wx.hideShareMenu) wx.hideShareMenu({ menus: ['shareAppMessage', 'shareTimeline'], fail() {} });
    this.serial = 0;
    this.refresh(D.dateOK(date) ? date : F.todayStr());
  },
  onReady() { this.ready = true; this.connect(); },
  onUnload() {
    this.closed = true;
    this.serial++;
    clearTimeout(this.timer);
    discard(this.data.image);
    this.canvas = null;
    this.source = null;
  },
  connect() {
    if (this.connecting || this.closed) return;
    this.connecting = true;
    const fail = () => {
      this.connecting = false;
      if (!this.closed && !this.data.empty && this.source) this.setData({ working:false, message:'画布暂不可用，请重试或升级微信。' });
    };
    try {
      wx.createSelectorQuery().in(this).select('#poster').fields({ node:true }).exec((result) => {
        if (this.closed) return;
        if (!result || !result[0] || !result[0].node) return fail();
        this.connecting = false;
        this.canvas = result[0].node;
        this.render();
      });
    } catch (err) { fail(); }
  },
  refresh(date) {
    if (this.data.sending || !D.dateOK(date)) return;
    this.source = null;
    const d = F.parseDateStr(date);
    const title = date.replace(/-/g, '.') + '  ' + F.fmtWeekday(d);
    try {
      const source = Data.load(date);
      this.source = source;
      const { hasTraining, hasMeals } = source;
      const hasWeight = source.completed.some((x) => x.sets.some((s) => s.weight != null && s.weight !== ''));
      const empty = !hasTraining && !hasMeals;
      this.regenerate({ date, title, scope:0, hasTraining, hasMeals, hasWeight, empty, message:'' });
    } catch (err) {
      this.regenerate({ date, title, empty:false, hasTraining:false, hasMeals:false, message:'读取失败，请检查当天记录和未保存的修改。' });
    }
  },
  pickDate(e) { this.refresh(e.detail.value); },
  change(e) {
    if (!this.source || this.data.sending) return;
    const { key, value } = e.currentTarget.dataset;
    if (key === 'theme' && Art.themes.some((t) => t.id === value) && this.data.theme !== value) {
      this.regenerate({ theme:value });
    } else if (key === 'scope' && this.data.hasTraining && this.data.hasMeals &&
        [0,1,2].includes(Number(value)) && this.data.scope !== Number(value)) {
      this.regenerate({ scope:Number(value) });
    } else if (key === 'weights' || key === 'foods') {
      this.regenerate({ [key]:!this.data[key] });
    }
  },

  // 每次切换立刻撤下旧预览。导出串行，过期回调只能销毁自己的临时文件。
  regenerate(patch) {
    this.serial++;
    clearTimeout(this.timer);
    const old = this.data.image;
    this.setData({ ...patch, image:'', working:!!this.source && !patch.empty }, () => discard(old));
    if (!this.source || this.data.empty) return;
    if (this.canvas) this.timer = setTimeout(() => this.render(), 60);
    else if (this.ready) this.connect();
  },
  retry() {
    if (this.data.working || this.data.sending) return;
    if (!this.source) this.refresh(this.data.date);
    else this.regenerate({ message:'' });
  },
  render() {
    if (this.closed || !this.canvas || this.drawing || this.data.empty || !this.source || !this.data.working) return;
    const ticket = this.serial;
    const { scope, weights, foods, theme } = this.data;
    this.drawing = true;
    const finish = (path) => {
      this.drawing = false;
      if (ticket !== this.serial || this.closed) {
        discard(path);
        if (!this.closed) this.render();
        return;
      }
      this.setData({
        image: path || '', working:false,
        message: path ? '' : '图片生成失败，请释放一些存储空间后重试。',
      });
    };
    const attempt = (scale) => {
      if (this.closed || ticket !== this.serial) return finish();
      const fail = () => scale > 1 ? attempt(1) : finish();
      try {
        const data = Data.build(this.source, { training:scope !== 2, meals:scope !== 1, weights, foods });
        const size = Art.draw(this.canvas, data, theme, scale);
        wx.canvasToTempFilePath({
          canvas:this.canvas, x:0, y:0, width:size.width, height:size.height,
          destWidth:size.width, destHeight:size.height, fileType:'png',
          success: (r) => finish(r.tempFilePath), fail,
        }, this);
      } catch (err) { fail(); }
    };
    attempt(1.5);
  },

  preview() {
    const path = this.data.image;
    if (!path) return;
    wx.previewImage({ current:path, urls:[path], fail: () => tip('预览失败，请重试') });
  },
  error(e) {
    if (e.currentTarget.dataset.src !== this.data.image) return;
    discard(this.data.image);
    this.setData({ image:'', message:'预览已失效，请重新生成。' });
  },
  share() {
    const path = this.data.image;
    if (!path || this.data.sending || this.closed) return;
    const fallback = () => {
      if (!this.closed && path === this.data.image) {
        tip('请长按图片分享或保存');
        this.preview();
      }
    };
    if (!wx.showShareImageMenu) return fallback();
    this.setData({ sending:true });
    const complete = () => { if (!this.closed) this.setData({ sending:false }); };
    try {
      wx.showShareImageMenu({
        path, needShowEntrance:false, complete,
        fail: (e) => { if (!/cancel/i.test(e.errMsg || '')) fallback(); },
      });
    } catch (err) { complete(); fallback(); }
  },
  save() {
    const filePath = this.data.image;
    if (!filePath || this.data.sending || this.closed) return;
    if (!wx.saveImageToPhotosAlbum) return this.preview();
    this.setData({ sending:true });
    const complete = () => { if (!this.closed) this.setData({ sending:false }); };
    try {
      wx.saveImageToPhotosAlbum({
        filePath, complete,
        success: () => { if (!this.closed) tip('已保存到相册，可在其他平台分享'); },
        fail: (err) => {
          if (this.closed || /cancel/i.test(err.errMsg || '')) return;
          if (!/auth deny|auth denied|authorize|permission|access denied/i.test(err.errMsg || '') || !wx.openSetting) {
            return tip('保存失败，可点开海报后长按保存');
          }
          wx.showModal({
            title:'需要相册权限', content:'允许保存图片后，请再点一次「保存图片」。', confirmText:'去设置',
            success: (r) => { if (r.confirm) wx.openSetting({}); },
          });
        },
      });
    } catch (err) { complete(); tip('保存失败，可点开海报后长按保存'); }
  },
  goRecord(e) { D.switchDay(this, e.currentTarget.dataset.kind, this.data.date); },
});
