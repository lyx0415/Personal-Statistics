// 食谱栏目：内置数据、本地读写、校验、筛选与页面协作。node --test tools/recipe-tests.js
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../miniprogram/utils/recipes');
const Seed = require('../miniprogram/utils/recipe-seed');
const { reset, mem, toasts, instance, event } = require('./mini-mock');

let navigations;
beforeEach(() => {
  reset();
  navigations = [];
  wx.navigateTo = (options) => { navigations.push(options.url); if (options.complete) options.complete(); };
  wx.navigateBack = (options) => { navigations.push('back'); if (options && options.complete) options.complete(); };
});

const foodForm = (patch = {}) => ({
  name: '自制酸奶碗', alias: '酸奶杯', category: 'eggdairy', emoji: '🥣', basis: '熟',
  kcal: '120', carb: '15.5', protein: '6.2', fat: '4', fiber: '0',
  micros: [{ name: '钙', amount: '150 mg', note: '骨骼健康' }, { name: '', amount: '', note: '' }],
  desc: '测试简介', tip: '冷藏保存', image: '', ...patch,
});
const dishForm = (patch = {}) => ({
  name: '  测试炒蛋 ', category: 'breakfast', emoji: '🍳', tags: '快手、高蛋白、 快手',
  servings: '2', time: '10 分钟', difficulty: '中等', intro: '简介',
  nutrition: { kcal: '200', protein: '12', carb: '8', fat: '13' },
  ingredients: [{ name: '鸡蛋', amount: '2 个', foodId: 'egg' }, { name: '', amount: '', foodId: '' }, { name: '盐', amount: '1 g', foodId: '' }],
  steps: ['打蛋', '', '炒熟装盘'], tips: '少油\n趁热吃', image: '', ...patch,
});

test('内置数据完整：83 种食材、36 道菜谱，字段、图片与用量齐全', () => {
  assert.equal(Seed.foods.length, 83);
  assert.equal(Seed.recipes.length, 36);
  assert.deepEqual(Seed.foodCategories.map((c) => c.id), ['vegetable', 'fruit', 'meat', 'seafood', 'eggdairy', 'legume', 'staple', 'nuts']);
  assert.deepEqual(Seed.recipeCategories.map((c) => c.id), ['homestyle', 'fatloss', 'staple', 'breakfast']);
  const root = path.join(__dirname, '../miniprogram');
  const foodIds = new Set();
  for (const f of Seed.foods) {
    assert.match(f.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, f.id);
    assert.ok(!foodIds.has(f.id), '食材 id 重复 ' + f.id);
    foodIds.add(f.id);
    assert.ok(f.name && f.emoji, f.id);
    assert.ok(Seed.foodCategories.some((c) => c.id === f.category), f.id);
    assert.ok(['生', '熟', '干'].includes(f.basis), f.id);
    const calc = f.carb * 4 + f.protein * 4 + f.fat * 9;
    const drift = Math.abs(calc - f.kcal) / Math.max(f.kcal, calc, 1);
    assert.ok(drift <= 0.35, f.id + ' 热量偏差 ' + drift);
    assert.ok(f.micros.length >= 3 && f.micros.length <= 8, f.id);
    for (const m of f.micros) assert.ok(m.name && m.amount, f.id);
    assert.ok(f.desc.length >= 10 && f.tip.length >= 8, f.id);
    assert.ok(f.sources.length >= 2, f.id + ' 来源不足');
    assert.equal(f.image, '/images/foods/' + f.id + '.jpg');
    const file = path.join(root, f.image);
    assert.ok(fs.existsSync(file), f.image);
    assert.ok(fs.statSync(file).size > 500 && fs.statSync(file).size < 30000, f.image);
  }
  const recipeIds = new Set();
  for (const r of Seed.recipes) {
    assert.match(r.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/, r.id);
    assert.ok(!recipeIds.has(r.id), '菜谱 id 重复 ' + r.id);
    recipeIds.add(r.id);
    assert.ok(Seed.recipeCategories.some((c) => c.id === r.category), r.id);
    assert.ok(r.tags.length >= 1 && r.tags.length <= 4, r.id);
    assert.ok(r.servings >= 1 && r.servings <= 12, r.id);
    assert.ok(r.ingredients.length >= 2, r.id);
    for (const g of r.ingredients) {
      assert.ok(g.name && g.amount && /\d/.test(g.amount), r.id + ' 配料 ' + g.name);
      assert.doesNotMatch(g.amount, /适量|少许|若干/, r.id);
      if (g.foodId) assert.ok(foodIds.has(g.foodId), r.id + ' 引用未知食材 ' + g.foodId);
    }
    assert.ok(r.steps.length >= 4 && r.steps.length <= 9, r.id);
    for (const s of r.steps) {
      assert.doesNotMatch(s, /适量|少许|若干/, r.id);
      assert.ok(s.length <= 80, r.id + ' 步骤过长');
    }
    const n = r.nutrition;
    const calc = n.carb * 4 + n.protein * 4 + n.fat * 9;
    assert.ok(n.kcal > 0 && Math.abs(calc - n.kcal) / n.kcal <= 0.25, r.id + ' 每份热量偏差');
    assert.equal(r.image, '/images/recipes/' + r.id + '.jpg');
    assert.ok(fs.existsSync(path.join(root, r.image)), r.image);
  }
});

