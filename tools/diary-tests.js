// 独立于模拟器，不读写微信真实数据。node --test tools/diary-tests.js
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const D = require('../miniprogram/utils/diary');
const M = require('../miniprogram/utils/meals');
const T = require('../miniprogram/utils/training');
const E = require('../miniprogram/utils/export');
const S = require('../miniprogram/utils/store');
const F = require('../miniprogram/utils/format');
const Stats = require('../miniprogram/utils/stats');
const mem = new Map();
const toasts = [];
let page;
global.Page = (definition) => { page = definition; };

function instance(name, options = {}) {
  const p = require.resolve('../miniprogram/pages/' + name + '/' + name + '.js');
  delete require.cache[p];
  require(p);
  const obj = Object.assign({}, page, {
    data: structuredClone(page.data),
    setData(patch) {
      for (const [key, value] of Object.entries(patch)) {
        const keys = key.split(/[.\[\]]/).filter(Boolean);
        const field = keys.pop();
        keys.reduce((target, k) => target[k], this.data)[field] = value;
      }
    },
  });
  if (obj.onLoad) obj.onLoad(options);
  return obj;
}
const event = (dataset, value) => ({ currentTarget: { dataset }, detail: { value } });
const day = '2026-12-13';
const food = { food: '食物 A', slot: '早餐', carb: '0.1', fat: '0', protein: '' };
beforeEach(() => {
  mem.clear();
  toasts.length = 0;
  global.wx = {
    getStorageSync: (k) => structuredClone(mem.get(k)),
    setStorageSync: (k, v) => mem.set(k, structuredClone(v)),
    getStorageInfoSync: () => ({ keys: [...mem.keys()] }),
    showToast: (o) => toasts.push(o.title),
    showModal: (o) => o.success({ confirm: true }),
    setNavigationBarTitle: () => {},
    navigateBack: () => {},
  };
});

test('跨年周一到周日按本地日期显示，两个板块独立', () => {
  D.saveDay('meals', '2027-01-01', [food]);
  D.saveDay('meals', '2026-12-31', [food, food]);
  const w = D.week('meals', '2027-01-01', (a) => a.length);
  assert.equal(w.days[0].date, '2026-12-28');
  assert.equal(w.days[6].date, '2027-01-03');
  assert.deepEqual(w.days.map((d) => d.value), [0, 0, 0, 2, 1, 0, 0]);
  assert.deepEqual(D.day('training', '2027-01-01'), []);
});

test('非法日期和非法分区无法写入', () => {
  assert.throws(() => D.saveDay('meals', '2026-02-29', []));
  assert.throws(() => D.saveDay('profile', day, []));
  assert.equal(D.dateOK('2028-02-29'), true);
  assert.equal(mem.size, 0);
});

test('历史倒序、日期上界、提前停止，删除某天不影响其他天', () => {
  const days = ['2026-12-01', '2025-07-03', '2026-12-07', '2025-09-19'];
  days.forEach((d) => D.saveDay('meals', d, [food]));
  D.saveDay('meals', days[0], []);
  const history = [];
  D.visit('meals', (_, d) => { history.push(d); return false; }, '2026-12-07');
  assert.deepEqual(history, ['2025-09-19']);
  assert.equal(D.day('meals', '2026-12-07').length, 1);
});

test('16 个分化训练日均能找到相应的动作，默认未完成', () => {
  const plans = T.splits.flatMap(([group]) => T.plans(group));
  assert.equal(plans.length, 16);
  assert.equal(new Set(T.exercises.map((e) => e.name)).size, 55);
  for (const p of plans) {
    assert.ok(p.items.every((x) => T.parts.includes(x.part) && T.units.includes(x.unit)));
    assert.equal(T.summary(p.items).done, 0);
    assert.equal(T.summary(p.items).total, p.items.length * 3);
  }
});

test('模板深拷贝保留负重，清除勾选，更改或删除模板不改历史', () => {
  const items = T.plans('三分化')[0].items;
  Object.assign(items[0].sets[0], { done: true, reps: '12', weight: '42.5' });
  D.saveDay('training', day, items);
  D.saveTemplate('training', { name: 'A', items: T.copyPlan(items) });
  const tpl = D.templates('training')[0];
  assert.equal(tpl.items[0].sets[0].done, false);
  assert.notEqual(tpl.items[0].id, items[0].id);
  tpl.items[0].sets[0].weight = '0';
  D.saveTemplate('training', tpl);
  assert.equal(D.templates('training').length, 1);
  D.removeTemplate('training', tpl.id);
  assert.equal(D.templates('training').length, 0);
  assert.equal(T.summary(D.day('training', day)).volume, 510);
});

