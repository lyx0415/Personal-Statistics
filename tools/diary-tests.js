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
const { reset, mem, toasts, instance, event } = require('./mini-mock');
beforeEach(reset);
const day = '2026-12-13';
const workout = (start = 0) => T.exercises.slice(start, start + 4).map((x) => T.makeExercise(x, 3));
const food = { food: '食物 A', slot: '早餐', carb: '0.1', fat: '0', protein: '' };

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
  assert.equal(new Set(T.exercises.map((e) => e.name)).size, 254);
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
  assert.deepEqual(summary.values.map((m) => m.value), ['0.3', '—', '0']);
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
  assert.equal(next.data.suggestions.length, 1, '同一餐食与模板完全相同只显示一次');
  assert.equal(next.data.suggestions[0].name, tpl.name);
  next.use(event({ index: 0 }));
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
  assert.deepEqual(added[0].sets.map((s) => [s.weight,s.reps,s.done]), [['20','15',false], ['37.5','8',false], ['','',false], ['','',false]]);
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
  assert.equal(p.data.values[1].value, '—');
  assert.equal(p.data.values[2].value, '0');
  assert.deepEqual(D.day('meals','2026-11-30'),[first,second]);
});

test('录入时切餐次不被模板带偏，放弃替换保留内容，近期数据可修改', () => {
  D.saveTemplate('meals', { ...food, name: '常用' });
  D.saveDay('meals','2026-12-12',[{ ...food, food: '另一餐', slot: '午餐' }]);
  const p = instance('meal-edit', { date: day, slot: 1 });
  assert.equal(p.data.suggestions[0].food, '另一餐');
  p.use(event({ index: 0 }));
  p.input(event({ field: 'food' }, '常用'));
  const confirm = wx.showModal;
  wx.showModal = (o) => { o.success({ confirm: false }); o.complete(); };
  p.use(event({ index: 0 }));
  assert.equal(p.data.food, '常用');
  assert.equal(p.data.suggestions[0].food, food.food);
  wx.showModal = confirm;
  p.use(event({ index: 0 }));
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

test('从常练动作创建模板默认四组且不固定历史重量，之后开练跟随更新后的记录', () => {
  const x = recorded('杠铃卧推', [['35','10'],['37.5','8']]);
  D.saveDay('training', '2026-12-01', [x]);
  const pick = instance('exercise', { date: '2026-12-02', plan: '1' });
  let plan;
  pick.getOpenerEventChannel = () => ({ emit: (event, items) => { plan = items; } });
  pick.toggle(event({ index: 0 }));
  pick.submit();
  assert.deepEqual(plan[0].sets.map((s) => s.weight), ['','','','']);
  plan[0].sets[0].reps = '6';
  D.saveTemplate('training', { name: '胸', items: plan });
  D.saveDay('training', '2026-12-08', [recorded('杠铃卧推', [['42.5','8'],['45','7']])]);
  const p = instance('training'); p.changeDay(day);
  p.startPlan(event({ id: p.data.quick[0].id }));
  assert.deepEqual(p.data.items[0].sets.map((s) => [s.weight, s.reps]), [['42.5','6'],['45','7'],['',''],['','']]);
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

const N = require('../miniprogram/utils/nutrition');
test('营养目标可逐项设置、清空，未填与明确零区分，进度封顶且不隐瞒超额', () => {
  const p = instance('goals');
  assert.equal(p.data.kcal, '');
  for (const [key, value] of Object.entries({ carb: '100', protein: '60', fat: '50' })) p.input(event({ key }, value));
  assert.equal(p.data.kcal, '1090');
  p.save();
  const page = instance('meals');
  D.saveDay('meals', day, [{ ...food, carb: '100.01', protein: '60', fat: '0' }]);
  page.changeDay(day);
  assert.deepEqual(page.data.values.map((x) => x.status), ['超出 0.01 g', '已达目标', '']);
  assert.deepEqual(page.data.values.map((x) => x.percent), [100,100,0]);
  assert.equal(page.data.kcal, '640');
  D.saveDay('meals', day, [food, { ...food, protein: '60' }]);
  page.changeDay(day);
  assert.equal(page.data.values[1].status, '部分未填');
  assert.equal(page.data.kcal, '');
  assert.equal(N.saveGoals({ carb: '0' }), false);
  assert.equal(N.goals().carb, '100');
  assert.ok(N.saveGoals({ carb: '.5' }));
  assert.equal(N.goals().protein, '');
  assert.ok(N.saveGoals({}));
  page.changeDay(day);
  assert.equal(page.data.hasGoals, false);
  assert.equal(D.day('meals', day).length, 2);
});

test('输入提示跨月查找、去重并保留不同份量，排除未来，仅打开时扫描', () => {
  const a = { ...food, food: '燕麦片', grams: '100', carb: '61.25', id: 'a' };
  D.saveDay('meals', '2025-03-01', [a]);
  D.saveDay('meals', '2026-11-28', [a, { ...a, id: 'b', grams: '50', carb: '30' }]);
  D.saveDay('meals', '2026-12-12', [{ ...food, food: '燕麦粥', slot: '加餐', id: 'c' }]);
  D.saveDay('meals', '2026-12-14', [{ ...food, food: '燕麦布丁', id: 'd' }]);
  const p = instance('meal-edit', { date: day });
  wx.getStorageSync = () => { throw Error('输入时不应读盘'); };
  p.input(event({ field: 'food' }, '燕 麦'));
  p.expand();
  assert.equal(p.data.matchCount, 3);
  assert.deepEqual(p.data.suggestions.map((x) => x.id), ['a', 'b', 'c']);
  p.use(event({ index: 0 }));
  p.input(event({ field: 'grams' }, '60'));
  assert.deepEqual([p.data.carb, p.data.protein, p.data.fat], ['36.75', '', '0']);
  p.input(event({ field: 'grams' }, '100'));
  assert.equal(p.data.carb, '61.25');
  p.input(event({ field: 'carb' }, '42'));
  p.input(event({ field: 'grams' }, '80'));
  assert.equal(p.data.carb, '42');
});

test('连续记餐能跨餐次使用刚记过的食物，模板与历史不会被换算覆盖', () => {
  const p = instance('meal-edit', { date: day });
  p.setData({ ...food, grams: '125', protein: '12.5', saveCopy: true });
  p.save(event({ more: true }));
  p.selectSlot(event({ slot: '午餐' }));
  p.use(event({ index: 0 }));
  p.input(event({ field: 'grams' }, '250'));
  p.save();
  const rows = D.day('meals', day);
  assert.deepEqual(rows.map((x) => x.protein), ['12.5','25']);
  assert.equal(D.templates('meals')[0].grams, '125');
  assert.deepEqual(E.diary('meals')[2].slice(3, 7), ['0.2', '25', '0', '250']);
});

const R = require('../miniprogram/utils/month-report');
test('月历按周一开始，月末夹取，跨年、闰日与六周月份', () => {
  assert.equal(R.move('2028-01-31', 1), '2028-02-29');
  assert.equal(R.move('2026-01-31', 1), '2026-02-28');
  assert.equal(R.move('2026-12-31', 1), '2027-01-31');
  assert.equal(R.move('2026-01-01', -1), '2025-12-01');
  const p = instance('insights');
  p.refresh('2026-03-31');
  assert.equal(p.data.cells.length, 42);
  assert.equal(p.data.cells[6].day, 1);
  p.pickMonth(event({}, '2028-02'));
  assert.equal(p.data.date, '2028-02-29');
  assert.equal(p.data.cells.filter((x) => x.day).length, 29);
  p.shift(event({ step: -1 }));
  assert.equal(p.data.date, '2028-01-29');
});

test('月统计区分计划和训练，计时不计容量，饮食按单项完整日均值', () => {
  const t = recorded('深蹲', [['22.25','8'],['55','5',false]], '腿部');
  const timed = recorded('支撑', [['5','30']], '核心','秒');
  const run = recorded('跑步', [['','4.5']], '有氧','分钟');
  D.saveDay('training', day, [t, timed, run]);
  D.saveDay('training','2026-12-03',workout());
  D.saveDay('training','2026-11-30',[t]);
  D.saveDay('meals', day, [food, { ...food, protein:'10' }]);
  D.saveDay('meals','2026-12-31',[{ ...food, protein: '20', carb: '0.3', fat: '5' }]);
  N.saveGoals({ carb: '1' });
  const p = instance('insights');
  p.refresh(day);
  assert.deepEqual(p.data.training, { days:1, done:3, total:16, volume:178, minutes:5 });
  assert.equal(p.data.distribution.length, 3);
  assert.equal(p.data.cells.find((x) => x.id === '2026-12-03').planned, true);
  assert.equal(p.data.cells.find((x) => x.id === day).trained, true);
  assert.equal(p.data.cells.find((x) => x.id === day).ate, true);
  assert.deepEqual(p.data.meals, { days:2, complete:1, foods:3, meals:2 });
  assert.deepEqual(p.data.averages.map((x) => [x.average,x.known]), [['0.25',2],['20',1],['2.5',2]]);
  wx.getStorageSync = () => { throw Error('切换统计项不应重新读盘'); };
  p.selectSection(event({ section:'meals' }));
  assert.equal(p.data.chart.goalLine, 100);
  p.selectMetric(event({ index: 1 }));
  assert.equal(p.data.chart.bars[12].known, false);
  assert.equal(p.data.chart.peak, 20);
  p.pick(event({ date: '2026-12-31' }));
  assert.equal(p.data.food.partial, false);
});

test('月历和日记双向定位，明细保存后回月历实时刷新，某板块损坏不阻断另一个', () => {
  wx.reLaunch = (o) => o.complete();
  const meals = instance('meals'); meals.changeDay(day);
  meals.showMonth();
  const p = instance('insights'); p.onShow();
  assert.equal(p.data.section, 'meals');
  assert.equal(p.data.date, day);
  p.pick(event({ date: '2026-12-01' }));
  p.open(event({ kind: 'training' }));
  const t = instance('training'); t.onShow();
  assert.equal(t.data.date, '2026-12-01');
  t.apply(workout()); t.toggleSet(event({ i:0, j:0 }));
  t.showMonth(); p.onShow();
  assert.equal(p.data.workout.done, 1);
  assert.equal(p.data.section,'training');
  mem.set('daily:meals:2026-12', { [day]: 'broken' });
  p.onShow();
  assert.equal(p.data.meals, null);
  assert.equal(p.data.training.days, 1);
  wx.reLaunch = (o) => { o.fail(); o.complete(); };
  p.open(event({ kind: 'meals' }));
  assert.equal(D.takeTarget('meals'), null);
});

const L = require('../miniprogram/utils/exercise-library');
const custom = { name: '我的支撑', part: '核心', unit: '秒', count: '2', weight: '2.5', reps: '45' };
test('动作库别名、组合搜索、加载更多和跨分类多选，复查时只移除指定动作', () => {
  const p = instance('exercise', { date: day });
  assert.equal(p.data.matches, T.exercises.length);
  assert.ok(p.data.list.length < p.data.matches);
  const size = p.data.list.length;
  p.onReachBottom();
  assert.ok(p.data.list.length > size);
  p.input(event({ field: 'search' }, 'RDL'));
  assert.equal(p.data.list[0].name, '罗马尼亚硬拉');
  p.toggle(event({ index: p.data.list[0].index }));
  p.choosePart(event({ part: '腿部' }));
  p.input(event({ field: 'search' }, '腿 倒蹬'));
  p.toggle(event({ index: p.data.list[0].index }));
  p.review();
  assert.deepEqual(p.data.list.map((x) => x.name), ['罗马尼亚硬拉','腿举']);
  p.toggle(event({ index: p.data.list[0].index }));
  assert.deepEqual(p.data.list.map((x) => x.name), ['腿举']);
});

test('自建动作仅存入库即可跨页面复用，验证去重、默认值、编辑和删除的独立性', () => {
  const p = instance('exercise', { manage: '1' });
  p.custom(); p.setData(custom); p.saveOnly();
  assert.equal(p.data.list.length, 1);
  assert.equal(D.day('training', day).length, 0);
  assert.ok(L.save({ ...custom, name:' 我的支撑 ' }).error);
  assert.ok(L.save({ ...custom, name: '平板支撑' }).error);
  assert.ok(L.save({ ...custom, count:'0' }).error);
  const q = instance('exercise', { date: day });
  q.choosePart(event({ part: '自建' }));
  let result;
  q.getOpenerEventChannel = () => ({ emit: (_, items) => { result = items; } });
  q.toggle(event({ index: q.data.list[0].index }));
  q.submit();
  assert.equal(result[0].sets.length, 2);
  assert.equal(result[0].sets[1].reps, '45');
  D.saveTemplate('training', { name: '计划', items:result });
  result[0].sets[0].done = true;
  result[0].sets[0].weight = '12';
  D.saveDay('training', day, result);
  const r = instance('exercise', { date: '2026-12-14' });
  assert.equal(r.data.list.filter((x) => x.name === custom.name).length, 1);
  assert.ok(r.data.list[0].saved);
  r.editSaved(event({ index: 0 }));
  r.input(event({ field:'name' }, '另一支撑'));
  r.saveOnly();
  assert.equal(L.read().length, 1);
  assert.equal(L.read()[0].name, '另一支撑');
  r.editSaved(event({ index: r.data.list[0].index }));
  r.removeSaved();
  assert.deepEqual(L.read(), []);
  assert.equal(D.templates('training')[0].items[0].name, custom.name);
  assert.equal(D.day('training', day)[0].sets[0].weight, '12');
});

test('自建动作新增时不改变已选动作，写入失败后可以原地重试', (t) => {
  t.mock.method(console, 'error', () => {});
  const p = instance('exercise',{ date:day });
  p.toggle(event({ index:0 })); p.custom(); p.setData(custom);
  const write = wx.setStorageSync;
  let emitted = 0;
  p.getOpenerEventChannel = () => ({ emit: (_, items) => {
    emitted++;
    assert.deepEqual(items.map((x) => x.name), ['杠铃卧推',custom.name]);
  } });
  wx.setStorageSync = () => { throw Error('full'); };
  p.submit();
  assert.equal(emitted,0);
  assert.equal(p.data.name,custom.name);
  wx.setStorageSync = write; p.submit(); p.submit();
  assert.equal(emitted,1);
  assert.equal(L.read().length,1);
});

test('输入候选按动作、部位和单位匹配，区分上组、历史与未完成计划，迟到失焦不覆盖选择', () => {
  const old = recorded('推举',[['30','8'],['32','6']]);
  D.saveDay('training', '2026-11-12', [old]);
  D.saveDay('training', '2026-12-12', [
    recorded('推举', [['45','10',false]]), recorded('推举',[['99','11']],'腿部'),
  ]);
  const p = instance('training'); p.changeDay(day);
  p.apply([old]);
  const ex = p.data.items[0];
  const field = { i:0, j:1, sid:ex.sets[1].id, field:'weight' };
  p.onSetFocus(event(field));
  assert.deepEqual(p.data.assist.options.map((x) => x.value), ['30','32','45']);
  assert.equal(p.data.assist.options[2].source, '计划');
  p.onSetInput(event(field,'4'));
  assert.deepEqual(p.data.assist.options.map((x) => x.value), ['45']);
  p.chooseOption(event({ ...field, value:'45' }));
  p.onSetBlur(event(field,'4'));
  assert.equal(p.data.items[0].sets[1].weight,'45');
  assert.equal(p.data.items[0].sets[1].reps,'6');
  assert.equal(D.day('training',day)[0].sets[1].done,false);
  p.onSetFocus(event(field)); p.removeSet(event(field));
  p.chooseOption(event({ ...field, value:'32' }));
  assert.equal(p.data.items[0].sets.length,1);
  p.changeDay('2026-12-14');
  assert.equal(p.data.assist,null);
});

test('带入已完成的最近数据优先于自建默认值，明确零和计时补全不混用', () => {
  L.save(custom);
  const t = recorded(custom.name, [['0','30']], custom.part, custom.unit);
  D.saveDay('training', '2026-12-01', [t]);
  const p = instance('exercise', { date: day });
  let added;
  p.getOpenerEventChannel = () => ({emit: (_, items) => { added = items; }});
  p.toggle(event({ index: 0 })); p.submit();
  assert.equal(added[0].sets[0].weight,'0');
  assert.equal(added[0].sets[0].reps,'30');
  const routine = instance('routine', { reference:day });
  routine.commit([T.makeExercise(custom)]);
  routine.onSetFocus(event({ i:0,j:0,field:'reps' }));
  assert.equal(routine.data.assist.unit,'秒');
  assert.equal(routine.data.assist.options[0].value,'30');
});

test('组间休息按真实时间校正，可延长、跳过、撤销，计划日不启动', (t) => {
  t.mock.timers.enable({ apis:['Date','setTimeout'], now: new Date(2026,11,14,12).getTime() });
  const p = instance('training');
  p.onShow();
  assert.equal(p.data.restSeconds, 0);
  wx.showActionSheet = (o) => o.success({ tapIndex:2 });
  p.configureRest(); p.apply(workout());
  p.toggleSet(event({ i:0,j:0 }));
  assert.equal(p.data.restLeft, '1:00');
  p.addRest(); p.onHide();
  t.mock.timers.tick(17000);
  p.onShow();
  assert.equal(p.data.restLeft,'0:58');
  p.toggleSet(event({ i:0,j:0 }));
  assert.equal(p.data.restLeft,'');
  p.toggleSet(event({ i:0,j:0 }));
  p.skipRest();
  assert.equal(p.data.restLeft,'');
  p.toggleSet(event({ i:0,j:1 }));
  t.mock.timers.tick(61000);
  assert.equal(p.data.restLeft,'');
  assert.equal(toasts.at(-1),'休息结束');
  p.changeDay(day); p.apply(workout()); p.toggleSet(event({ i:0,j:0 }));
  assert.equal(p.data.restLeft,'');
  const again = instance('training'); again.onShow();
  assert.equal(again.data.restSeconds,60);
  assert.equal(again.data.restLeft,'');
});

test('历史摘要减少重复读盘，当日无需重建，跨月补记和删除立即生效', () => {
  const older = '2026-11-30';
  const x = recorded('引体向上', [['10','6']], '背部');
  for (let i = 1; i < 25; i++) {
    const d = R.move(day, -i);
    D.saveDay('training', d, [x]);
    D.saveDay('meals', d, [{ ...food, food: '餐食' + i, id:'m' + i }]);
  }
  const read = wx.getStorageSync;
  let reads = 0;
  wx.getStorageSync = (k) => { reads++; return read(k); };
  const open = (name) => { reads = 0; return instance(name, { date:day }); };
  open('exercise');
  assert.ok(reads >= 24);
  open('meal-edit');
  assert.ok(reads >= 24);
  D.saveDay('training', day, workout());
  D.saveDay('meals', day, [food]);
  open('exercise'); assert.equal(reads,1);
  const next = open('meal-edit'); assert.equal(reads,2);
  assert.equal(next.data.suggestions[0].food, food.food);
  D.saveDay('training',older,[recorded('引体向上', [['20','7']], '背部')]);
  D.saveDay('meals',older,[{ ...food, food:'旧日补录' }]);
  assert.ok(open('exercise').data.list[0].detail.includes('20kg'));
  assert.equal(open('meal-edit').data.suggestions[1].food,'旧日补录');
  D.saveDay('training',older,[]);
  D.saveDay('meals',older,[]);
  assert.ok(open('exercise').data.list[0].detail.includes('10kg'));
  assert.equal(open('meal-edit').data.suggestions[1].food,'餐食1');
  D.clearHistoryCache();
  open('meal-edit'); assert.ok(reads >= 24);
});

test('本月动作表现合并同日重复动作，不合并单位，最大负重同重比较次数', () => {
  const d1 = '2026-12-01';
  const a = recorded('划船', [['32','8'], ['65','4',false]], '背部');
  const b = recorded('划船', [['32','12']], '背部');
  const c = recorded('划船', [['30','15']], '背部');
  const d = recorded('划船', [['10','35'], ['20','25']], '背部','秒');
  const e = recorded('引体向上', [['','6'],['0','10']], '背部');
  D.saveDay('training',d1,[a,b]); D.saveDay('training',day,[c,d,e]);
  const report = R.trainingReport(D.month('training',day));
  assert.deepEqual(report.exercises.map((x) => x.result), ['32 kg × 12 次','35 秒','10 次']);
  assert.deepEqual(report.exercises.map((x) => x.days),[2,1,1]);
  assert.equal(report.exercises[0].date,d1);
  assert.equal(report.exercises[0].sets,3);
  assert.equal(report.counts.volume,1090);
  assert.equal(report.counts.minutes,1);
});

test('同日重复训练能从之前输入中选择重量，重复点选只改变目标字段', () => {
  const a = recorded('深蹲', [['25','10']], '腿部');
  const b = recorded('深蹲', [['','12']], '腿部');
  const p = instance('training'); p.changeDay(day); p.apply([a,b]);
  const data = { i:1,j:0,sid:p.data.items[1].sets[0].id,field:'weight' };
  p.onSetFocus(event(data));
  assert.deepEqual(p.data.assist.options,[{ value:'25',source:'同日' }]);
  p.chooseOption(event({ ...data, value:'25' }));
  p.chooseOption(event({ ...data, value:'25' }));
  assert.equal(p.data.items[1].sets[0].reps,'12');
  assert.equal(p.data.items[1].sets[0].weight,'25');
  assert.equal(p.data.summary.done,0);
});

test('连续记餐返回高亮最新条目，屏内不滚动，屏外才定位', () => {
  const p = instance('meals'); p.changeDay(day);
  let route;
  wx.navigateTo = (o) => { route = o; o.complete(); };
  p.edit(event({ index:0 }));
  const edit = instance('meal-edit',{ date:day });
  edit.getOpenerEventChannel = () => ({ emit:(type, ...args) => route.events[type](...args) });
  edit.setData(food); edit.save(event({ more:true }));
  edit.setData({ ...food, food:'小米粥' }); edit.save();
  const id = D.day('meals',day)[1].id;
  const calls = [];
  wx.pageScrollTo = (o) => calls.push(o.selector);
  wx.getWindowInfo = () => ({ windowHeight:600 });
  let rect = { top:450, bottom:510 };
  wx.createSelectorQuery = () => ({
    in() { return this; }, select() { return this; }, boundingClientRect(fn) { fn(rect); return this; }, exec() {},
  });
  p.onShow();
  assert.equal(p.data.highlight,id);
  assert.equal(calls.length,0);
  rect = { top:570,bottom:650 };
  p.reveal(id);
  assert.deepEqual(calls,['#food-'+id]);
  p.changeDay('2026-12-15');
  assert.equal(p.data.highlight,'');
});

test('复查时逐个调整组数，历史多出的组留空，切回筛选不丢失，临时调整不改库或上次记录', () => {
  const old = recorded('上斜哑铃卧推', [['20','10'], ['25','8']]);
  D.saveDay('training','2026-12-02',[old]);
  const p = instance('exercise',{ date:day });
  p.toggle(event({ index:0 })); p.toggle(event({ index:1 }));
  p.review();
  p.adjustCount(event({ row:0,step:1 })); p.adjustCount(event({ row:1,step:-1 }));
  p.review(); p.review();
  assert.deepEqual(p.data.list.map((x) => x.count),[5,3]);
  let result;
  p.getOpenerEventChannel = () => ({emit: (_,items) => { result = items; }});
  p.submit();
  assert.deepEqual(result[0].sets.map((x) => x.weight),['20','25','','','']);
  assert.equal(result[1].sets.length,3);
  assert.deepEqual(D.day('training','2026-12-02'),[old]);
  assert.deepEqual(L.read(),[]);
});

test('新增和编辑目标失败保留输入，历史模板和目标与家教清理互相独立', async (t) => {
  t.mock.method(console, 'error', () => {});
  const p = instance('goals');
  p.input(event({ key:'protein' }, '100'));
  const write = wx.setStorageSync;
  wx.setStorageSync = () => { throw Error('full'); };
  p.save();
  assert.equal(p.dirty,true);
  assert.equal(p.data.form.protein,'100');
  assert.equal(N.goals().protein,'');
  wx.setStorageSync = write;
  p.save(); L.save(custom);
  await S.clearAll();
  assert.equal(N.goals().protein,'100');
  assert.equal(L.read()[0].name,custom.name);
  assert.equal(E.diary('training').length,1);
  assert.equal(E.diary('meals').length,1);
});

test('历史检索覆盖全部分页和被截断的长名称，跨月搜索不改记录', () => {
  D.saveDay('meals','2025-09-09',[{ ...food, food:'菜'.repeat(120)+'燕麦' }]);
  for (let i = 1; i <= 31; i++) D.saveDay('meals','2026-01-'+F.pad2(i),[food]);
  const p = instance('history',{ kind:'meals' });
  assert.equal(p.data.days.length,30);
  assert.ok(p.data.hasMore);
  p.search(event({}, '早餐 燕麦 2025'));
  assert.equal(p.data.days[0].date, '2025-09-09');
  assert.equal(p.data.hasMore, false);
  p.search(event({},'午餐'));
  assert.equal(p.data.total,0);
  p.clear(); p.more();
  assert.equal(p.data.days.length,32);
  D.saveDay('training',day,[recorded('T 杠划船',[['0','10']], '背部')]);
  const t = instance('history',{ kind:'training' });
  t.search(event({}, '背部 t 杠'));
  assert.equal(t.data.total,1);
  assert.equal(t.data.days[0].date,day);
});

test('旧餐食缺少营养字段或某项异常时，按未填处理，不污染热量和月均值', () => {
  const legacy = { food:'旧记录', slot:'晚餐', carb:'0' };
  assert.deepEqual(M.normalize(legacy), { ...legacy, protein:'', fat:'' });
  const info = M.summary([{ ...legacy, fat:'错误' }]);
  assert.deepEqual(info.values.map((x) => x.value), ['0','—','—']);
  assert.equal(N.dashboard(info.values,{}).kcal,'');
  assert.equal(N.energy({ carb:'100000', protein:'0', fat:'0' }), '400000');
  assert.throws(() => D.savePreferences('training','2026-12',[]));
  assert.throws(() => D.savePreferences('meals','templates',[]));
});

test('分享给朋友使用固定入口和封面，不带页面信息；朋友圈只用于五个独立主页面', () => {
  const app = require('../miniprogram/app.json');
  const timelinePages = ['pages/training/training', 'pages/meals/meals', 'pages/insights/insights', 'pages/calendar/calendar', 'pages/profile/profile'];
  const fs = require('node:fs');
  const path = require('node:path');
  const title = '个人统计助手 · 记训练、饮食和家教课时';
  const card = { title, path: '/' + app.pages[0], imageUrl: '/images/share-card.jpg' };
  const timeline = { title, query: 'from=timeline', imageUrl: '/images/share-icon.jpg' };
  for (const { imageUrl } of [card, timeline]) {
    const bytes = fs.readFileSync(path.join(__dirname, '../miniprogram', imageUrl));
    assert.equal(bytes.readUInt16BE(0), 0xffd8);
    assert.equal(bytes.readUInt16BE(bytes.length - 2), 0xffd9);
  }
  for (const route of app.pages) {
    const page = instance(route.split('/')[1], { date: day, kind: 'meals' });
    page.options = { id: 'private-id', date: day };
    page.data.studentName = '私人记录';
    for (const from of ['button', 'menu']) {
      assert.deepEqual(page.onShareAppMessage({ from, target: { dataset: page.options } }), card, route);
    }
    if (timelinePages.includes(route)) {
      assert.deepEqual(page.onShareTimeline(), timeline, route);
    } else assert.equal(page.onShareTimeline, undefined, route);
  }
});

test('朋友圈单页模式只展示说明，不访问个人存储；正常进入时恢复业务界面', () => {
  wx.getEnterOptionsSync = () => ({ scene: 1154 });
  const reject = () => { throw Error('不应访问个人数据'); };
  wx.getStorageInfoSync = wx.getStorageSync = wx.setStorageSync = reject;
  for (const name of ['training', 'meals', 'insights', 'calendar', 'profile']) {
    const page = instance(name);
    page.onShow();
    assert.equal(page.data.sharePreview, true, name);
  }
  assert.deepEqual(toasts, []);
  reset();
  wx.getLaunchOptionsSync = () => ({ scene: 1154 });
  const page = instance('training');
  page.onShow();
  assert.equal(page.data.sharePreview, true);
  wx.getEnterOptionsSync = () => ({ scene: 1001 });
  page.onShow();
  assert.equal(page.data.sharePreview, false);
  assert.equal(page.data.date, F.todayStr());
});