test('首次读取把内置库复制到本机；修改返回值不影响存储，空数组不重新填充', () => {
  assert.equal(mem.size, 0);
  assert.equal(R.peekCount('food'), 83);
  assert.equal(R.peekCount('dish'), 36);
  assert.equal(mem.size, 0);
  const list = R.load('food');
  assert.equal(list.length, 83);
  assert.equal(mem.size, 1);
  assert.ok(Array.isArray(mem.get('recipe:foods')));
  assert.equal(mem.get('recipe:dishes'), undefined);
  list[0].name = '被修改';
  assert.notEqual(R.load('food')[0].name, '被修改');
  R.load('dish');
  assert.equal(R.load('dish').length, 36);
  assert.ok(Array.isArray(mem.get('recipe:dishes')));

  wx.setStorageSync('recipe:foods', []);
  assert.deepEqual(R.load('food'), []);
  wx.setStorageSync('recipe:foods', { bad: true });
  assert.throws(() => R.load('food'), /格式异常/);
  assert.throws(() => R.load('unknown'), /未知/);
  wx.setStorageSync('recipe:foods', [null, 1, { id: 'ok', name: '保留项' }]);
  assert.deepEqual(R.load('food').map((x) => x.id), ['ok']);
});

test('新增与编辑食材：校验数字、微量元素，更新保留来源与默认图', () => {
  const created = R.saveFood('', foodForm());
  assert.match(created.id, /^f-[a-z0-9]+$/);
  assert.equal(created.name, '自制酸奶碗');
  assert.equal(created.kcal, 120);
  assert.equal(created.carb, 15.5);
  assert.equal(created.fiber, 0);
  assert.deepEqual(created.micros, [{ name: '钙', amount: '150 mg', note: '骨骼健康' }]);
  assert.deepEqual(created.sources, []);
  assert.equal(created.image, '');
  assert.equal(R.load('food')[0].id, created.id);
  assert.equal(R.load('food').length, 84);

  const updated = R.saveFood(created.id, foodForm({ name: '新版酸奶碗', kcal: '130.25', fiber: '' }));
  assert.equal(updated.id, created.id);
  assert.equal(updated.name, '新版酸奶碗');
  assert.equal(updated.kcal, 130.25);
  assert.equal(updated.fiber, '');
  assert.equal(R.load('food').length, 84);

  const tomato = Seed.foods.find((x) => x.id === 'tomato');
  const form = R.foodForm(tomato);
  assert.equal(form.basis, '生');
  form.carb = '4.5';
  form.image = '';
  const saved = R.saveFood('tomato', form);
  assert.equal(saved.carb, 4.5);
  assert.equal(saved.image, '/images/foods/tomato.jpg');
  assert.deepEqual(saved.sources, tomato.sources);
  assert.equal(saved.micros.length, tomato.micros.length);

  const bad = (patch) => assert.throws(() => R.saveFood('', foodForm(patch)));
  assert.throws(() => R.saveFood('', foodForm({ name: '  ' })), /请填写食材名称/);
  assert.throws(() => R.saveFood('', foodForm({ category: 'unknown' })), /请选择食材分类/);
  assert.throws(() => R.saveFood('', foodForm({ kcal: '' })), /请填写热量/);
  assert.throws(() => R.saveFood('', foodForm({ kcal: 'abc' })), /热量/);
  assert.throws(() => R.saveFood('', foodForm({ kcal: '1001' })), /热量/);
  assert.throws(() => R.saveFood('', foodForm({ carb: '100.1' })), /碳水/);
  assert.throws(() => R.saveFood('', foodForm({ protein: '-1' })), /蛋白质/);
  assert.throws(() => R.saveFood('', foodForm({ fat: '1.234' })), /脂肪/);
  assert.throws(() => R.saveFood('', foodForm({ fiber: '101' })), /膳食纤维/);
  assert.throws(() => R.saveFood('', foodForm({ emoji: 'abcd' })), /代表表情/);
  assert.throws(() => R.saveFood('', foodForm({ desc: '长'.repeat(201) })), /简介/);
  assert.throws(() => R.saveFood('', foodForm({ tip: '长'.repeat(101) })), /小贴士/);
  assert.throws(() => R.saveFood('', foodForm({ micros: Array.from({ length: 9 }, () => ({ name: '钾', amount: '1 mg', note: '' })) })), /最多记录/);
  assert.throws(() => R.saveFood('', foodForm({ micros: [{ name: '', amount: '1 mg', note: '' }] })), /缺少名称/);
  assert.throws(() => R.saveFood('', foodForm({ micros: [{ name: '钾', amount: '', note: '' }] })), /缺少每 100 g 含量/);
  assert.throws(() => R.saveFood('missing-id', foodForm()), /不存在或已删除/);
  bad({ name: 'x'.repeat(25) });
  assert.equal(R.load('food').length, 84);
});

