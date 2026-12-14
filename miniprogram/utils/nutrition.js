// 营养量按百分之一克计算。只有三项完整时才显示按 4/4/9 估算的能量。
const D = require('./diary');
const M = require('./meals');

function normalizeGoals(form) {
  const goals = {};
  for (const { key } of M.macros) {
    const v = String(form[key] == null ? '' : form[key]).trim();
    if (!M.validGrams(v) || (v && Number(v) <= 0)) return null;
    goals[key] = v ? String(Number(v)) : '';
  }
  return goals;
}

function goals() {
  const values = normalizeGoals(D.preferences('meals', 'goals', {}));
  if (!values) throw new Error('营养目标格式异常');
  return values;
}

function saveGoals(form) {
  const values = normalizeGoals(form);
  if (!values) return false;
  D.savePreferences('meals', 'goals', values);
  return true;
}

function energy(values) {
  // 合计值可能大于单次输入允许的五位数。
  if (!values || M.macros.some(({ key }) => !/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(values[key]))) return '';
  const cents = (k) => Math.round(Number(values[k]) * 100);
  return String(Math.round(((cents('carb') + cents('protein')) * 4 + cents('fat') * 9) / 100));
}

function dashboard(totals, targets) {
  const amounts = {};
  const values = totals.map((m) => {
    if (!m.partial) amounts[m.key] = m.value;
    const target = targets[m.key] || '';
    const known = m.value !== '—';
    const diff = known ? (Math.round(target * 100) - Math.round(m.value * 100)) / 100 : null;
    const percent = target && known ? Math.min(100, Number(m.value) / target * 100) : 0;
    let status = '';
    if (target) {
      if (!known) status = '未记录';
      else if (m.partial) status = '部分未填';
      else if (diff > 0) status = '还差 ' + diff + ' g';
      else if (diff < 0) status = '超出 ' + (-diff) + ' g';
      else status = '已达目标';
    }
    return { ...m, target, percent, status, over: !!target && known && !m.partial && diff < 0 };
  });
  return {
    values, kcal: energy(amounts), targetKcal: energy(targets),
    hasGoals: values.some((v) => v.target),
  };
}

// 始终从选中的原份量换算，避免多次调整逐步舍入。未填项保持留空。
function scale(source, grams) {
  if (!source || !M.validGrams(grams) || !(Number(grams) > 0) || !(Number(source.grams) > 0)) return null;
  const result = {};
  for (const { key } of M.macros) {
    const v = source[key];
    if (v == null || v === '') { result[key] = ''; continue; }
    const scaled = Math.round(Math.round(Number(v) * 100) * Math.round(grams * 100) / Math.round(source.grams * 100));
    if (scaled > 9999999) return null;
    result[key] = String(scaled / 100);
  }
  return result;
}

module.exports = { normalizeGoals, goals, saveGoals, energy, dashboard, scale };
