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
const workout = (start = 0) => T.exercises.slice(start, start + 4).map((x) => T.makeExercise(x, 3));
const food = { food: '食物 A', slot: '早餐', carb: '0.1', fat: '0', protein: '' };
beforeEach(() => {
  mem.clear();
  toasts.length = 0;
  global.wx = {
    getStorageSync: (k) => structuredClone(mem.get(k)),
    setStorageSync: (k, v) => mem.set(k, structuredClone(v)),
    getStorageInfoSync: () => ({ keys: [...mem.keys()] }),
    showToast: (o) => toasts.push(o.title),
    showModal: (o) => { o.success({ confirm: true }); if (o.complete) o.complete(); },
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

test('动作库保留原有动作，首次进入没有预制计划，可直接新建模板', () => {
  assert.equal(new Set(T.exercises.map((e) => e.name)).size, 55);
  assert.ok(T.exercises.every((x) => T.parts.includes(x.part) && T.units.includes(x.unit)));
  const page = instance('plans', { date: day });
  page.onShow();
  assert.deepEqual(page.data.plans, []);
  const home = instance('training'); home.changeDay(day);
  assert.equal(home.data.quick.length, 0);
  assert.equal(mem.size, 0);
});

test('模板深拷贝保留负重，清除勾选，更改或删除模板不改历史', () => {
  const items = workout();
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
  p.apply(workout());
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
  p.apply(workout());
  p.toggleSet(event({ i: 0, j: 0 }));
  p.apply(workout(4));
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
  assert.equal(next.data.recent.length, 0, '同一餐食与模板完全相同只显示一次');
  assert.equal(next.data.presets.length, 1);
  next.use(event({ source: 'presets', index: 0 }));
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
  D.saveDay('training', day, workout());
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

test('首页及模板页仅展示我的计划，编辑保存不改原来已记录的训练', () => {
  const home = instance('training'); home.changeDay(day);
  const planPage = instance('routine');
  assert.equal(planPage.dirty, undefined);
  planPage.nameInput(event({}, '  周一胸肩  '));
  planPage.commit(workout());
  planPage.save(); planPage.save();
  const stored = D.templates('training');
  assert.equal(stored.length, 1);
  assert.equal(stored[0].name, '周一胸肩');
  const menu = instance('plans', { date: day }); menu.onShow();
  assert.equal(menu.data.plans[0].total, 12);
  home.changeDay(day);
  home.startPlan(event({ id: home.data.quick[0].id }));
  const updated = instance('routine', { id: stored[0].id });
  updated.nameInput(event({}, '计划 A'));
  updated.removeExercise(0); updated.save();
  assert.equal(D.templates('training')[0].items.length, 3);
  assert.equal(D.day('training', day).length, 4);
  const duplicate = instance('routine');
  duplicate.nameInput(event({}, '计划 A')); duplicate.commit(workout()); duplicate.save();
  assert.match(toasts.at(-1), /同名/);
  assert.equal(D.templates('training').length, 1);
});

function recorded(name, sets, part = '胸部', unit = '次') {
  const item = T.makeExercise({ name, part, unit }, sets.length);
  item.sets.forEach((s, i) => {
    const [weight, reps, done = true] = sets[i];
    Object.assign(s, { weight, reps, done });
  });
  return item;
}

test('动作记忆跨月并越过最近 12 项，排除未来、当天、未完成、不同单位与部位', () => {
  const old = recorded('卧推', [['20','15'], ['40','9',false], ['37.5','8']]);
  D.saveDay('training', '2026-10-12', [old]);
  const others = Array.from({ length: 17 }, (_, i) => recorded('动作' + i, [['2','3']]));
  D.saveDay('training', '2026-11-29', others);
  D.saveDay('training', '2026-12-01', [
    recorded('卧推', [['98','10',false]]), recorded('卧推', [['50','30']], '胸部', '秒'),
    recorded('卧推', [['60','12']], '肩部'),
  ]);
  D.saveDay('training', day, [recorded('卧推', [['90','2']])]);
  D.saveDay('training', '2026-12-14', [recorded('卧推', [['100','1']])]);
  const history = T.history(day);
  assert.equal(history.last.date, '2026-12-01');
  const prior = history.byExercise.get(T.keyOf(old));
  assert.equal(prior.date, '2026-10-12');
  assert.deepEqual(prior.item.sets.map((s) => s.reps), ['15','8']);
  const p = instance('exercise', { date: day });
  p.input(event({ field: 'search' }, '卧推'));
  assert.equal(p.data.list.filter((x) => x.name === '卧推').length, 3);
  let added;
  p.getOpenerEventChannel = () => ({ emit: (name, items) => { added = items; } });
  const target = p.data.list.find((x) => x.name === '卧推' && x.part === '胸部' && x.unit === '次');
  p.toggle(event({ index: target.index })); p.submit();
  assert.deepEqual(added[0].sets.map((s) => [s.weight,s.reps,s.done]), [['20','15',false], ['37.5','8',false]]);
});

test('模板按组匹配记忆，明确的 0 和目标次数优先，手动替换不改已完成组、历史和模板', () => {
  const item = recorded('推举', [['15','10'], ['20.5','8']]);
  D.saveDay('training', '2026-12-10', [item]);
  const plan = recorded('推举', [['0',''], ['','12'], ['','']]);
  D.saveTemplate('training', { name: '上肢', items: [plan] });
  const p = instance('training'); p.changeDay(day);
  p.startPlan(event({ id: p.data.quick[0].id }));
  const values = () => p.data.items[0].sets.map((s) => [s.weight, s.reps]);
  assert.deepEqual(values(), [['0','10'],['20.5','12'],['','']]);
  assert.equal(p.data.summary.done, 0);
  assert.equal(p.data.hints[0].changed, true);
  p.toggleSet(event({ i: 0, j: 0 }));
  const modal = wx.showModal;
  wx.showModal = (o) => o.success({ confirm: false });
  p.useMemory(event({ i: 0 }));
  assert.equal(values()[1][1], '12');
  wx.showModal = modal;
  p.useMemory(event({ i: 0 }));
  assert.deepEqual(values(), [['0','10'],['20.5','8'],['','']]);
  assert.equal(p.data.hints[0].changed, false);
  assert.deepEqual(D.templates('training')[0].items[0], plan);
  assert.deepEqual(D.day('training', '2026-12-10')[0], item);
});

test('同日重复动作按出现顺序复用，空白日只复制实际完成的组', () => {
  const a = recorded('深蹲', [['25','10'], ['60','5',false]], '腿部');
  const b = recorded('深蹲', [['45','8']], '腿部');
  D.saveDay('training', '2026-12-12', [a,b]);
  const p = instance('training'); p.changeDay(day);
  assert.deepEqual(p.memory.get(T.keyOf(a)).item.sets.map((x) => x.weight), ['25','45']);
  p.repeatLast();
  assert.equal(p.data.items.length, 2);
  assert.equal(p.data.summary.total, 2);
  assert.equal(p.data.summary.done, 0);
  p.removeExercise(0); p.removeExercise(0);
  assert.equal(p.data.items.length, 0);
  assert.equal(p.data.last.date, '2026-12-12');
});

test('计时、自重和组数可以单独记录，补空保留同组已有值，整项可完成和撤销', () => {
  const p = instance('training'); p.changeDay(day);
  p.apply([recorded('平板支撑', [['','30'], ['0',''], ['','45']], '核心','秒')]);
  p.fillSets(event({ i: 0 }));
  assert.deepEqual(p.data.items[0].sets.map((s) => [s.weight, s.reps]), [['','30'],['0','30'],['0','45']]);
  p.toggleSet(event({ i: 0, j: 0 }));
  assert.equal(p.data.effect.set, p.data.items[0].sets[0].id);
  p.finishExercise(event({ i: 0 }));
  assert.equal(p.data.summary.done, 3);
  assert.equal(p.data.summary.volume, 0);
  assert.equal(p.data.effect.exercise, p.data.items[0].id);
  assert.equal(p.data.trained, 1);
  p.finishExercise(event({ i: 0 }));
  assert.equal(p.data.summary.done, 0);
  assert.equal(p.data.effect, null);
  assert.equal(p.data.trained, 0);
  assert.equal(D.day('training', day)[0].sets[0].reps, '30');
});

test('连输合并写盘，切日保存，迟到的失焦事件不修改另一天', () => {
  const p = instance('training'); p.changeDay(day); p.apply(workout());
  const next = '2026-12-14';
  D.saveDay('training', next, workout());
  const original = wx.setStorageSync;
  let writes = 0;
  wx.setStorageSync = (key, data) => { writes++; original(key, data); };
  const field = { i: 0, j: 0, field: 'weight', sid: p.data.items[0].sets[0].id };
  for (const v of ['4','42','42.','42.5']) p.onSetInput(event(field, v));
  assert.equal(writes, 0);
  p.changeDay(next);
  assert.equal(writes, 1);
  assert.equal(D.day('training', day)[0].sets[0].weight, '42.5');
  p.onSetBlur(event(field, '99'));
  assert.equal(p.data.items[0].sets[0].weight, '');
  assert.equal(writes, 1);
  p.onSetInput(event({ i: 0, j: 0, field: 'reps' }, '8'));
  p.onHide();
  assert.equal(writes, 2);
  assert.equal(D.day('training', next)[0].sets[0].reps, '8');
});

test('自动保存失败可重试，留在编辑当天，不虚报完成', (t) => {
  t.mock.method(console, 'error', () => {});
  const p = instance('training'); p.changeDay(day); p.apply(workout());
  const write = wx.setStorageSync;
  wx.setStorageSync = () => { throw Error('full'); };
  p.onSetInput(event({ i: 0, j: 0, field: 'reps' }, '7'));
  p.changeDay('2026-12-14');
  assert.equal(p.data.date, day);
  assert.equal(p.data.unsaved, true);
  assert.equal(p.data.items[0].sets[0].reps, '7');
  p.toggleSet(event({ i: 0, j: 0 }));
  assert.equal(p.data.summary.done, 0);
  assert.equal(p.data.effect, null);
  assert.equal(D.day('training', day)[0].sets[0].reps, '');
  wx.setStorageSync = write;
  assert.ok(p.flush());
  assert.equal(D.day('training', day)[0].sets[0].reps, '7');
  assert.equal(p.data.unsaved, false);
});

test('勾选立即落盘，未填次数不算容量，无效输入不会冲掉上一个正确值', () => {
  const p = instance('training'); p.changeDay(day); p.apply(workout());
  const field = { i: 0, j: 0, field: 'weight' };
  p.onSetInput(event(field, '20.25'));
  assert.equal(p.onSetInput(event(field, '20.259')), '20.25');
  p.toggleSet(event({ i: 0, j: 0 }));
  assert.equal(p.pending, false);
  assert.equal(D.day('training', day)[0].sets[0].weight, '20.25');
  assert.equal(p.data.summary.volume, 0);
  p.onSetInput(event({ ...field, field: 'reps' }, '8'));
  assert.equal(p.data.summary.volume, 162);
  p.onSetBlur(event({ ...field, field: 'reps' }, '8'));
  assert.equal(D.day('training', day)[0].sets[0].reps, '8');
});

test('复用最近整餐会排除当天和未来，跨月同餐多条都保留，重复操作不覆盖', () => {
  const first = { ...food, id: 'old1' };
  const second = { ...food, food: '食物 B', id: 'old2', carb: '2' };
  D.saveDay('meals','2026-11-30',[first,second]);
  D.saveDay('meals','2026-12-12',[{ ...food, slot: '午餐' }]);
  D.saveDay('meals','2026-12-14',[{ ...food, food: '未来的食物' }]);
  const p = instance('meals'); p.changeDay(day);
  assert.equal(p.data.groups[0].canRepeat, true);
  p.repeat(event({ index: 0 })); p.repeat(event({ index: 0 }));
  assert.equal(p.data.groups[0].canRepeat, false);
  const results = D.day('meals',day);
  assert.equal(results.length, 2);
  assert.notEqual(results[0].id, first.id);
  assert.equal(p.data.values[0].value, '2.1');
  assert.equal(p.data.values[1].value, '0');
  assert.equal(p.data.values[2].value, '—');
  assert.deepEqual(D.day('meals','2026-11-30'),[first,second]);
});

test('录入时切餐次不被模板带偏，放弃替换保留内容，近期数据可修改', () => {
  D.saveTemplate('meals', { ...food, name: '常用' });
  D.saveDay('meals','2026-12-12',[{ ...food, food: '另一餐', slot: '午餐' }]);
  const p = instance('meal-edit', { date: day, slot: 1 });
  assert.equal(p.data.recent.length, 1);
  p.use(event({ source: 'recent', index: 0 }));
  const confirm = wx.showModal;
  wx.showModal = (o) => o.success({ confirm: false });
  p.use(event({ source: 'presets', index: 0 }));
  assert.equal(p.data.food, '另一餐');
  wx.showModal = confirm;
  p.use(event({ source: 'presets', index: 0 }));
  assert.equal(p.data.slot, '午餐');
  p.save();
  assert.equal(D.day('meals',day)[0].slot, '午餐');
  assert.equal(D.templates('meals')[0].slot, '早餐');
});

test('相同饮食重复记入先确认，取消不落盘，零与空白能区分', () => {
  D.saveDay('meals', day, [{ ...food, id: 'x' }]);
  const p = instance('meal-edit', { date: day });
  p.setData({ ...food, fat: '0.00' });
  let shown = '';
  wx.showModal = (o) => { shown = o.title; o.success({ confirm: false }); o.complete(); };
  p.save();
  assert.match(shown, /相同/);
  assert.equal(D.day('meals',day).length, 1);
  p.setData({ fat: '' }); p.save();
  assert.equal(D.day('meals',day).length, 2);
});

test('保存并再记清空表单但留在同一餐；空食物和非法精度不写入', () => {
  const p = instance('meal-edit', { date: day, slot: 2 });
  p.input(event({ field: 'food' }, '米饭'));
  p.input(event({ field: 'carb' }, '.5'));
  assert.equal(p.input(event({ field: 'carb' }, '.555')), '.5');
  p.save(event({ more: true }));
  assert.equal(p.data.slot, '晚餐');
  assert.equal(p.data.food, '');
  assert.equal(p.data.carb, '');
  assert.equal(p.dirty, false);
  p.save();
  assert.equal(D.day('meals', day).length, 1);
  p.setData({ food: '青菜' }); p.save();
  assert.equal(D.day('meals', day).length, 2);
});

test('保存模板失败时餐食只保存一次，失效的模板和日期不能新建记录', () => {
  const original = wx.setStorageSync;
  wx.setStorageSync = (k, v) => { if (k.endsWith(':templates')) throw Error('full'); original(k,v); };
  const p = instance('meal-edit', { date: day });
  p.setData({ ...food, saveCopy: true }); p.save(); p.save();
  assert.equal(D.day('meals',day).length, 1);
  assert.equal(D.templates('meals').length, 0);
  assert.equal(instance('meal-edit', { date: day, use: 'gone' }).data.ready, false);
  assert.equal(instance('meal-edit', { date: '2026-02-30' }).data.ready, false);
  assert.equal(instance('routine', { id: 'gone' }).data.ready, false);
});

test('从常练动作创建模板只带入组数，之后开练跟随更新后的记录', () => {
  const x = recorded('杠铃卧推', [['35','10'],['37.5','8']]);
  D.saveDay('training', '2026-12-01', [x]);
  const pick = instance('exercise', { date: '2026-12-02', plan: '1' });
  let plan;
  pick.getOpenerEventChannel = () => ({ emit: (event, items) => { plan = items; } });
  pick.toggle(event({ index: 0 }));
  pick.submit();
  assert.deepEqual(plan[0].sets.map((s) => s.weight), ['','']);
  plan[0].sets[0].reps = '6';
  D.saveTemplate('training', { name: '胸', items: plan });
  D.saveDay('training', '2026-12-08', [recorded('杠铃卧推', [['42.5','8'],['45','7']])]);
  const p = instance('training'); p.changeDay(day);
  p.startPlan(event({ id: p.data.quick[0].id }));
  assert.deepEqual(p.data.items[0].sets.map((s) => [s.weight, s.reps]), [['42.5','6'],['45','7']]);
  assert.equal(D.templates('training')[0].items[0].sets[1].weight, '');
});

test('四个个人模板可调序，前三个在首页，重排不碰餐食模板和记录', () => {
  for (const name of ['A','B','C','D']) D.saveTemplate('training', { name, items: workout() });
  D.saveTemplate('meals', { ...food, name: 'A' });
  const page = instance('training'); page.changeDay(day);
  assert.deepEqual(page.data.quick.map((x) => x.name), ['D','C','B']);
  D.moveTemplateFirst('training', D.templates('training')[3].id);
  page.changeDay(day);
  assert.deepEqual(page.data.quick.map((x) => x.name), ['A','D','C']);
  assert.equal(page.data.planCount, 4);
  assert.equal(D.templates('meals')[0].name, 'A');
  assert.equal(D.day('training', day).length, 0);
});

test('空白训练日的周图和当日打勾同步统计，跨周只显示选中周', () => {
  const p = instance('training');
  D.saveDay('training','2026-12-07',[recorded('A', [['1','1'],['2','2']])]);
  D.saveDay('training','2026-12-06',[recorded('B', [['9','9']])]);
  p.changeDay(day);
  assert.equal(p.data.weekSets, 2);
  assert.equal(p.data.bars[0].height, 100);
  p.apply(workout()); p.toggleSet(event({ i: 0, j: 0 }));
  assert.equal(p.data.weekSets, 3);
  assert.equal(p.data.bars[6].height, 50);
  p.removeExercise(0);
  assert.equal(p.data.weekSets, 2);
  assert.equal(p.data.bars[6].height, 0);
});

test('历史月份损坏时仍允许记录今天，损坏月份保持原样', () => {
  const bad = { '2026-06-02': 'not an array' };
  mem.set('daily:training:2026-06', bad);
  mem.set('daily:meals:2026-06', bad);
  const home = instance('training'); home.changeDay(day); home.apply(workout());
  assert.equal(D.day('training',day).length, 4);
  const meals = instance('meals'); meals.changeDay(day);
  assert.equal(meals.data.groups.length, 4);
  const form = instance('meal-edit', { date: day, slot: 0 });
  form.setData(food); form.save();
  assert.equal(D.day('meals',day).length, 1);
  for (const kind of ['training','meals']) assert.deepEqual(mem.get('daily:' + kind + ':2026-06'), bad);
});

test('日期选择器、跨周与历史返回互不覆盖，连续点按只打开一个页面', () => {
  const home = instance('training'); home.changeDay(day);
  const routes = [];
  wx.navigateTo = (o) => routes.push(o);
  home.choosePlan(); home.choosePlan();
  assert.equal(routes.length, 1);
  assert.equal(routes[0].url, '/pages/routine/routine?reference=' + day);
  routes[0].complete();
  home.showHistory();
  routes[1].events.selectDate('2026-12-04');
  home.onShow();
  assert.equal(home.data.date, '2026-12-04');
  home.jumpWeek(event({ days: -7 }));
  assert.equal(home.data.date, '2026-11-27');
  home.pickDay(event({}, '2026-03-10'));
  assert.equal(home.data.date, '2026-03-10');
});

test('模板与餐食有修改才提示退出，保存失败不撤销退出保护', (t) => {
  t.mock.method(console, 'error', () => {});
  let enabled = 0, disabled = 0;
  wx.enableAlertBeforeUnload = () => enabled++;
  wx.disableAlertBeforeUnload = () => disabled++;
  const p = instance('meal-edit', { date: day });
  assert.equal(enabled, 0);
  p.input(event({ field: 'food' }, '鱼')); p.input(event({ field: 'protein' }, '10'));
  assert.equal(enabled, 1);
  const write = wx.setStorageSync;
  wx.setStorageSync = () => { throw Error('full'); };
  p.save();
  assert.equal(disabled, 0);
  assert.equal(p.data.food, '鱼');
  wx.setStorageSync = write;
  p.save();
  assert.equal(disabled, 1);
});