test('食材排序、删除与恢复默认库', () => {
  const list = R.load('food');
  const first = list[0].id;
  const second = list[1].id;
  assert.equal(R.move('food', first, -1), null);
  assert.equal(R.move('food', 'nope', 1), null);
  assert.equal(R.move('food', first, 1), 1);
  assert.deepEqual(R.load('food').slice(0, 2).map((x) => x.id), [second, first]);
  assert.equal(R.move('food', first, -1), 0);
  const last = R.load('food').at(-1).id;
  assert.equal(R.move('food', last, 1), null);

  const removed = R.remove('food', second);
  assert.equal(removed.id, second);
  assert.ok(!R.load('food').some((x) => x.id === second));
  assert.equal(R.remove('food', second), null);
  assert.equal(R.load('food').length, 82);

  R.resetDefaults('food');
  assert.equal(R.load('food').length, 83);
  assert.equal(R.load('food')[0].id, Seed.foods[0].id);
  R.resetDefaults('food');
  R.load('food').length = 0;
  assert.equal(R.load('food').length, 83);
});

test('本机自定义图片不会被当作内置图清理', () => {
  const dropped = [];
  wx.removeSavedFile = (options) => dropped.push(options.filePath);
  R.dropImage('/images/foods/tomato.jpg');
  R.dropImage('');
  R.dropImage(null);
  R.dropImage('wxfile://usr/saved-1.jpg');
  assert.deepEqual(dropped, ['wxfile://usr/saved-1.jpg']);
});

test('新增与编辑菜谱：清洗表单，强制配料用量与步骤', () => {
  const created = R.saveDish('', dishForm());
  assert.match(created.id, /^d-[a-z0-9]+$/);
  assert.equal(created.name, '测试炒蛋');
  assert.deepEqual(created.tags, ['快手', '高蛋白']);
  assert.equal(created.servings, 2);
  assert.deepEqual(created.nutrition, { kcal: 200, protein: 12, carb: 8, fat: 13 });
  assert.deepEqual(created.ingredients, [{ name: '鸡蛋', amount: '2 个', foodId: 'egg' }, { name: '盐', amount: '1 g' }]);
  assert.deepEqual(created.steps, ['打蛋', '炒熟装盘']);
  assert.deepEqual(created.tips, ['少油', '趁热吃']);
  assert.equal(created.image, '');
  assert.equal(R.load('dish')[0].id, created.id);
  assert.equal(R.load('dish').length, 37);

  const plain = R.saveDish('', { name: '白灼菜心', category: 'homestyle', ingredients: [{ name: '菜心', amount: '300 g' }], steps: ['洗净', '焯水', '装盘'] });
  assert.equal(plain.emoji, '🍽️');
  assert.deepEqual(plain.tags, ['家常菜']);
  assert.equal(plain.time, '未注明');
  assert.equal(plain.difficulty, '简单');
  assert.deepEqual(plain.nutrition, { kcal: '', protein: '', carb: '', fat: '' });
  assert.deepEqual(plain.tips, []);

  const recipe = Seed.recipes.find((x) => x.id === 'tomato-egg');
  const form = R.dishForm(recipe);
  assert.ok(form.tags.includes('、'));
  form.name = '家常番茄炒蛋';
  form.nutrition.kcal = '220';
  const updated = R.saveDish('tomato-egg', form);
  assert.equal(updated.name, '家常番茄炒蛋');
  assert.equal(updated.nutrition.kcal, 220);
  assert.equal(updated.image, '/images/recipes/tomato-egg.jpg');
  assert.deepEqual(updated.ingredients, recipe.ingredients);
  assert.deepEqual(updated.steps, recipe.steps);

  const bad = (patch) => assert.throws(() => R.saveDish('', dishForm(patch)));
  assert.throws(() => R.saveDish('', dishForm({ name: ' ' })), /请填写菜名/);
  assert.throws(() => R.saveDish('', dishForm({ category: 'x' })), /请选择菜谱分类/);
  assert.throws(() => R.saveDish('', dishForm({ servings: '0' })), /份数/);
  assert.throws(() => R.saveDish('', dishForm({ servings: '2.5' })), /份数/);
  assert.throws(() => R.saveDish('', dishForm({ servings: '13' })), /份数/);
  assert.throws(() => R.saveDish('', dishForm({ tags: 'a、b、c、d、e' })), /标签最多/);
  assert.throws(() => R.saveDish('', dishForm({ tags: '一个特别特别长的标签' })), /单个标签/);
  assert.throws(() => R.saveDish('', dishForm({ ingredients: [{ name: '鸡蛋', amount: '' }] })), /缺少用量/);
  assert.throws(() => R.saveDish('', dishForm({ ingredients: [{ name: '', amount: '2 个' }] })), /缺少名称/);
  assert.throws(() => R.saveDish('', dishForm({ ingredients: [{ name: '', amount: '' }] })), /至少填写 1 样/);
  assert.throws(() => R.saveDish('', dishForm({ ingredients: Array.from({ length: 31 }, (_, i) => ({ name: '料' + i, amount: '1 g' })) })), /最多 30 项/);
  assert.throws(() => R.saveDish('', dishForm({ steps: ['', '  '] })), /至少填写 1 个步骤/);
  assert.throws(() => R.saveDish('', dishForm({ steps: Array.from({ length: 21 }, () => '一步') })), /最多 20 步/);
  assert.throws(() => R.saveDish('', dishForm({ tips: '1\n2\n3\n4\n5\n6' })), /小贴士最多/);
  assert.throws(() => R.saveDish('', dishForm({ nutrition: { kcal: '3001', protein: '', carb: '', fat: '' } })), /每份热量/);
  assert.throws(() => R.saveDish('missing-id', dishForm()), /不存在或已删除/);
  assert.equal(R.load('dish').length, 38);

  assert.equal(R.move('dish', created.id, -1), 0);
  assert.equal(R.remove('dish', created.id).id, created.id);
  R.resetDefaults('dish');
  assert.equal(R.load('dish').length, 36);
});

