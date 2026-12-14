// 自建动作只保存默认值。训练、模板、历史建议都是独立副本。
const T = require('./training');
const D = require('./diary');
const { uid } = require('./local');

function read() { return D.preferences('training', 'library', []); }

function validate(form) {
  if (!form.name.trim() || form.name.trim().length > 30) return '动作名称请填写 1 至 30 个字';
  if (!T.parts.includes(form.part) || !T.units.includes(form.unit)) return '请选择部位和单位';
  if (!/^\d{1,2}$/.test(form.count) || !Number(form.count)) return '组数请填写 1 至 99';
  if (!T.validNumber(form.weight, 'weight', form.unit) || !T.validNumber(form.reps, 'reps', form.unit)) {
    return '请检查重量与次数或时长';
  }
  return '';
}

function save(form, id) {
  const error = validate(form);
  if (error) return { error };
  const list = read();
  const key = T.keyOf(form);
  if (T.exercises.some((x) => T.keyOf(x) === key) || list.some((x) => x.id !== id && T.keyOf(x) === key)) {
    return { error: '已有同名同部位动作，请从库中选择' };
  }
  const item = {
    id: id || uid(), name: form.name.trim(), part: form.part, unit: form.unit,
    count: Number(form.count), weight: form.weight, reps: form.reps,
  };
  if (id) {
    const i = list.findIndex((x) => x.id === id);
    if (i < 0) return { error: '该动作已删除' };
    list[i] = item;
  } else list.unshift(item);
  D.savePreferences('training', 'library', list);
  return { item };
}

function remove(id) {
  D.savePreferences('training', 'library', read().filter((x) => x.id !== id));
}

function merge(custom, memory) {
  const library = new Map();
  for (const [key, entry] of memory) {
    const { item, date } = entry;
    library.set(key, { name: item.name, part: item.part, unit: item.unit, last: date.slice(5) + ' · ' + T.describe(item) });
  }
  for (const item of custom) {
    const key = T.keyOf(item);
    library.set(key, { ...library.get(key), ...item });
  }
  for (const item of T.exercises) {
    const key = T.keyOf(item);
    if (!library.has(key)) library.set(key, item);
  }
  return Array.from(library.values(), (item, index) => ({ ...item, index }));
}

function defaultCount(x, memory) {
  const old = memory.get(T.keyOf(x));
  if (old) return Math.min(99, old.item.sets.length);
  return x.count || (x.unit === '分钟' ? 1 : 3);
}

function toExercise(x, memory, forPlan, count = defaultCount(x, memory)) {
  const old = memory.get(T.keyOf(x));
  if (old && !forPlan) {
    const item = T.copyPlan([old.item])[0];
    item.sets = item.sets.slice(0, count);
    while (item.sets.length < count) item.sets.push(T.makeSet());
    return item;
  }
  // 创建模板时沿用组数，避免把历史数值写成固定目标。
  if (old) return T.makeExercise({ name: x.name, part: x.part, unit: x.unit }, count);
  return T.makeExercise(x, count);
}
module.exports = { read, validate, save, remove, merge, defaultCount, toExercise };
