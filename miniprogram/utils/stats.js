// utils/stats.js 纯统计函数（无 wx 依赖，可在 Node 中单元测试）
// 所有日期均为 'YYYY-MM-DD' 字符串；金额以元为单位（可能为小数）。

function pad2(n) { return n < 10 ? '0' + n : '' + n; }
function fmtLocal(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function parseLocal(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
function todayLocal() { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); }
function addDays(d, n) { const x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }

/** 按日期范围筛选（含边界）。from/to 为空则不限。 */
function filterByRange(sessions, from, to) {
  return sessions.filter((r) => {
    if (from && r.date < from) return false;
    if (to && r.date > to) return false;
    return true;
  });
}

/** 聚合：总收入 / 总课时 / 总课次 / 学生数 */
function aggregate(sessions) {
  let income = 0;
  let hours = 0;
  const studentSet = {};
  sessions.forEach((r) => {
    income += Number(r.amount || 0);
    hours += Number(r.hours || 0);
    if (r.studentId) studentSet[r.studentId] = true;
  });
  return {
    income: Math.round(income * 100) / 100,
    hours: Math.round(hours * 100) / 100,
    count: sessions.length,
    studentCount: Object.keys(studentSet).length,
  };
}

/**
 * 每日趋势（含 endDate 往前 n 天）。返回 [{date, weekday, income, count}]
 * endDate 为 'YYYY-MM-DD'，默认今天。
 */
function dailyTrend(sessions, nDays, endDate) {
  const end = endDate ? parseLocal(endDate) : todayLocal();
  const map = Object.create(null);
  sessions.forEach((r) => {
    if (!map[r.date]) map[r.date] = { income: 0, count: 0 };
    map[r.date].income += Number(r.amount || 0);
    map[r.date].count += 1;
  });
  const W = ['日', '一', '二', '三', '四', '五', '六'];
  const out = [];
  for (let i = nDays - 1; i >= 0; i--) {
    const d = addDays(end, -i);
    const ds = fmtLocal(d);
    const m = map[ds] || { income: 0, count: 0 };
    out.push({ date: ds, weekday: '周' + W[d.getDay()], income: m.income, count: m.count });
  }
  return out;
}

/** 最近 n 个月的月度汇总，返回 [{month:'2026-08', label:'8月', income, count}] */
function monthlySeries(sessions, nMonths, endDate) {
  const now = endDate ? parseLocal(endDate) : new Date();
  const map = Object.create(null);
  sessions.forEach((r) => {
    const m = r.date.slice(0, 7);
    if (!map[m]) map[m] = { income: 0, count: 0 };
    map[m].income += Number(r.amount || 0);
    map[m].count += 1;
  });
  const out = [];
  for (let i = nMonths - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const m = map[key] || { income: 0, count: 0 };
    out.push({ month: key, label: `${d.getMonth() + 1}月`, income: m.income, count: m.count });
  }
  return out;
}

/** 按字段分组聚合（内部） */
function groupBy(sessions, keyFn) {
  const map = Object.create(null);
  sessions.forEach((r) => {
    const k = keyFn(r) || '未填写';
    if (!map[k]) map[k] = { label: k, income: 0, count: 0 };
    map[k].income += Number(r.amount || 0);
    map[k].count += 1;
  });
  return map;
}

/** 科目收入分布，降序 */
function subjectBreakdown(sessions) {
  const map = groupBy(sessions, (r) => r.subject);
  const total = sessions.reduce((s, r) => s + Number(r.amount || 0), 0) || 1;
  return Object.keys(map)
    .map((k) => Object.assign({}, map[k], { pct: Math.round((map[k].income / total) * 1000) / 10 }))
    .sort((a, b) => b.income - a.income);
}

/** 学生收入分布，降序 */
function studentBreakdown(sessions) {
  const map = groupBy(sessions, (r) => r.studentId || r.studentName);
  sessions.forEach((r) => {
    const key = r.studentId || r.studentName || '未填写';
    map[key].label = r.studentName || '未填写';
  });
  const total = sessions.reduce((s, r) => s + Number(r.amount || 0), 0) || 1;
  return Object.keys(map)
    .map((k) => Object.assign({}, map[k], { pct: Math.round((map[k].income / total) * 1000) / 10 }))
    .sort((a, b) => b.income - a.income);
}

/** 星期分布（周一..周日），用于判断哪几天最赚钱 */
function weekdayBreakdown(sessions) {
  const W = ['一', '二', '三', '四', '五', '六', '日'];
  const counts = W.map(() => ({ income: 0, count: 0 }));
  sessions.forEach((r) => {
    const [y, m, d] = r.date.split('-').map(Number);
    const day = new Date(y, m - 1, d).getDay(); // 0=周日
    const idx = day === 0 ? 6 : day - 1; // 归一到 周一..周日
    counts[idx].income += Number(r.amount || 0);
    counts[idx].count += 1;
  });
  return W.map((w, i) => ({ label: '周' + w, income: counts[i].income, count: counts[i].count }));
}

/** 时段分布（早上/上午/.../晚上） */
function timeSlotBreakdown(sessions) {
  const map = groupBy(sessions, (r) => r.timeSlot || '未填写');
  return Object.keys(map)
    .map((k) => Object.assign({}, map[k]))
    .sort((a, b) => b.income - a.income);
}

/**
 * 环比：最近 n 天 vs 前一个 n 天，收入对比。
 * 返回 {cur, prev, pct}，pct = (cur-prev)/prev*100，prev 为 0 时返回 null。
 */
function compareWithPrev(sessions, nDays, endDate) {
  const end = endDate ? parseLocal(endDate) : todayLocal();
  const curFrom = addDays(end, -(nDays - 1));
  const prevTo = addDays(curFrom, -1);
  const prevFrom = addDays(prevTo, -(nDays - 1));
  const cur = aggregate(filterByRange(sessions, fmtLocal(curFrom), fmtLocal(end))).income;
  const prev = aggregate(filterByRange(sessions, fmtLocal(prevFrom), fmtLocal(prevTo))).income;
  const pct = prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null;
  return { cur, prev, pct };
}

// 短区间按日展示，长区间按自然月聚合，确保图和汇总覆盖同一批记录。
function rangeTrend(sessions, from, to) {
  if (!sessions.length) return { monthly: false, points: [] };
  const dates = sessions.map((s) => s.date).sort();
  const left = from || dates[0];
  const right = to || dates[dates.length - 1];
  const start = parseLocal(left);
  const end = parseLocal(right);
  const span = Math.round((end - start) / 86400000) + 1;
  if (span <= 90) return { monthly: false, points: dailyTrend(sessions, span, right) };
  const months = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1;
  return { monthly: true, points: monthlySeries(sessions, months, right) };
}

module.exports = {
  rangeTrend,
  filterByRange, aggregate, dailyTrend, monthlySeries,
  subjectBreakdown, studentBreakdown, weekdayBreakdown, timeSlotBreakdown,
  compareWithPrev,
};
