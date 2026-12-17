// 只把允许出现在图片上的展示字段交给画布。没有存储键、ID、备注、历史或家教信息。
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
  return {
    date, completed, total: records.reduce((sum, x) => sum + x.sets.length, 0), meals,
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

// 先按总字数限制极长的粘贴内容，短菜名不按项数截断。超出部分仍参与全餐统计。
function foodList(items) {
  let result = '';
  for (const item of items) {
    const name = clean(item.food);
    result += (result ? '、' : '') + name + (item.grams ? ' ' + item.grams + 'g' : '');
    if (result.length > 240) {
      return result.slice(0,240).replace(/[\ud800-\udbff]$/, '') + '… 共' + items.length + '项';
    }
  }
  return result;
}

function diet(meals, names) {
  const summary = M.summary(meals);
  const rows = summary.groups.filter((group) => group.items.length).map(({ slot, items }) => {
    const kcal = N.dashboard(M.totals(items), {}).kcal;
    const foods = names ? foodList(items) : '';
    return { slot, foods, count: items.length, kcal };
  });
  return {
    count: summary.mealCount, rows, names, partial: summary.partial,
    macros: summary.values, kcal: N.dashboard(summary.values, {}).kcal,
  };
}

function build(source, options = {}) {
  const date = source.date;
  const training = source.hasTraining && options.training !== false ? workout(source, options.weights !== false) : null;
  const meals = source.hasMeals && options.meals !== false ? diet(source.meals, options.foods !== false) : null;
  if (!training && !meals) return null;
  return {
    date: date.replace(/-/g, '.'), weekday: F.fmtWeekday(F.parseDateStr(date)),
    title: training && meals ? '每日总结' : training ? '训练日记' : '饮食日记',
    training, meals,
  };
}
module.exports = { load, build, maxRows };
