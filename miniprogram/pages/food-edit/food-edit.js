const share = require('../../utils/share');
const R = require('../../utils/recipes');
const { tip, failure, warnOnExit } = require('../../utils/local');

const TEXT_FIELDS = ['name', 'alias', 'emoji', 'serving', 'kcal', 'carb', 'protein', 'fat', 'fiber', 'desc', 'tip'];
const MICRO_FIELDS = ['name', 'amount', 'note'];

function derive(form, id) {
  const def = R.defaultImage('food', id);
  const cover = form.image || def;
  const at = R.foodCategories.findIndex((c) => c.id === form.category);
  return {
    cover, defaultCover: def, hasCustomImage: !!cover && cover !== def,
    categoryIndex: at < 0 ? 0 : at,
    basisIndex: Math.max(0, R.BASIS.indexOf(form.basis)),
  };
}

Page({
  onShareAppMessage: share.onShareAppMessage,
  data: {
    id: '', ready: false, missing: false, form: R.foodForm(null),
    categories: R.foodCategories.map((c) => c.name), bases: R.BASIS, maxMicros: R.MAX_MICROS,
    categoryIndex: 0, basisIndex: 0, cover: '', defaultCover: '', hasCustomImage: false,
  },

  onLoad(query) {
    const id = query && query.id ? String(query.id) : '';
    try {
      if (id) {
        const item = R.get('food', id);
        if (!item) return this.setData({ missing: true, ready: false });
        const form = R.foodForm(item);
        this.setData({ id, form, ...derive(form, id), ready: true });
      } else {
        const form = R.foodForm(null);
        this.setData({ id: '', form, ...derive(form, ''), ready: true });
      }
      if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: id ? '编辑食材' : '新增食材' });
    } catch (error) { failure(error); }
  },

  back() { wx.navigateBack({ fail: () => tip('请点击左上角返回') }); },

  touched() { warnOnExit(this, true); },

  input(e) {
    const field = e.currentTarget.dataset.field;
    if (!TEXT_FIELDS.includes(field)) return;
    this.setData({ ['form.' + field]: e.detail.value });
    this.touched();
  },

  microInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    const field = e.currentTarget.dataset.field;
    if (!MICRO_FIELDS.includes(field) || !this.data.form.micros[index]) return;
    this.setData({ ['form.micros[' + index + '].' + field]: e.detail.value });
    this.touched();
  },

  addMicro() {
    const rows = this.data.form.micros;
    if (rows.length >= R.MAX_MICROS) return tip('最多记录 ' + R.MAX_MICROS + ' 项微量营养素');
    this.setData({ 'form.micros': rows.concat([{ name: '', amount: '', note: '' }]) });
    this.touched();
  },

  removeMicro(e) {
    const index = Number(e.currentTarget.dataset.index);
    const rows = this.data.form.micros.slice();
    if (index < 0 || index >= rows.length) return;
    rows.splice(index, 1);
    if (!rows.length) rows.push({ name: '', amount: '', note: '' });
    this.setData({ 'form.micros': rows });
    this.touched();
  },

  categoryChange(e) {
    const item = R.foodCategories[Number(e.detail.value)];
    if (!item) return;
    this.setData({ categoryIndex: R.foodCategories.indexOf(item), 'form.category': item.id });
    this.touched();
  },

  basisChange(e) {
    const basis = R.BASIS[Number(e.detail.value)];
    if (!basis) return;
    this.setData({ basisIndex: R.BASIS.indexOf(basis), 'form.basis': basis });
    this.touched();
  },

  chooseImage() {
    if (this.picking) return;
    if (!wx.chooseMedia) return tip('当前微信版本不支持选择图片');
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const file = res && res.tempFiles && res.tempFiles[0];
        if (!file || !file.tempFilePath) return;
        this.picking = true;
        R.keepImage(file.tempFilePath).then((saved) => {
          const old = this.data.form.image;
          if (old && old !== this.data.defaultCover && old !== saved) R.dropImage(old);
          this.setData({
            'form.image': saved, cover: saved,
            hasCustomImage: saved !== this.data.defaultCover,
          });
          this.touched();
        }).catch((err) => tip(err.message || '图片保存失败，请重试'))
          .then(() => { this.picking = false; });
      },
      fail: (err) => {
        if (!(err && /cancel/i.test(err.errMsg || ''))) tip('选择图片失败，请重试');
      },
    });
  },

  resetImage() {
    const old = this.data.form.image;
    const def = this.data.defaultCover;
    if (old && old !== def) R.dropImage(old);
    this.setData({ 'form.image': def, cover: def, hasCustomImage: false });
    this.touched();
  },

  save() {
    if (this.saving || this.leaving || !this.data.ready) return;
    try {
      R.saveFood(this.data.id, this.data.form);
      this.leaving = true;
      this.saving = true;
      warnOnExit(this, false);
      tip('已保存');
      wx.navigateBack({ fail: () => { this.leaving = false; this.saving = false; tip('已保存，请返回查看'); } });
    } catch (error) {
      if (error instanceof Error) tip(error.message || '保存失败，请检查填写内容');
      else failure(error);
    }
  },
});