test('分类、别名、营养素与配料关键词筛选', () => {
  const foods = R.load('food');
  assert.equal(R.filterFoods(foods, { category: 'fruit' }).length, 13);
  assert.equal(R.filterFoods(foods, { category: 'vegetable' }).length, 18);
  assert.equal(R.filterFoods(foods, { search: '西红柿' })[0].id, 'tomato');
  assert.equal(R.filterFoods(foods, { search: ' 蓝莓 ' })[0].id, 'blueberry');
  assert.equal(R.filterFoods(foods, { search: '鸡胸' })[0].id, 'chicken-breast');
  assert.ok(R.filterFoods(foods, { search: '维生素C' }).some((x) => x.id === 'tomato'));
  assert.ok(R.filterFoods(foods, { search: '蔬菜' }).length >= 18);
  assert.equal(R.filterFoods(foods, { category: 'fruit', search: '鸡胸肉' }).length, 0);
  assert.equal(R.filterFoods(foods, {}).length, 83);

  const dishes = R.load('dish');
  assert.equal(R.filterDishes(dishes, { category: 'homestyle' }).length, 14);
  assert.equal(R.filterDishes(dishes, { category: 'fatloss' }).length, 12);
  assert.equal(R.filterDishes(dishes, { category: 'staple' }).length, 6);
  assert.equal(R.filterDishes(dishes, { category: 'breakfast' }).length, 4);
  assert.ok(R.filterDishes(dishes, { search: '番茄炒蛋' })[0].id === 'tomato-egg');
  assert.ok(R.filterDishes(dishes, { search: '老干妈' }).some((x) => x.name.includes('老干妈')));
  assert.ok(R.filterDishes(dishes, { search: '西兰花' }).every((x) => JSON.stringify(x).includes('西兰花')));
  assert.ok(R.filterDishes(dishes, { search: '减脂' }).length > 0);
  assert.ok(R.filterDishes(dishes, { search: '鸡胸肉' }).some((x) => x.id === 'chicken-broccoli-stirfry'));
  const fat = R.filterDishes(dishes, { category: 'fatloss', search: '鸡胸' });
  assert.ok(fat.length >= 3 && fat.every((x) => x.category === 'fatloss'));
});

test('展示模型：营养突出卡、供能占比与空值兜底', () => {
  const tomato = Seed.foods.find((x) => x.id === 'tomato');
  const card = R.foodCard(tomato);
  assert.equal(card.name, '番茄');
  assert.equal(card.catName, '蔬菜');
  assert.equal(card.cover, '/images/foods/tomato.jpg');
  assert.equal(card.kcalText, String(tomato.kcal));
  assert.ok(card.microLine.includes(tomato.micros[0].name));
  const detail = R.foodDetail(tomato);
  assert.equal(detail.kcal, String(tomato.kcal));
  assert.equal(detail.hasEnergy, true);
  assert.equal(detail.shares.reduce((sum, x) => sum + x.pct, 0) > 95, true);
  assert.equal(detail.micros.length, tomato.micros.length);
  assert.equal(detail.hasFiber, true);
  assert.equal(detail.customImage, false);
  assert.equal(R.catName('food', 'fruit'), '水果');

  const zero = R.foodDetail({ id: 'water', name: '清水', category: 'vegetable', kcal: 0, carb: 0, protein: 0, fat: 0, fiber: '', micros: [] });
  assert.equal(zero.hasEnergy, false);
  assert.deepEqual(zero.shares.map((x) => x.pct), [0, 0, 0]);
  assert.equal(zero.hasFiber, false);
  assert.equal(zero.fat, '0');
  assert.equal(zero.alias, '');
  assert.deepEqual(zero.micros, []);

  const recipe = Seed.recipes.find((x) => x.id === 'tomato-egg');
  const dish = R.dishCard(recipe);
  assert.equal(dish.name, '番茄炒蛋');
  assert.equal(dish.catName, '家常菜');
  assert.equal(dish.kcalText, String(recipe.nutrition.kcal));
  assert.ok(dish.tags.length);
  const full = R.dishDetail(recipe);
  assert.equal(full.hasNutrition, true);
  assert.equal(full.steps.length, recipe.steps.length);
  assert.equal(full.steps[0].index, 1);
  assert.equal(full.ingredients[0].index, 1);
  assert.equal(full.nutrition.protein, String(recipe.nutrition.protein));
  assert.equal(full.customImage, false);

  const empty = R.dishDetail({ id: 'air', name: '空气', category: 'none', nutrition: {}, ingredients: [], steps: [] });
  assert.equal(empty.hasNutrition, false);
  assert.equal(empty.nutrition.kcal, '—');
  assert.equal(empty.catName, '未分类');
  assert.deepEqual(empty.tags, []);
  assert.deepEqual(empty.tips, []);
  assert.equal(R.fmt(''), '—');
  assert.equal(R.fmt('3.140'), '3.14');
  assert.equal(R.fmt(0), '0');
  assert.equal(R.fmt('abc'), '—');

  assert.deepEqual(R.parseTags('快手, 下饭、 快手'), ['快手', '下饭']);
  assert.deepEqual(R.parseTags(['A', 'B']), ['A', 'B']);
  assert.throws(() => R.parseTags('1、2、3、4、5'), /标签最多/);
});