test('多部位统计只包括已完成组，时长不算重量容量', () => {
  const items = [T.makeExercise({ part: '核心', unit: '秒', reps: '30', weight: '5' }, 2),
    T.makeExercise({ part: '胸部', unit: '次', reps: '8', weight: '22.5' }, 3)];
  items.forEach((x) => { x.sets[0].done = true; });
  assert.deepEqual(T.summary(items), { total: 5, done: 2, volume: 180, percent: 40, body: '核心 1 组  ·  胸部 1 组' });
});

test('每组数字校验，允许徒手和仅记组数', () => {
  assert.ok(T.validNumber('', 'reps', '次'));
  assert.ok(T.validNumber('0', 'weight', '次'));
  assert.ok(T.validNumber('1.25', 'reps', '分钟'));
  for (const n of ['-2', '0', '2.5', '3e2', 'NaN', '0.5']) assert.equal(T.validNumber(n, 'reps', '次'), false);
});

test('补全空组、编辑、追加、撤销、删除均同步到当天，已有值不被覆盖', () => {
  const p = instance('training'); p.changeDay(day);
  p.apply(T.plans('全身')[0].items);
  p.onSetInput(event({ i: 0, j: 0, field: 'reps' }, '10'));
  p.onSetInput(event({ i: 0, j: 2, field: 'reps' }, '15'));
  p.fillSets(event({ i: 0 }));
  p.addSet(event({ i: 0 }));
  assert.deepEqual(p.data.items[0].sets.map((s) => s.reps), ['10','10','15','15']);
  p.toggleSet(event({ i: 0, j: 1 }));
  assert.equal(T.summary(D.day('training', day)).done, 1);
  p.toggleSet(event({ i: 0, j: 1 }));
  p.removeSet(event({ i: 0, j: 2 }));
  assert.equal(p.data.summary.done, 0);
  assert.equal(D.day('training', day)[0].sets.length, 3);
  p.removeExercise(0);
  assert.equal(D.day('training', day).length, 3);
});

test('计划追加不覆盖原训练，再练一次仅复用已完成内容', () => {
  const p = instance('training'); p.changeDay(day);
  p.apply(T.plans('二分化')[0].items);
  p.toggleSet(event({ i: 0, j: 0 }));
  p.apply(T.plans('二分化')[1].items);
  assert.equal(p.data.items.length, 8);
  p.changeDay('2026-12-14'); p.repeatLast();
  assert.equal(p.data.summary.total, 1);
  assert.equal(p.data.summary.done, 0);
  assert.equal(T.summary(D.day('training', day)).done, 1);
});

test('克数精度，空白与零区分，允许先只记食物', () => {
  const summary = M.summary([food, { ...food, carb: '0.2', slot: '加餐' }]);
  assert.deepEqual(summary.values.map((m) => m.value), ['0.3', '0', '—']);
  assert.equal(summary.partial, true);
  assert.equal(summary.mealCount, 2);
  assert.equal(M.normalize({ ...food, fat: '', carb: '' }).food, '食物 A');
  assert.equal(M.normalize({ ...food, food: ' ' }), null);
  assert.equal(M.normalize({ ...food, carb: '.25' }).carb, '0.25');
  for (const bad of ['-', '-1', 'Infinity', '1e5', '1.', '0.003', '1,2']) assert.equal(M.normalize({ ...food, carb: bad }), null);
});

test('记录、模板、最近同餐互相独立，双击保存只增加一条', () => {
  const p = instance('meal-edit', { slot: 0, date: day });
  p.setData({ ...food, saveCopy: true });
  p.save(); p.save();
  assert.equal(D.day('meals', day).length, 1);
  const tpl = D.templates('meals')[0];
  const next = instance('meal-edit', { slot: 0, date: '2026-12-14' });
  assert.equal(next.data.recent.length, 1);
  next.use(event({ source: 'recent', index: 0 }));
  next.setData({ carb: '15' }); next.save();
  assert.equal(D.day('meals', '2026-12-14')[0].carb, '15');
  assert.equal(D.templates('meals')[0].carb, '0.1');
  const edit = instance('meal-edit', { id: tpl.id, mode: 'template' });
  edit.remove();
  assert.equal(D.templates('meals').length, 0);
  assert.equal(D.day('meals', day).length, 1);
});

test('同餐多条小计，编辑更换餐次，删除保留另一条', () => {
  D.saveDay('meals', day, [{ ...food, id: 'a' }, { ...food, id: 'b' }]);
  assert.ok(M.summary(D.day('meals', day)).groups[0].label.includes('0.2g'));
  const p = instance('meal-edit', { id: 'a', date: day });
  p.selectSlot(event({ slot: '午餐' })); p.save();
  assert.equal(M.summary(D.day('meals', day)).mealCount, 2);
  instance('meal-edit', { id: 'b', date: day }).remove();
  assert.equal(D.day('meals', day)[0].slot, '午餐');
});

