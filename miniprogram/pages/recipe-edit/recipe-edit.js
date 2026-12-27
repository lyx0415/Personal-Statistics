const share = require('../../utils/share');
const R = require('../../utils/recipes');
const { tip, failure, warnOnExit } = require('../../utils/local');

const TOP_FIELDS = ['name', 'emoji', 'tags', 'servings', 'time', 'intro', 'tips'];
const NUTRI_FIELDS = ['kcal', 'protein', 'carb', 'fat'];
const INGREDIENT_FIELDS = ['name', 'amount'];

function derive(form, id) {
  const def = R.defaultImage('dish', id);
  const cover = form.image || def;
  const cat = R.recipeCategories.findIndex((c) => c.id === form.category);
  const diff = R.DIFFICULTIES.indexOf(form.difficulty);
  return {
    cover, defaultCover: def, hasCustomImage: !!cover && cover !== def,
    categoryIndex: cat < 0 ? 0 : cat,
    difficultyIndex: diff < 0 ? 0 : diff,
  };
}

Page({
  onShareAppMessage: share.onShareAppMessage,
  data: {
    id: '', ready: false, missing: false, form: R.dishForm(null),
    categories: R.recipeCategories.map((c) => c.name), difficulties: R.DIFFICULTIES,
    maxPantry: R.MAX_PANTRY, maxSteps: R.MAX_STEPS, maxTips: R.MAX_TIPS,
    categoryIndex: 0, difficultyIndex: 0, cover: '', defaultCover: '', hasCustomImage: false,
  },

  onLoad(query) {
    const id = query && query.id ? String(query.id) : '';
    try {
      if (id) {
        const item = R.get('dish', id);
        if (!item) return this.setData({ missing: true, ready: false });
        const form = R.dishForm(item);
        this.setData({ id, form, ...derive(form, id), ready: true });
      } else {
        const form = R.dishForm(null);
        this.setData({ id: '', form, ...derive(form, ''), ready: true });
      }
      if (wx.setNavigationBarTitle) wx.setNavigationBarTitle({ title: id ? '编辑菜谱' : '新增菜谱' });
    } catch (error) { failure(error); }
  },

  back() { wx.navigateBack({ fail: () => tip('请点击左上角返回') }); },

  touched() { warnOnExit(this, true); },

  input(e) {
    const field = e.currentTarget.dataset.field;
    if (!TOP_FIELDS.includes(field)) return;
    this.setData({ ['form.' + field]: e.detail.value });
    this.touched();
  },

  nutriInput(e) {
    const field = e.currentTarget.dataset.field;
    if (!NUTRI_FIELDS.includes(field)) return;
    this.setData({ ['form.nutrition.' + field]: e.detail.value });
    this.touched();
  },

  ingredientInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    const field = e.currentTarget.dataset.field;
    if (!INGREDIENT_FIELDS.includes(field) || !this.data.form.ingredients[index]) return;
    this.setData({ ['form.ingredients[' + index + '].' + field]: e.detail.value });
    this.touched();
  },

  addIngredient() {
    const rows = this.data.form.ingredients;
    if (rows.length >= R.MAX_PANTRY) return tip('配料最多 ' + R.MAX_PANTRY + ' 项');
    this.setData({ 'form.ingredients': rows.concat([{ name: '', amount: '', foodId: '' }]) });
    this.touched();
  },

  removeIngredient(e) {
    const index = Number(e.currentTarget.dataset.index);
    const rows = this.data.form.ingredients.slice();
    if (index < 0 || index >= rows.length) return;
    rows.splice(index, 1);
    if (!rows.length) rows.push({ name: '', amount: '', foodId: '' });
    this.setData({ 'form.ingredients': rows });
    this.touched();
  },

  stepInput(e) {
    const index = Number(e.currentTarget.dataset.index);
    if (this.data.form.steps[index] === undefined) return;
    this.setData({ ['form.steps[' + index + ']']: e.detail.value });
    this.touched();
  },

  addStep() {
    const steps = this.data.form.steps;
    if (steps.length >= R.MAX_STEPS) return tip('步骤最多 ' + R.MAX_STEPS + ' 步');
    this.setData({ 'form.steps': steps.concat(['']) });
    this.touched();
  },

  removeStep(e) {
    const index = Number(e.currentTarget.dataset.index);
    const steps = this.data.form.steps.slice();
    if (index < 0 || index >= steps.length) return;
    steps.splice(index, 1);
    if (!steps.length) steps.push('');
    this.setData({ 'form.steps': steps });
    this.touched();
  },

  categoryChange(e) {
    const item = R.recipeCategories[Number(e.detail.value)];
    if (!item) return;
    this.setData({ categoryIndex: R.recipeCategories.indexOf(item), 'form.category': item.id });
    this.touched();
  },

  difficultyChange(e) {
    const value = R.DIFFICULTIES[Number(e.detail.value)];
    if (!value) return;
    this.setData({ difficultyIndex: R.DIFFICULTIES.indexOf(value), 'form.difficulty': value });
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
      R.saveDish(this.data.id, this.data.form);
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
