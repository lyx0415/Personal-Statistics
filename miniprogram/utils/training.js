const D = require('./diary');
const { uid } = require('./local');

const { parts, units, exercises } = require('./exercise-catalog');
const DEFAULT_SETS = 4;

function makeSet(source) {
  const s = source || {};
  return { id: uid(), weight: s.weight == null ? '' : String(s.weight), reps: s.reps == null ? '' : String(s.reps), done: false };
}

function makeExercise(item, count) {
  return {
    id: uid(), name: item.name, part: item.part, unit: item.unit,
    sets: Array.from({ length: count || DEFAULT_SETS }, () => makeSet(item)),
  };
}

function copyPlan(items) {
  return items.map((item) => ({
    id: uid(), name: item.name, part: item.part, unit: item.unit,
    sets: item.sets.map(makeSet),
  }));
}

function validNumber(value, field, unit) {
  if (value === '') return true;
  if (field === 'reps' && unit !== '分钟') return /^\d{1,5}$/.test(value) && Number(value) > 0;
  return /^(?:\d{1,5}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) &&
    (field === 'weight' || Number(value) > 0);
}

function summary(items) {
  let total = 0, done = 0, volume = 0;
  const byPart = {};
  items.forEach((item) => {
    total += item.sets.length;
    item.sets.forEach((s) => {
      if (!s.done) return;
      done++;
      byPart[item.part] = (byPart[item.part] || 0) + 1;
      if (item.unit === '次') volume += Math.round(Number(s.weight) * 100) * Number(s.reps);
    });
  });
  return {
    done, total, volume: volume / 100,
    percent: total ? Math.round(done * 100 / total) : 0,
    body: Object.keys(byPart).map((key) => key + ' ' + byPart[key] + ' 组').join('  ·  '),
  };
}

// 以所选训练日为界。按动作、部位和计量单位区分，避免把秒当成次数。
function keyOf(item) {
  return JSON.stringify([item.name.trim().toLowerCase(), item.part, item.unit]);
}

function completed(items) {
  return items.map((item) => ({ ...item, sets: item.sets.filter((s) => s.done) }))
    .filter((item) => item.sets.length);
}

function history(date, month) {
  return D.past('training', date, buildHistory, month);
}

function buildHistory(date, month) {
  const recent = scanHistory(date, month || D.monthData('training', date));
  const older = D.priorMonths('training', date, scanHistory);
  if (!recent.last) recent.last = older.last;
  for (const [key, item] of older.byExercise) {
    if (!recent.byExercise.has(key)) recent.byExercise.set(key, item);
  }
  for (const [key, olderChoices] of older.inputs) {
    const choices = recent.inputs.get(key);
    if (!choices) recent.inputs.set(key, olderChoices);
    else for (const field of ['weight','reps']) {
      for (const x of olderChoices[field]) addOption(choices[field], x.value, x.source);
    }
  }
  return recent;
}

function scanHistory(date, month) {
  const byExercise = new Map();
  const inputs = new Map();
  let last = null;
  function collect(items, d) {
    // 未勾选的手填数值可以作为有来源的建议，但不作为已完成记录自动回填。
    for (const item of items) {
      const key = keyOf(item);
      if (!inputs.has(key)) inputs.set(key, { weight: [], reps: [] });
      const choices = inputs.get(key);
      for (const s of item.sets) {
        const source = s.done ? d.slice(5) : '计划';
        addOption(choices.weight, s.weight, source);
        addOption(choices.reps, s.reps, source);
      }
    }
    const done = completed(items);
    if (!done.length) return;
    if (!last) last = { date: d, items: done };
    for (const x of done) {
      const key = keyOf(x);
      const entry = byExercise.get(key);
      if (!entry) {
        byExercise.set(key, { date: d, item: { ...x, sets: x.sets.slice() } });
      } else if (entry.date === d) {
        // 同一天分两次添加的同一动作，按当天记录顺序合并。
        entry.item.sets.push(...x.sets);
      }
    }
  }
  if (month) D.visitMonth(month, collect, date);
  else D.visit('training', collect, date);
  return { byExercise, last, inputs };
}

function addOption(options, raw, source) {
  if (options.length >= 10 || raw == null || raw === '' || !Number.isFinite(Number(raw))) return;
  const value = String(Number(raw));
  if (!options.some((x) => x.value === value)) options.push({ value, source });
}

function suggestions(item, j, field, previous, inputs, prefix = '', items = []) {
  const options = [];
  const key = keyOf(item);
  const last = previous && previous.get(key);
  const records = inputs && inputs.get(key);
  if (j > 0) addOption(options, item.sets[j - 1][field], '上组');
  const i = items.indexOf(item);
  for (let k = i - 1; k >= 0 && options.length < 10; k--) {
    const other = items[k];
    if (keyOf(other) !== key) continue;
    if (other.sets[j]) addOption(options, other.sets[j][field], '同日');
    for (const set of other.sets) addOption(options, set[field], '同日');
  }
  if (last && last.item.sets[j]) addOption(options, last.item.sets[j][field], '上次');
  if (records) records[field].forEach((x) => addOption(options, x.value, x.source));
  return options.filter((x) => validNumber(x.value, field, item.unit) && x.value.startsWith(prefix)).slice(0, 3);
}

function formatSet(s, unit) {
  return [s.weight !== '' && s.weight != null ? s.weight + 'kg' : '',
    s.reps ? s.reps + unit : ''].filter(Boolean).join(' × ');
}

function describe(item) {
  const sets = item.sets.filter((s) => s.done);
  const details = sets.map((s) => formatSet(s, item.unit)).filter(Boolean);
  if (details.length === sets.length && new Set(details).size === 1) {
    return details[0] + ' · ' + sets.length + ' 组';
  }
  return sets.length + ' 组' + (details.length ? ' · ' + details.join(' / ') : '');
}

// 不改组数、完成状态或源模板。多出的组不推算重量，显式 0 也属于已填写。
function remember(item, previous, replace = false) {
  if (!previous || keyOf(previous) !== keyOf(item)) return item;
  const sets = item.sets.map((s, j) => {
    const old = previous.sets[j];
    if (s.done || !old || !old.done) return s;
    const next = { ...s };
    for (const field of ['weight', 'reps']) {
      if ((replace || s[field] === '') && old[field] !== '' && old[field] != null) {
        next[field] = String(old[field]);
      }
    }
    return next;
  });
  return { ...item, sets };
}

function weekStats(days) {
  const max = Math.max(1, ...days.map((d) => d.value));
  return {
    trained: days.filter((d) => d.value > 0).length,
    weekSets: days.reduce((sum, d) => sum + d.value, 0),
    bars: days.map((d) => ({
      date: d.date, label: d.label, sets: d.value, height: Math.round(d.value / max * 100),
    })),
  };
}

function planCard(plan) {
  return {
    id: plan.id, name: plan.name, count: plan.items.length, total: summary(plan.items).total,
    description: plan.items.map((item) => item.name + ' ×' + item.sets.length).join('  /  '),
  };
}

module.exports = {
  parts, units, exercises, DEFAULT_SETS, makeSet, makeExercise, copyPlan, validNumber, summary, describe, formatSet,
  keyOf, completed, history, suggestions, remember, planCard, weekStats,
};
