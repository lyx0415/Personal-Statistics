const D = require('./diary');
const slots = ['早餐', '午餐', '晚餐', '加餐'];
const macros = [
  { key: 'carb', label: '碳水' },
  { key: 'protein', label: '蛋白质' },
  { key: 'fat', label: '脂肪' },
];

function validGrams(v) {
  return v === '' || /^(?:\d{1,5}(?:\.\d{1,2})?|\.\d{1,2})$/.test(String(v));
}

function normalize(form) {
  if (!form || typeof form.food !== 'string') return null;
  const item = { slot: form.slot, food: form.food.trim() };
  if (!slots.includes(item.slot) || !item.food) return null;
  if (form.grams != null && String(form.grams).trim()) {
    const grams = String(form.grams).trim();
    if (!validGrams(grams) || Number(grams) <= 0) return null;
    item.grams = String(Number(grams));
  }
  for (const m of macros) {
    const v = form[m.key] == null ? '' : String(form[m.key]).trim();
    if (!validGrams(v)) return null;
    item[m.key] = v === '' ? '' : String(Number(v));
  }
  return item;
}

// 空白为未填，显式的 0 参与统计。按百分之一克相加，避免小数尾差。
function totals(list) {
  return macros.map(({ key, label }) => {
    let sum = 0;
    let known = 0;
    list.forEach((row) => {
      if (row[key] !== '' && row[key] != null && validGrams(row[key])) {
        sum += Math.round(Number(row[key]) * 100);
        known++;
      }
    });
    return { key, label, value: known ? String(sum / 100) : '—', partial: known < list.length };
  });
}

function describe(list) {
  return totals(list).map((m) => m.label + ' ' + m.value + (m.value === '—' ? '' : 'g')).join('  ');
}

function summary(list) {
  const values = totals(list);
  const groups = slots.map((slot, index) => {
    const items = list.filter((row) => row.slot === slot);
    return { slot, index, items, label: describe(items) };
  });
  return {
    values, groups, partial: values.some((m) => m.partial),
    mealCount: groups.filter((g) => g.items.length).length,
  };
}

function matches(a, b) {
  const val = (v) => v == null || v === '' ? '' : String(Number(v));
  return a.slot === b.slot && a.food.trim() === b.food.trim() &&
    val(a.grams) === val(b.grams) && macros.every(({ key }) => val(a[key]) === val(b[key]));
}

// 同一天同一个餐次的多条食物一起复用。严格排除当日和未来的记录。
function lastMeals(date, month) {
  const recent = scan(date, month || D.monthData('meals', date));
  if (recent.size < slots.length) {
    const older = D.priorMonths('meals', date, scan);
    for (const [slot, entry] of older) if (!recent.has(slot)) recent.set(slot, entry);
  }
  return recent;
}

function scan(date, month) {
  const latest = new Map();
  function collect(list, d) {
    for (const item of list) {
      if (!latest.has(item.slot)) latest.set(item.slot, { date: d, items: [] });
      const meal = latest.get(item.slot);
      if (meal.date === d) meal.items.push(item);
    }
    if (latest.size === slots.length) return false;
  }
  if (month) D.visitMonth(month, collect, date);
  else D.visit('meals', collect, date);
  return latest;
}

module.exports = { slots, macros, validGrams, normalize, totals, describe, summary, matches, lastMeals };
