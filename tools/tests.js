// tools/tests.js 家教统计助手逻辑单元测试（直接测 preview/js/vendor.js 打包的 utils）
'use strict';
const path = require('path');

// 环境垫片
global.window = {};
require(path.join(__dirname, '..', 'preview', 'js', 'vendor.js'));
const F = window.JJUtils.format;
const S = window.JJUtils.stats;
const D = window.JJUtils.demo;

// 内存版 localStorage + wx shim（给 store.js 用）
const mem = {};
global.localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
};
global.wx = {
  getStorageSync: (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return ''; } },
  setStorageSync: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
};
const Store = window.JJUtils.store;

let passed = 0;
let failed = 0;
function check(name, cond, detail) {
  if (cond) { passed++; console.log('  ✔ ' + name); }
  else { failed++; console.error('  ✘ ' + name + (detail ? '  → ' + detail : '')); }
}
function eq(name, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  check(name, ok, ok ? '' : `actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`);
}
function section(t) { console.log('\n== ' + t + ' =='); }

/* ================= format.js ================= */
section('format.js');
{
  eq('toDateStr roundtrip', F.toDateStr(F.parseDateStr('2026-08-05')), '2026-08-05');
  eq('fmtMoney thousands', F.fmtMoney(1234567.891), '1,234,567.89');
  eq('fmtMoney integer', F.fmtMoney(100), '100');
  eq('fmtMoney decimal', F.fmtMoney(1234.5), '1,234.5');
  eq('money prefix', F.money(240), '¥240');
  eq('fmtHours integer', F.fmtHours(2), '2小时');
  eq('fmtHours decimal', F.fmtHours(2.5), '2.5小时');
  eq('fmtFee', F.fmtFee(120), '120元/时');
  check('fmtDay today', F.fmtDay(new Date()) === '今天');
  // 修复：d+1==今天才是昨天，d-1==今天才是明天（曾写反）
  eq('fmtDay 明天', F.fmtDay(F.parseDateStr('2026-08-06'), '2026-08-05'), '明天');
  eq('fmtDay 昨天', F.fmtDay(F.parseDateStr('2026-08-04'), '2026-08-05'), '昨天');
  eq('fmtDay 今天', F.fmtDay(F.parseDateStr('2026-08-05'), '2026-08-05'), '今天');
  eq('fmtDay 普通日期', F.fmtDay(F.parseDateStr('2026-08-01'), '2026-08-05'), '8月1日');
  const seven = F.lastNDays(7);
  check('lastNDays length', seven.length === 7);
  eq('lastNDays last=today', F.toDateStr(seven[6]), F.toDateStr(new Date()));
  const leap = F.monthRange(2024, 2);
  eq('leap Feb days', F.toDateStr(leap.last), '2024-02-29');
  check('WEEKDAYS order (日=Sunday first)', F.WEEKDAYS.join('') === '日一二三四五六');
  check('GRADES count', F.GRADES.length >= 12);
  check('SUBJECTS includes 数学', F.SUBJECTS.indexOf('数学') >= 0);
  check('TIMESLOTS', F.TIMESLOTS.indexOf('晚上') >= 0);
  // 时间区间工具
  eq('extractTime', F.extractTime('周六 14:00'), '14:00');
  eq('extractTime 全角冒号', F.extractTime('周日 9：30'), '09:30');
  eq('extractTime 无时间', F.extractTime('上午'), '');
  eq('addHoursToTime 整点', F.addHoursToTime('14:00', 2), '16:00');
  eq('addHoursToTime 半小时', F.addHoursToTime('14:00', 1.5), '15:30');
  eq('addHoursToTime 跨天', F.addHoursToTime('23:00', 2), '01:00');
  eq('addHoursToTime 非法输入', F.addHoursToTime('', 2), '');
  eq('fmtTimeRange', F.fmtTimeRange('14:00', 2), '14:00-16:00');
  eq('fmtTimeRange 缺开始时间', F.fmtTimeRange('', 2), '');
}