test('食谱页：子栏目切换、筛选、搜索、跳转与恢复默认库', () => {
  const page = instance('recipes');
  page.onShow();
  assert.equal(page.data.tab, 0);
  assert.equal(page.data.foodTotal, 83);
  assert.equal(page.data.dishTotal, 36);
  assert.equal(page.data.count, 83);
  assert.equal(page.data.list.length, 83);
  assert.equal(page.data.cats.length, 9);
  assert.equal(page.data.cats[0].name, '全部');
  assert.ok(page.data.list.every((x) => x.cover && x.kcalText));

  page.chooseCat(event({ id: 'fruit' }));
  assert.equal(page.data.category, 'fruit');
  assert.equal(page.data.count, 13);
  page.chooseCat(event({ id: 'fruit' }));
  assert.equal(page.data.category, '');
  assert.equal(page.data.count, 83);

  page.input(event({}, '西红柿'));
  assert.equal(page.data.count, 1);
  assert.equal(page.data.list[0].id, 'tomato');
  page.clear();
  assert.equal(page.data.count, 83);

  page.switchTab(event({ index: 1 }));
  assert.equal(page.data.tab, 1);
  assert.equal(page.data.cats.length, 5);
  assert.equal(page.data.count, 36);
  assert.ok(page.data.list.every((x) => x.name && x.time));
  page.chooseCat(event({ id: 'fatloss' }));
  assert.equal(page.data.count, 12);
  page.input(event({}, '鸡胸'));
  assert.ok(page.data.count >= 3 && page.data.list.every((x) => x.category === 'fatloss'));
  page.input(event({}, '没有这道菜'));
  assert.equal(page.data.count, 0);
  page.resetFilter();
  assert.equal(page.data.count, 36);

  page.openDish(event({ id: 'tomato-egg' }));
  assert.equal(navigations.pop(), '/pages/recipe/recipe?id=tomato-egg');
  page.add();
  assert.equal(navigations.pop(), '/pages/recipe-edit/recipe-edit');
  page.switchTab(event({ index: 0 }));
  page.openFood(event({ id: 'tomato' }));
  assert.equal(navigations.pop(), '/pages/food/food?id=tomato');
  page.add();
  assert.equal(navigations.pop(), '/pages/food-edit/food-edit');

  R.saveFood('', foodForm());
  R.saveDish('', dishForm());
  page.onShow();
  assert.equal(page.data.foodTotal, 84);
  assert.equal(page.data.dishTotal, 37);
  page.resetLibrary();
  assert.equal(R.load('food').length, 83);
  assert.equal(R.load('dish').length, 36);
  assert.equal(page.data.foodTotal, 83);
  assert.equal(page.data.dishTotal, 36);
  assert.ok(toasts.includes('已恢复默认食谱库'));

  const dishTab = instance('recipes', { tab: 'dish' });
  dishTab.onShow();
  assert.equal(dishTab.data.tab, 1);
  assert.equal(dishTab.data.count, 36);
});

