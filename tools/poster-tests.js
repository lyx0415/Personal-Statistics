const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { instance, mem, event, reset, toasts } = require('./mini-mock');
const { examples } = require('./poster-fixtures');
const D = require('../miniprogram/utils/diary');
const N = require('../miniprogram/utils/nutrition');
const Data = require('../miniprogram/utils/poster-data');
const Art = require('../miniprogram/utils/poster-draw');
const { full, incomplete, busy } = examples();
const date = full.date;
const other = '2024-02-29';
beforeEach(reset);
function prepare() {
  const items = structuredClone(full.completed);
  items[0].id = '不能泄漏的ID';
  items[0].note = '私人备注';
  items[0].sets.push({ id: 'no', weight: '8888', reps: '8', done: false });
  items.push({ name: '计划动作', part: '腿部', unit: '次', sets: [{ weight: '7777', reps: '8', done: false }] });
  D.saveDay('training', date, items);
  D.saveDay('meals', date, full.meals);
  D.saveDay('meals', other, [{ ...full.meals[0], food: '其他日期食物' }]);
  mem.set('jiajiao:sessions', [{ studentName: '私人学生' }]);
}
function controls(t) {
  const exports = [], removed = [], jobs = [], canvas = {};
  t.mock.method(Art, 'draw', (_canvas, view, scale) => {
    assert.equal(canvas, _canvas);
    jobs.push({ view, scale });
    return { width: 750 * scale, height: 1200 * scale };
  });
  wx.createSelectorQuery = () => ({
    in() { return this; }, select(id) { assert.equal(id, '#poster'); return this; },
    fields(o) { assert.equal(o.node, true); return this; }, exec(cb) { cb([{ node: canvas }]); },
  });
  wx.canvasToTempFilePath = (args) => exports.push(args);
  wx.getFileSystemManager = () => ({ unlink: (o) => removed.push(o.filePath) });
  return { jobs, removed, exports };
}
test('日报只读选中日，按餐次汇总三大营养素与热量，不含食物名称与私人字段', () => {
  prepare();
  const snapshot = structuredClone(mem);
  const result = Data.build(Data.load(date));
  const { training: a, meals: b, plan } = result;
  assert.deepEqual([result.date, result.weekday], ['2026.12.17', '周四']);
  assert.equal(a.total, 20);
  assert.equal(a.done, 18);
  assert.equal(a.volume, '3,760');
  assert.deepEqual(a.parts, ['胸部 14 组', '手臂 4 组']);
  assert.deepEqual(a.rows[1], { name: '杠铃卧推', count: 4, weight: '45–60', reps: '8–12次' });
  assert.equal(a.rows[3].weight, '—');
  assert.equal(b.count, 4);
  assert.deepEqual(b.slots.map((x) => x.slot), ['早餐', '午餐', '晚餐', '加餐']);
  assert.deepEqual(b.slots.map((x) => [x.carb, x.protein, x.fat, x.kcal]), [
    ['41', '25', '16', '408'], ['85', '52.5', '14', '676'], ['56', '36', '20', '548'], ['24', '12', '3', '171'],
  ]);
  assert.deepEqual(b.totals, { carb: '206', protein: '125.5', fat: '53', kcal: '1803' });
  assert.equal(plan.hasGoals, false);
  assert.deepEqual(plan.rows.map((x) => [x.key, x.actual, x.target]), [
    ['carb', '206', ''], ['protein', '125.5', ''], ['fat', '53', ''],
  ]);
  assert.doesNotMatch(JSON.stringify(result), /不能泄漏|计划动作|8888|7777|私人|其他日期|牛奶|燕麦|鸡胸|三文鱼/);
  assert.deepEqual(snapshot, mem);
});
test('计划摄入与实际摄入对比：读取每日营养目标，支持超出、未设与部分目标', () => {
  prepare();
  N.saveGoals({ carb: '250', protein: '150', fat: '60' });
  const plan = Data.build(Data.load(date)).plan;
  assert.equal(plan.hasGoals, true);
  assert.equal(plan.actualKcal, '1803');
  assert.equal(plan.targetKcal, '2140');
  assert.equal(plan.rows[0].pct, 82.4);
  assert.equal(plan.rows[0].over, false);
  assert.equal(plan.rows[2].over, false);
  assert.equal(Data.build(Data.load(date), { training: false }).plan !== null, true);

  N.saveGoals({ carb: '100', protein: '150', fat: '60' });
  const over = Data.build(Data.load(date)).plan;
  assert.equal(over.rows[0].over, true);
  assert.equal(over.rows[0].pct, 100);
  assert.equal(over.rows[0].diff, 106);

  N.saveGoals({ carb: '250' });
  const partialGoals = Data.build(Data.load(date)).plan;
  assert.equal(partialGoals.hasGoals, true);
  assert.equal(partialGoals.targetKcal, '');
  assert.deepEqual(partialGoals.rows.map((x) => x.target), ['250', '', '']);

  wx.removeStorageSync('daily:meals:goals');
  const none = Data.build(Data.load(date)).plan;
  assert.equal(none.hasGoals, false);
  assert.equal(none.targetKcal, '');
});
test('隐藏信息在绘制前即移除，单独分享任一板块，空白和仅计划不能做成完成海报', () => {
  const privateView = Data.build(full, { weights: false });
  assert.equal(privateView.training.volume, '');
  assert.equal(privateView.training.weights, false);
  assert.ok(privateView.training.rows.every((r) => !r.weight));
  assert.doesNotMatch(JSON.stringify(privateView), /牛奶|燕麦|烤三文鱼|3,760|45–60/);
  assert.equal(Data.build(full, { training: false }).training, null);
  assert.equal(Data.build(full, { meals: false }).meals, null);
  assert.equal(Data.build(full, { meals: false }).plan, null);
  assert.equal(Data.build(full, { training: false, meals: false }), null);
  D.saveDay('training', date, [{ ...full.completed[0], sets: [{ done: false }] }]);
  assert.equal(Data.build(Data.load(date)), null);
  const p = instance('poster', { date });
  assert.equal(p.data.empty, true);
  assert.equal(p.data.working, false);
  assert.throws(() => Data.load('2024-02-31'), /日期/);
});
test('时间单位、未填、显式零、部分营养与特殊字符', () => {
  const result = Data.build(incomplete);
  assert.deepEqual(result.training.rows.map((r) => r.reps), ['45–60秒', '30.5分钟']);
  assert.equal(result.meals.totals.kcal, '');
  assert.equal(result.meals.slots[0].kcal, '');
  assert.equal(result.meals.slots[1].kcal, '106');
  assert.equal(result.meals.partial, true);
  const huge = Data.build(busy);
  assert.equal(huge.training.rows.length, 10);
  assert.equal(huge.training.more, 4);
  assert.equal(huge.training.done, 28);
  assert.equal(huge.training.partial, true);
  assert.equal(huge.meals.slots[0].count, 7);
  const empty = structuredClone(incomplete);
  empty.meals = [{ slot: '早餐', food: '水\n  无糖\u202e', carb: 0, protein: '0', fat: '0' }];
  empty.completed[0].sets[0].weight = '0';
  const zero = Data.build(empty);
  assert.equal(zero.meals.totals.kcal, '0');
  assert.equal(zero.meals.slots[0].kcal, '0');
  assert.equal(zero.meals.slots[0].carb, '0');
  assert.equal(zero.meals.slots[1].carb, '—');
  assert.equal(zero.training.rows[0].weight, '0*');
  assert.doesNotMatch(JSON.stringify(zero), /无糖|"food"/);
});
test('单餐超过十二项与长餐单只汇总数值，不携带名称和克数', () => {
  const { snacks } = examples();
  const summary = Data.build(snacks).meals;
  assert.equal(summary.slots[0].count, 13);
  assert.equal(summary.slots[0].kcal, '221');
  assert.equal(summary.slots[1].count, 18);
  const total = summary.totals.kcal;
  snacks.meals[0].food = '菜'.repeat(239) + '🍓';
  const cropped = Data.build(snacks).meals;
  assert.equal(cropped.totals.kcal, total);
  assert.doesNotMatch(JSON.stringify(cropped), /菜|黑麦|酸奶|煎蛋/);
});
test('入口传递当前日期，写入失败时不会分享过期数据', (t) => {
  const urls = [];
  wx.navigateTo = (o) => { urls.push(o.url); o.complete(); };
  for (const name of ['training', 'meals', 'insights']) {
    const p = instance(name);
    p.changeDay(other);
    p.showPoster();
  }
  assert.deepEqual(urls, Array(3).fill('/pages/poster/poster?date=' + other));
  const p = instance('training');
  p.changeDay(date);
  t.mock.method(p, 'flush', () => false);
  p.showPoster();
  assert.equal(urls.length, 3);
  p.setData({ sharePreview: true });
  p.showPoster();
  assert.equal(urls.length, 3);
});
test('切换范围、摘要、日期与卸载，丢弃过期图片，始终串行导出', (t) => {
  prepare();
  const { jobs, removed, exports } = controls(t);
  const p = instance('poster', { date });
  p.onReady();
  assert.equal(exports.length, 1);
  assert.equal(exports[0].fileType, 'png');
  assert.equal(exports[0].destWidth, 1125);
  p.change(event({ key: 'weights' }));
  p.change(event({ key: 'scope', value: 1 }));
  p.change(event({ key: 'theme', value: 'pine' }));
  p.render();
  assert.equal(exports.length, 1);
  exports[0].success({ tempFilePath: 'old' });
  assert.equal(exports.length, 2);
  assert.deepEqual(removed, ['old']);
  assert.equal(jobs[1].view.training.weights, false);
  assert.equal(jobs[1].view.meals, null);
  assert.equal(jobs[1].view.plan, null);
  assert.equal(jobs[1].scale, 1.5);
  exports[1].success({ tempFilePath: 'second' });
  assert.equal(p.data.image, 'second');
  p.pickDate(event({}, other));
  assert.equal(p.data.image, '');
  assert.deepEqual(removed, ['old', 'second']);
  p.render();
  assert.equal(jobs[2].view.date, '2024.02.29');
  assert.equal(jobs[2].view.training, null);
  p.onUnload();
  exports[2].success({ tempFilePath: 'too-late' });
  assert.deepEqual(removed, ['old', 'second', 'too-late']);
  assert.equal(p.data.image, '');
});
test('低内存重试单倍输出，失败可重试，旧图错误不能撤下新图', (t) => {
  prepare();
  const { exports } = controls(t);
  const p = instance('poster', { date });
  p.onReady();
  exports[0].fail();
  assert.equal(exports[1].destWidth, 750);
  exports[1].fail();
  assert.equal(p.data.working, false);
  assert.ok(p.data.message);
  p.retry(); p.render();
  exports[2].success({ tempFilePath: 'new' });
  p.error(event({ src: 'old' }));
  assert.equal(p.data.image, 'new');
  p.error(event({ src: 'new' }));
  assert.equal(p.data.image, '');
  assert.match(p.data.message, /失效/);
  p.onUnload();
});
test('只在明确点按时分享本地图片，关闭小程序入口，防连点与权限拒绝，旧微信可预览', (t) => {
  prepare();
  const { exports } = controls(t);
  const shares = [], saves = [], previews = [];
  let settings = 0;
  wx.showShareImageMenu = (o) => shares.push(o);
  wx.saveImageToPhotosAlbum = (o) => saves.push(o);
  wx.previewImage = (o) => previews.push(o);
  wx.openSetting = () => { settings++; };
  const p = instance('poster', { date });
  p.share(); p.save(); p.onReady();
  exports[0].success({ tempFilePath: 'wxfile://sample.png' });
  assert.equal(shares.length + saves.length, 0);
  p.share(); p.share(); p.save();
  assert.equal(shares.length, 1);
  assert.equal(saves.length, 0);
  assert.equal(shares[0].path, 'wxfile://sample.png');
  assert.equal(shares[0].needShowEntrance, false);
  shares[0].fail({ errMsg: 'share:fail cancel' }); shares[0].complete();
  assert.equal(previews.length, 0);
  p.save();
  assert.equal(saves[0].filePath, shares[0].path);
  wx.showModal = (o) => o.success({ confirm: false });
  saves[0].fail({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' }); saves[0].complete();
  assert.equal(settings, 0);
  p.save();
  wx.showModal = (o) => o.success({ confirm: true });
  saves[1].fail({ errMsg: 'saveImageToPhotosAlbum:fail auth deny' }); saves[1].complete();
  assert.equal(settings, 1);
  p.save();
  saves[2].success(); saves[2].complete();
  assert.match(toasts.at(-1), /已保存/);
  delete wx.showShareImageMenu;
  p.share();
  assert.deepEqual(previews[0].urls, ['wxfile://sample.png']);
  p.onUnload();
});