/* ================= stats.js ================= */
section('stats.js');
{
  const sessions = [
    { date: '2026-07-28', studentId: 'a', studentName: 'A', subject: '数学', amount: 240, hours: 2, timeSlot: '上午' }, // 周二
    { date: '2026-08-01', studentId: 'b', studentName: 'B', subject: '英语', amount: 150, hours: 1.5, timeSlot: '晚上' }, // 周六
    { date: '2026-08-03', studentId: 'a', studentName: 'A', subject: '数学', amount: 240, hours: 2, timeSlot: '上午' }, // 周一
    { date: '2026-08-05', studentId: 'c', studentName: 'C', subject: '物理', amount: 320, hours: 2, timeSlot: '下午' }, // 周三
    { date: '2026-08-10', studentId: 'b', studentName: 'B', subject: '英语', amount: 160, hours: 2, timeSlot: '晚上' }, // 周一
  ];

  const agg = S.aggregate(sessions);
  eq('aggregate income', agg.income, 1110);
  eq('aggregate hours', agg.hours, 9.5);
  eq('aggregate count', agg.count, 5);
  eq('aggregate students', agg.studentCount, 3);

  eq('filterByRange inclusive', S.filterByRange(sessions, '2026-08-01', '2026-08-05').length, 3);
  eq('filterByRange open-ended', S.filterByRange(sessions, '2026-08-05', '').length, 2);

  const trend = S.dailyTrend(sessions, 5, '2026-08-05');
  eq('dailyTrend length', trend.length, 5);
  eq('dailyTrend first date', trend[0].date, '2026-08-01');
  eq('dailyTrend last date', trend[4].date, '2026-08-05');
  eq('dailyTrend 08-01 income', trend[0].income, 150);
  // 2026-08-01 是周六
  const wd0801 = new Date(2026, 7, 1).getDay();
  check('dailyTrend weekday mapping', trend[0].weekday === '周' + F.WEEKDAYS[wd0801]);
  eq('dailyTrend zero day (08-02)', trend[1].income, 0);

  const ms = S.monthlySeries(sessions, 3, '2026-08-31');
  eq('monthlySeries length', ms.length, 3);
  eq('monthlySeries last label', ms[2].label, '8月');
  eq('monthlySeries Aug income', ms[2].income, 870);

  const subj = S.subjectBreakdown(sessions);
  eq('subject top', subj[0].label, '数学');
  eq('subject top income', subj[0].income, 480);
  check('subject pct sums ~100', Math.abs(subj.reduce((s, x) => s + x.pct, 0) - 100) < 1.5);

  const stu = S.studentBreakdown(sessions);
  // A=480(数学), C=320(物理), B=310(英语)，降序
  eq('student top', stu[0].label, 'A');
  eq('student top income', stu[0].income, 480);
  eq('student 2nd', stu[1].label, 'C');
  eq('student 3rd', stu[2].label, 'B');

  const wd = S.weekdayBreakdown(sessions);
  // 08-01 周六、08-03 周一、08-05 周三、08-10 周一、07-28 周二
  eq('weekday 周六 income', wd[5].income, 150);
  eq('weekday 周一 income', wd[0].income, 400);
  eq('weekday 周三 income', wd[2].income, 320);

  const cmp = S.compareWithPrev(sessions, 5, '2026-08-10');
  eq('compareWithPrev cur', cmp.cur, 160);   // 08-06~08-10
  eq('compareWithPrev prev', cmp.prev, 710); // 08-01~08-05 (150+240+320)
  eq('compareWithPrev pct', cmp.pct, -77.5);
}

/* ================= store.js ================= */
section('store.js（wx 本地存储垫片）');
(async () => {
  await Store.clearAll();

  const stu = await Store.addStudent({ name: '张三', grade: '初中一年级', subject: '数学', feePerHour: 120, durationHours: 2 });
  check('addStudent returns id', !!stu.id);
  const stu2 = await Store.addStudent({ name: '李四', subject: '英语', feePerHour: 100 });
  check('addStudent unshift', (await Store.getStudents())[0].name === '李四');

  const rec = await Store.addSession({ studentId: stu.id, studentName: '张三', subject: '数学', date: '2026-08-05', hours: 2, feePerHour: 120 });
  eq('addSession amount', rec.amount, 240);
  await Store.addSession({ studentId: stu2.id, studentName: '李四', subject: '英语', date: '2026-08-06', hours: 1.5, feePerHour: 100 });

  const day = await Store.getSessionsByDate('2026-08-05');
  eq('getSessionsByDate', day.length, 1);

  const upd = await Store.updateSession(rec.id, { hours: 3 });
  eq('updateSession recompute amount', upd.amount, 360);

  const byId = await Store.getStudentById(stu.id);
  eq('getStudentById', byId.name, '张三');

  await Store.removeStudent(stu.id);
  eq('removeStudent cascade sessions', (await Store.getSessions()).length, 1);
  eq('removeStudent removes student', (await Store.getStudents()).length, 1);

  const d = D.generate(75);
  await Store.importData(d.students, d.sessions);
  eq('importData students', (await Store.getStudents()).length, d.students.length);
  eq('importData sessions', (await Store.getSessions()).length, d.sessions.length);

  await Store.clearAll();
  eq('clearAll', (await Store.getSessions()).length, 0);

  runSummary();
})();

/* ================= demo.js ================= */
section('demo.js');
{
  const d = D.generate(75);
  const now = new Date();
  check('demo 6 students', d.students.length === 6);
  check('demo sessions > 20', d.sessions.length > 20);
  let allOk = true;
  d.sessions.forEach((r) => {
    if (Math.round(r.amount * 100) !== Math.round(r.hours * r.feePerHour * 100)) allOk = false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) allOk = false;
    const dt = new Date(r.date);
    const age = Math.floor((now - dt) / 86400000);
    if (age > 75 || age < 0) allOk = false;
    if (!r.studentName || !r.subject) allOk = false;
  });
  check('demo session invariants (amount=hours*fee, valid dates, 0..75d old)', allOk);
  check('demo sessions have startTime', d.sessions.filter((r) => !r.startTime).length === 0);
  // 时间区间与时长一致：startTime + hours 不越界
  let rangeOk = true;
  d.sessions.forEach((r) => {
    if (F.addHoursToTime(r.startTime, r.hours) === '') rangeOk = false;
  });
  check('demo startTime+hours 均可算出结束时间', rangeOk);
  // 去重 id
  const ids = new Set(d.sessions.map((r) => r.id));
  check('demo session ids unique', ids.size === d.sessions.length);
}

function runSummary() {
  console.log(`\n===== 结果: ${passed} 通过, ${failed} 失败 =====`);
  if (failed) process.exit(1);
}