test('食材详情与编辑页：排序、校验、保存、删除', () => {
  const page = instance('food', { id: 'tomato' });
  page.onShow();
  assert.equal(page.data.item.name, '番茄');
  assert.equal(page.data.missing, false);
  page.moveDown();
  assert.equal(R.load('food')[1].id, 'tomato');
  page.moveUp();
  assert.equal(R.load('food')[0].id, 'tomato');
  page.moveUp();
  assert.ok(toasts.pop() === '已经是第一个食材' || toasts.includes('已经是第一个食材'));
  page.edit();
  assert.equal(navigations.pop(), '/pages/food-edit/food-edit?id=tomato');

  const edit = instance('food-edit', { id: 'tomato' });
  assert.equal(edit.data.ready, true);
  assert.equal(edit.data.form.name, '番茄');
  assert.equal(edit.data.categoryIndex, 0);
  assert.equal(edit.data.cover, '/images/foods/tomato.jpg');
  assert.equal(edit.data.hasCustomImage, false);
  edit.input(event({ field: 'name' }, '大番茄'));
  edit.input(event({ field: 'kcal' }, '18'));
  edit.input(event({ field: 'basis' }, '勿改'));
  edit.categoryChange(event({}, '1'));
  edit.basisChange(event({}, '1'));
  assert.equal(edit.data.form.category, 'fruit');
  assert.equal(edit.data.categoryIndex, 1);
  assert.equal(edit.data.form.basis, '熟');
  const before = edit.data.form.micros.length;
  edit.addMicro();
  assert.equal(edit.data.form.micros.length, before + 1);
  edit.microInput(event({ index: before - 1, field: 'note' }, '新说明'));
  edit.microInput(event({ index: before - 1, field: 'hack' }, 'x'));
  assert.equal(edit.data.form.micros[before - 1].note, '新说明');
  assert.equal(edit.data.form.micros[before - 1].hack, undefined);
  edit.removeMicro(event({ index: before }));
  assert.equal(edit.data.form.micros.length, before);

  edit.input(event({ field: 'name' }, ''));
  edit.save();
  assert.ok(toasts.includes('请填写食材名称'));
  edit.input(event({ field: 'name' }, '大番茄'));
  edit.input(event({ field: 'kcal' }, '9999'));
  edit.save();
  assert.ok(toasts.some((t) => t.includes('热量')));
  edit.input(event({ field: 'kcal' }, '18'));
  edit.save();
  const saved = R.get('food', 'tomato');
  assert.equal(saved.name, '大番茄');
  assert.equal(saved.category, 'fruit');
  assert.equal(saved.basis, '熟');
  assert.equal(saved.image, '/images/foods/tomato.jpg');
  assert.ok(saved.sources.length >= 2);
  assert.equal(navigations.pop(), 'back');

  const add = instance('food-edit');
  assert.equal(add.data.id, '');
  assert.equal(add.data.ready, true);
  add.input(event({ field: 'name' }, ' 水煮菜心 '));
  add.categoryChange(event({}, '0'));
  for (const [field, value] of [['kcal', '22'], ['carb', '3'], ['protein', '1.5'], ['fat', '0.3'], ['fiber', '1.2'], ['alpha', 'x']]) add.input(event({ field }, value));
  add.microInput(event({ index: 0, field: 'name' }, '维生素C'));
  add.microInput(event({ index: 0, field: 'amount' }, '30 mg'));
  add.save();
  const top = R.load('food')[0];
  assert.equal(top.name, '水煮菜心');
  assert.equal(top.kcal, 22);
  assert.equal(top.fiber, 1.2);
  assert.deepEqual(top.micros, [{ name: '维生素C', amount: '30 mg', note: '' }]);
  assert.equal(top.image, '');
  assert.equal(navigations.pop(), 'back');

  const removePage = instance('food', { id: 'tomato' });
  removePage.onShow();
  removePage.remove();
  assert.equal(R.get('food', 'tomato'), null);
  assert.equal(navigations.pop(), 'back');

  const ghost = instance('food', { id: 'ghost' });
  ghost.onShow();
  assert.equal(ghost.data.missing, true);
  assert.equal(ghost.data.item, null);
  ghost.remove();
  ghost.edit();
  assert.equal(navigations.length, 0);
});

