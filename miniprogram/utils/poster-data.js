// 只把允许出现在图片上的展示字段交给画布。没有存储键、ID、备注、食物名称、历史或家教信息。
const F = require('./format');
const T = require('./training');
const M = require('./meals');
const N = require('./nutrition');
const D = require('./diary');

const maxRows = 10;
function clean(text) {
  return String(text || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

function load(date) {
  if (!D.dateOK(date)) throw new Error('日期无效');
  D.requireSaved();
  const records = D.day('training', date);
  const completed = T.completed(records);
  const meals = D.day('meals', date);
  let goals = {};
  try { goals = N.goals(); } catch (error) { goals = {}; }
  return {
    date, completed, total: records.reduce((sum, x) => sum + x.sets.length, 0), meals, goals,
    hasTraining: !!completed.length, hasMeals: !!meals.length,
  };
}

// “0”是用户明确记录的数值。空白不推断成自重或零次。
function span(sets, field, unit) {
  const numbers = sets.map((s) => s[field]).filter((v) =>
    v != null && v !== '' && T.validNumber(String(v), field, unit)).map(Number);
  if (!numbers.length) return { value: '—', range: false, partial: false };
  const lo = Math.min(...numbers);
  const hi = Math.max(...numbers);
  const partial = numbers.length !== sets.length;
  const suffix = field === 'reps' ? unit : '';
  const value = (hi === lo ? String(hi) : lo + '–' + hi) + suffix + (partial ? '*' : '');
  return { value, range: lo !== hi, partial };
}

function workout(source, weights) {
  const parts = new Map();
  let done = 0;
  let volume = 0;
  let partial = false;
  let range = false;
  for (const item of source.completed) {
    done += item.sets.length;
    const part = clean(item.part) || '其他';
    parts.set(part, (parts.get(part) || 0) + item.sets.length);
    if (weights && item.unit === '次') {
      for (const s of item.sets) {
        if (s.weight && s.reps && T.validNumber(String(s.weight), 'weight', '次') &&
          T.validNumber(String(s.reps), 'reps', '次')) {
          volume += Math.round(Number(s.weight) * 100) * Number(s.reps);
        }
      }
    }
  }
  const rows = source.completed.slice(0, maxRows).map((x) => {
    const w = weights && span(x.sets, 'weight', x.unit);
    const r = span(x.sets, 'reps', x.unit);
    range = range || r.range || !!(w && w.range);
    partial = partial || r.partial || !!(w && w.partial);
    return { name: clean(x.name), count: x.sets.length, weight: w ? w.value : '', reps: r.value };
  });
  return {
    done, total: source.total, count: source.completed.length,
    parts: Array.from(parts, ([part, n]) => part + ' ' + n + ' 组'), rows,
    volume: volume ? F.fmtMoney(volume / 100) : '', weights: weights && rows.some((row) => row.weight !== '—'),
    more: source.completed.length - rows.length, range, partial,
  };
}

// 按早餐、午餐、晚餐、加餐汇总四大营养素；只保留数值，不携带食物名称。
function diet(meals) {
  const summary = M.summary(meals);
  const slots = summary.groups.map((group) => {
    const totals = M.totals(group.items);
    const kcal = group.items.length ? N.dashboard(totals, {}).kcal : '';
    return {
      slot: group.slot,
      count: group.items.length,
      empty: !group.items.length,
      partial: totals.some((m) => m.partial),
      carb: totals[0].value,
      protein: totals[1].value,
      fat: totals[2].value,
      kcal,
    };
  });
  const values = summary.values;
  return {
    count: summary.mealCount, slots, partial: summary.partial,
    totals: {
      carb: values[0].value, protein: values[1].value, fat: values[2].value,
      kcal: N.dashboard(values, {}).kcal,
    },
  };
}

function pctOf(actual, target) {
  if (actual === '' || actual == null || target === '' || target == null) return 0;
  const a = Number(actual);
  const t = Number(target);
  if (!Number.isFinite(a) || !Number.isFinite(t) || t <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round(a / t * 1000) / 10));
}

// 计划摄入来自「每日营养目标」，实际摄入来自当天记录；缺目标时仍展示实际值。
function intakePlan(meals, goals) {
  const source = goals && typeof goals === 'object' ? goals : {};
  const rows = M.macros.map(({ key, label }) => {
    const raw = source[key];
    const target = raw == null || raw === '' || !/^\d+(?:\.\d+)?$/.test(String(raw)) ? '' : String(raw);
    const actual = meals.totals[key] === '—' ? '' : meals.totals[key];
    const diff = actual !== '' && target !== '' ? Math.round((Number(actual) - Number(target)) * 100) / 100 : null;
    return {
      key, label, actual: actual === '' ? '—' : actual, target,
      known: actual !== '', pct: pctOf(actual, target),
      over: diff != null && diff > 0, diff,
    };
  });
  const targetKcal = N.energy(source);
  const actualKcal = meals.totals.kcal;
  return {
    rows, hasGoals: rows.some((r) => r.target !== '') || !!targetKcal,
    targetKcal, actualKcal, kcalPct: pctOf(actualKcal, targetKcal), partial: meals.partial,
  };
}

function build(source, options = {}) {
  const date = source.date;
  const training = source.hasTraining && options.training !== false ? workout(source, options.weights !== false) : null;
  const meals = source.hasMeals && options.meals !== false ? diet(source.meals) : null;
  if (!training && !meals) return null;
  const plan = meals ? intakePlan(meals, options.goals || source.goals || {}) : null;
  return {
    date: date.replace(/-/g, '.'), weekday: F.fmtWeekday(F.parseDateStr(date)),
    title: training && meals ? '每日总结' : training ? '训练日记' : '饮食日记',
    training, meals, plan,
  };
}
module.exports = { load, build, maxRows };