test('CSV 分板块、BOM、换行、逗号、引号和公式前缀', () => {
  D.saveDay('meals', day, [{ ...food, food: '=1+2,"蔬菜"\n第二行' }]);
  const csv = E.csv(E.diary('meals'));
  assert.equal(csv.charCodeAt(0), 0xfeff);
  assert.ok(csv.includes("'=1+2,"));
  assert.ok(csv.includes('""蔬菜""'));
  assert.equal(E.diary('training').length, 1);
  const row = E.tutoring([{ date: day, startTime: '09:00', hours: 1.25 }])[1];
  assert.equal(row[5], '10:15');
});

test('旧版账本键与三类数据隔离，家教清空不波及训练饮食和模板', async () => {
  assert.equal(S.KEYS.SESSIONS, 'jiajiao:sessions');
  mem.set('jiajiao:students', [{ id: 'old' }]);
  assert.equal((await S.getStudents())[0].id, 'old');
  D.saveDay('meals', day, [food]); D.saveTemplate('meals', food);
  D.saveDay('training', day, T.plans('三分化')[0].items);
  await S.clearAll();
  assert.equal(D.day('meals', day).length, 1);
  assert.equal(D.templates('meals').length, 1);
  assert.equal(D.day('training', day).length, 4);
});

test('家教读写失败会拒绝操作，第二次写入失败回滚', async () => {
  const a = await S.addStudent({ name: 'A' });
  await S.addSession({ studentId: a.id, hours: 1.5, feePerHour: 120 });
  const write = wx.setStorageSync;
  wx.setStorageSync = (k, v) => { if (k === S.KEYS.SESSIONS) throw Error('full'); write(k, v); };
  await assert.rejects(S.removeStudent(a.id), /full/);
  assert.equal((await S.getStudents()).length, 1);
  assert.equal((await S.getSessions()).length, 1);
  wx.getStorageSync = () => { throw Error('read'); };
  await assert.rejects(S.addStudent({ name: 'B' }), /read/);
  assert.equal(mem.get(S.KEYS.STUDENTS)[0].name, 'A');
});

test('无效旧数据不回写，保存失败不重置输入、不提示成功', async (t) => {
  mem.set('daily:meals:2026-12', { [day]: 'broken' });
  assert.throws(() => D.saveDay('meals', day, [food]));
  t.mock.method(console, 'error', () => {});
  const p = instance('student-edit');
  p.onFieldInput(event({ field: 'name' }, 'A'));
  wx.setStorageSync = () => { throw Error('full'); };
  await p.save();
  assert.match(toasts.at(-1), /失败/);
  assert.equal(p.data.form.name, 'A');
  assert.equal(p.saved, undefined);
});

test('小数课时与课时费、旧课时排序、日期时间输入', async () => {
  assert.equal(F.fmtHours(1.25), '1.25小时');
  assert.equal(F.fmtFee(120.5), '120.5元/时');
  assert.equal(F.extractTime('周五 25:90'), '');
  assert.equal(F.addHoursToTime('25:01', 1), '');
  assert.equal(F.validLesson('0.75', '100.5'), true);
  assert.equal(F.validLesson('1.255', '100.5'), false);
  assert.equal(Stats.aggregate([{ hours: 1.25 }]).hours, 1.25);
  await S.setSessions([{ date: day }, { date: day, startTime: '13:00' }, { date: day, startTime: '09:00' }]);
  assert.deepEqual((await S.getSessionsByDate(day)).map((x) => x.startTime), ['09:00','13:00',undefined]);
});

test('1.5 小时 × 90.05 元的预览、写入和重算均为 135.08', async () => {
  const p = instance('day-detail', { date: day });
  p.setData({ 'form.hours': '1.5', 'form.feePerHour': '90.05' });
  p.recompute();
  assert.equal(p.data.amountPreview, '¥135.08');
  const r = await S.addSession({ hours: 1.5, feePerHour: 90.05 });
  assert.equal(r.amount, 135.08);
  assert.equal((await S.updateSession(r.id, { note: '不更改金额' })).amount, 135.08);
});

test('跨年全部统计与自定义范围不截断到最近 90 天，同名学生分开统计', () => {
  const list = [{ date: '2025-11-01', studentName: 'A', studentId: '1', amount: 500 }, { date: day, studentName: 'A', studentId: '2', amount: 100 }];
  const stats = Stats.rangeTrend(list, '', '');
  assert.ok(stats.monthly);
  assert.equal(stats.points.length, 14);
  assert.equal(stats.points.reduce((s, x) => s + x.income, 0), 600);
  assert.equal(Stats.rangeTrend([list[1]], '2026-12-11', day).points.length, 3);
  assert.equal(Stats.studentBreakdown(list).length, 2);
});