test('菜谱详情与编辑页：配料与步骤可增删，保存校验并持久化', () => {
  const page = instance('recipe', { id: 'tomato-egg' });
  page.onShow();
  assert.equal(page.data.item.name, '番茄炒蛋');
  assert.ok(page.data.item.steps.length >= 5);
  page.moveUp();
  assert.ok(toasts.includes('已经是第一道菜谱'));
  page.moveDown();
  assert.equal(R.load('dish')[1].id, 'tomato-egg');
  page.edit();
  assert.equal(navigations.pop(), '/pages/recipe-edit/recipe-edit?id=tomato-egg');

  const edit = instance('recipe-edit', { id: 'tomato-egg' });
  assert.equal(edit.data.ready, true);
  assert.equal(edit.data.form.name, '番茄炒蛋');
  assert.equal(edit.data.form.category, 'homestyle');
  assert.equal(edit.data.categoryIndex, 0);
  assert.equal(edit.data.cover, '/images/recipes/tomato-egg.jpg');
  const ingCount = edit.data.form.ingredients.length;
  edit.addIngredient();
  assert.equal(edit.data.form.ingredients.length, ingCount + 1);
  edit.ingredientInput(event({ index: ingCount, field: 'name' }, '清水'));
  edit.ingredientInput(event({ index: ingCount, field: 'amount' }, '20 ml'));
  edit.ingredientInput(event({ index: ingCount, field: 'bad' }, 'x'));
  edit.addStep();
  const stepAt = edit.data.form.steps.length - 1;
  edit.stepInput(event({ index: stepAt }, '大火收汁 20 秒后装盘。'));
  edit.nutriInput(event({ field: 'kcal' }, '230'));
  edit.nutriInput(event({ field: 'bogus' }, '1'));
  edit.input(event({ field: 'tags' }, '快手、下饭'));
  edit.input(event({ field: 'servings' }, '3'));
  edit.difficultyChange(event({}, '1'));
  edit.categoryChange(event({}, '2'));
  edit.input(event({ field: 'tips' }, '少油更清爽\n番茄去皮口感更好'));
  edit.save();
  const saved = R.get('dish', 'tomato-egg');
  assert.equal(saved.category, 'staple');
  assert.equal(saved.difficulty, '中等');
  assert.equal(saved.servings, 3);
  assert.deepEqual(saved.tags, ['快手', '下饭']);
  assert.equal(saved.nutrition.kcal, 230);
  assert.equal(saved.ingredients.length, ingCount + 1);
  assert.equal(saved.ingredients.at(-1).name, '清水');
  assert.equal(saved.steps.length, 7);
  assert.equal(saved.steps.at(-1), '大火收汁 20 秒后装盘。');
  assert.equal(saved.tips.length, 2);
  assert.equal(saved.image, '/images/recipes/tomato-egg.jpg');
  assert.equal(navigations.pop(), 'back');

  const add = instance('recipe-edit');
  assert.equal(add.data.ready, true);
  add.input(event({ field: 'name' }, '新菜')); 
  add.save();
  assert.ok(toasts.includes('请至少填写 1 样配料'));
  add.ingredientInput(event({ index: 0, field: 'name' }, '鸡蛋'));
  add.ingredientInput(event({ index: 0, field: 'amount' }, '2 个'));
  add.save();
  assert.ok(toasts.includes('请至少填写 1 个步骤'));
  add.stepInput(event({ index: 0 }, '打散下锅中火炒 1 分钟。'));
  add.stepInput(event({ index: 5 }, '越界应忽略'));
  add.removeStep(event({ index: 0 }));
  assert.deepEqual(add.data.form.steps, ['']);
  add.removeIngredient(event({ index: 0 }));
  assert.deepEqual(add.data.form.ingredients, [{ name: '', amount: '', foodId: '' }]);
  add.ingredientInput(event({ index: 0, field: 'name' }, '鸡蛋'));
  add.ingredientInput(event({ index: 0, field: 'amount' }, '2 个'));
  add.stepInput(event({ index: 0 }, '打散下锅中火炒 1 分钟。'));
  add.input(event({ field: 'servings' }, '1'));
  add.save();
  const created = R.load('dish')[0];
  assert.equal(created.name, '新菜');
  assert.deepEqual(created.tags, ['家常菜']);
  assert.equal(created.emoji, '🍽️');
  assert.equal(created.image, '');
  assert.equal(R.load('dish').length, 37);

  const removePage = instance('recipe', { id: created.id });
  removePage.onShow();
  removePage.remove();
  assert.equal(R.get('dish', created.id), null);
  assert.equal(R.load('dish').length, 36);
  assert.equal(navigations.pop(), 'back');
});

test('封面图：相册选择保存到本机，可恢复默认，替换时清理旧图', async () => {
  const dropped = [];
  wx.removeSavedFile = ({ filePath }) => dropped.push(filePath);
  wx.saveFile = ({ tempFilePath, success }) => success({ savedFilePath: 'wxfile://usr/saved-' + tempFilePath });
  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'a.jpg' }] });

  const edit = instance('food-edit', { id: 'tomato' });
  edit.chooseImage();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(edit.data.form.image, 'wxfile://usr/saved-a.jpg');
  assert.equal(edit.data.cover, 'wxfile://usr/saved-a.jpg');
  assert.equal(edit.data.hasCustomImage, true);

  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'b.jpg' }] });
  edit.chooseImage();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(edit.data.form.image, 'wxfile://usr/saved-b.jpg');
  assert.deepEqual(dropped, ['wxfile://usr/saved-a.jpg']);
  edit.save();
  assert.equal(R.get('food', 'tomato').image, 'wxfile://usr/saved-b.jpg');
  assert.equal(R.foodDetail(R.get('food', 'tomato')).customImage, true);
  assert.equal(navigations.pop(), 'back');

  const edit2 = instance('food-edit', { id: 'tomato' });
  assert.equal(edit2.data.form.image, 'wxfile://usr/saved-b.jpg');
  edit2.resetImage();
  assert.equal(edit2.data.form.image, '/images/foods/tomato.jpg');
  assert.equal(edit2.data.hasCustomImage, false);
  assert.deepEqual(dropped, ['wxfile://usr/saved-a.jpg', 'wxfile://usr/saved-b.jpg']);
  edit2.save();
  assert.equal(R.get('food', 'tomato').image, '/images/foods/tomato.jpg');
  edit2.resetImage();
  assert.equal(dropped.length, 2);

  wx.chooseMedia = ({ fail }) => fail({ errMsg: 'chooseMedia:fail cancel' });
  const toastCount = toasts.length;
  edit2.chooseImage();
  assert.equal(toasts.length, toastCount);
  const kept = instance('food-edit', { id: 'tomato' });
  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'c.jpg' }] });
  kept.chooseImage();
  await new Promise((resolve) => setTimeout(resolve, 0));
  kept.save();
  const drop = instance('food', { id: 'tomato' });
  drop.onShow();
  drop.remove();
  assert.deepEqual(dropped.at(-1), 'wxfile://usr/saved-c.jpg');

  const dish = instance('recipe-edit', { id: 'tomato-egg' });
  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'dish.jpg' }] });
  dish.chooseImage();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(dish.data.form.image, 'wxfile://usr/saved-dish.jpg');
  assert.equal(dish.data.hasCustomImage, true);
  dish.resetImage();
  assert.equal(dish.data.form.image, '/images/recipes/tomato-egg.jpg');
  assert.deepEqual(dropped.at(-1), 'wxfile://usr/saved-dish.jpg');

  wx.chooseMedia = undefined;
  edit.chooseImage();
  assert.ok(toasts.some((t) => t.includes('不支持选择图片')));
});

test('食谱库存储键不进入完整备份的已知数据项', () => {
  R.load('food');
  R.load('dish');
  const BackupData = require('../miniprogram/utils/backup-data');
  const snapshot = BackupData.current();
  for (const name of snapshot.keys()) assert.ok(!name.startsWith('recipe:'), name);
  assert.equal(mem.has('recipe:foods'), true);
  assert.equal(mem.has('recipe:dishes'), true);
  assert.doesNotThrow(() => BackupData.totals(snapshot));
});

test('2.6 的 WebP 封面路径平滑迁移到 JPG，不丢自定义内容与顺序', () => {
  const legacy = [{
    id: 'tomato', name: '我的番茄', alias: '西红柿', category: 'fruit', emoji: '🍅', basis: '生',
    kcal: 20, carb: 4, protein: 0.9, fat: 0.2, fiber: 1.2, micros: [{ name: '维生素C', amount: '19 mg', note: '旧缓存' }],
    desc: '旧版编辑过的简介', tip: '旧版贴士', sources: ['旧来源 A', '旧来源 B'], image: '/images/foods/tomato.webp',
  }, {
    id: 'f-custom1', name: '自建食物', category: 'vegetable', emoji: '🥬', basis: '生',
    kcal: 10, carb: 2, protein: 0.5, fat: 0, fiber: 0, micros: [], desc: '', tip: '', sources: [], image: 'wxfile://usr/my-photo.jpg',
  }, {
    id: 'apple', name: '苹果', category: 'fruit', emoji: '🍎', basis: '生',
    kcal: 55, carb: 13.5, protein: 0.2, fat: 0.2, fiber: 2.4, micros: [], desc: '', tip: '', sources: [], image: '/images/foods/apple.webp',
  }];
  wx.setStorageSync('recipe:foods', legacy);
  const loaded = R.load('food');
  assert.equal(loaded.length, 3);
  assert.equal(loaded[0].id, 'tomato');
  assert.equal(loaded[0].name, '我的番茄');
  assert.equal(loaded[0].desc, '旧版编辑过的简介');
  assert.equal(loaded[0].image, '/images/foods/tomato.jpg');
  assert.equal(loaded[1].id, 'f-custom1');
  assert.equal(loaded[1].image, 'wxfile://usr/my-photo.jpg');
  assert.equal(loaded[2].image, '/images/foods/apple.jpg');
  // 卡片与详情直接用迁移后的 jpg，视为内置图而非自定义图
  const card = R.foodCard(loaded[0]);
  assert.equal(card.cover, '/images/foods/tomato.jpg');
  assert.equal(R.foodDetail(loaded[0]).customImage, false);
  assert.equal(R.foodDetail(loaded[0]).name, '我的番茄');
  // 再次编辑保存仍写 jpg，且旧数据中的自定义图片不被清理
  const form = R.foodForm(loaded[0]);
  assert.equal(form.image, '/images/foods/tomato.jpg');
  R.saveFood('tomato', form);
  assert.equal(R.get('food', 'tomato').image, '/images/foods/tomato.jpg');
  assert.equal(R.imagePath('/images/recipes/tomato-egg.webp'), '/images/recipes/tomato-egg.jpg');
  assert.equal(R.imagePath('wxfile://usr/a.webp'), 'wxfile://usr/a.webp');
  // 2.6 的菜谱缓存（图片路径同为 webp）同样平滑迁移
  wx.setStorageSync('recipe:dishes', [{ ...Seed.recipes[0], image: '/images/recipes/tomato-egg.webp', name: '旧菜名' }]);
  const dishes = R.load('dish');
  assert.equal(dishes[0].name, '旧菜名');
  assert.equal(dishes[0].image, '/images/recipes/tomato-egg.jpg');
});

test('存储写入失败时不产生半条数据', () => {
  R.load('food');
  wx.setStorageSync = () => { throw new Error('本机存储已满'); };
  assert.throws(() => R.saveFood('', foodForm()), /本机存储已满/);
  assert.equal(R.get('food', 'tomato').name, '番茄');
  assert.equal(R.load('food').length, 83);
});
