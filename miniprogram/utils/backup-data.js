// 备份只接受程序已知的数据项，文件中的文本永远不能直接充当本机存储键。
// 保持 2.x 的存储格式和记录顺序。校验时不补默认值、不重建 ID、不折算重量或金额。
const D = require('./diary');
const T = require('./training');
const M = require('./meals');
const N = require('./nutrition');
const { KEYS } = require('./store');

const fixed = new Map([
  ['training:templates', [D.prefix('training') + 'templates', '训练模板']],
  ['training:library', [D.prefix('training') + 'library', '自建动作']],
  ['training:rest', [D.prefix('training') + 'rest', '组间休息']],
  ['meals:templates', [D.prefix('meals') + 'templates', '餐食模板']],
  ['meals:goals', [D.prefix('meals') + 'goals', '营养目标']],
  ['tutoring:students', [KEYS.STUDENTS, '学生档案']],
  ['tutoring:sessions', [KEYS.SESSIONS, '课时记录']],
  ['tutoring:settings', [KEYS.SETTINGS, '家教设置']],
]);

function describe(name) {
  if (fixed.has(name)) {
    const [key, title] = fixed.get(name);
    return { key, title };
  }
  const match = /^(training|meals):(\d{4}-\d{2})$/.exec(name);
  if (!match || !D.dateOK(match[2] + '-01')) throw new Error('备份含无法识别的数据项，请检查文件或更新小程序');
  return {
    key: D.monthKey(match[1], match[2] + '-01'),
    title: match[1] === 'training' ? '训练记录' : '饮食记录',
  };
}

function current() {
  const keys = new Set(wx.getStorageInfoSync().keys);
  const names = [];
  for (const [name, [key]] of fixed) if (keys.has(key)) names.push(name);
  for (const kind of ['training', 'meals']) {
    const prefix = D.prefix(kind);
    for (const key of keys) {
      if (key.startsWith(prefix) && /^\d{4}-\d{2}$/.test(key.slice(prefix.length))) {
        names.push(kind + ':' + key.slice(prefix.length));
      }
    }
  }
  const snapshot = new Map();
  for (const name of names.sort()) {
    const value = wx.getStorageSync(describe(name).key);
    if (!object(value) && !Array.isArray(value)) throw new Error('本机记录读取失败，请先检查本机存储');
    snapshot.set(name, JSON.stringify(value));
  }
  return snapshot;
}

const object = (v) => v && typeof v === 'object' && !Array.isArray(v);
const text = (s) => typeof s === 'string' && s.trim().length > 0;
const id = (s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(s);
const numeric = (v) => (typeof v === 'number' || text(v)) && Number.isFinite(Number(v)) && Number(v) >= 0;
const optionalText = (row, fields) => fields.every((key) => row[key] == null || typeof row[key] === 'string');

function list(rows, valid) {
  if (!Array.isArray(rows)) return false;
  const ids = new Set();
  for (const row of rows) {
    if (!object(row) || !id(row.id) || ids.has(row.id) || !valid(row)) return false;
    ids.add(row.id);
  }
  return true;
}
function exercise(x) {
  return text(x.name) && T.parts.includes(x.part) && T.units.includes(x.unit);
}
function values(s, unit) {
  return ['weight', 'reps'].every((key) => (typeof s[key] === 'string' || typeof s[key] === 'number') &&
    T.validNumber(String(s[key]), key, unit));
}
function movement(x) {
  return exercise(x) && list(x.sets, (s) => typeof s.done === 'boolean' && values(s, x.unit)) && x.sets.length;
}
function meal(x) {
  return optionalText(x, ['food','slot']) && !!M.normalize(x) &&
    ['carb','protein','fat','grams'].every((k) => x[k] == null || ['string','number'].includes(typeof x[k]));
}

function inspect(name, v, c) {
  const [kind, slot] = name.split(':');
  if (/^\d{4}-\d{2}$/.test(slot)) {
    if (!object(v)) return false;
    for (const day of Object.keys(v)) {
      if (!D.dateOK(day) || day.slice(0, 7) !== slot || !list(v[day], kind === 'training' ? movement : meal)) return false;
      if (kind === 'training') {
        c.exercises += v[day].length;
        for (const x of v[day]) c.sets += x.sets.length;
      } else c.meals += v[day].length;
    }
    return true;
  }
  switch (name) {
    case 'training:templates':
      c.plans = v.length;
      return list(v, (x) => text(x.name) && list(x.items, movement));
    case 'meals:templates':
      c.recipes = v.length;
      return list(v, (x) => text(x.name) && meal(x));
    case 'training:library':
      c.library = v.length;
      return list(v, (x) => exercise(x) && values(x, x.unit) &&
        Number.isInteger(x.count) && x.count > 0 && x.count <= 99);
    case 'training:rest':
      c.rest = true;
      return object(v) && Number.isInteger(v.seconds) && v.seconds >= 0;
    case 'meals:goals':
      c.goals = true;
      return object(v) && !!N.normalizeGoals(v);
    case 'tutoring:students':
      c.students = v.length;
      return list(v, (x) => text(x.name) && optionalText(x, ['grade','subject','address','classTime','note']));
    case 'tutoring:sessions':
      c.sessions = v.length;
      return list(v, (x) => id(x.studentId) && text(x.studentName) && D.dateOK(x.date) &&
        [x.hours, x.feePerHour, x.amount].every(numeric) && optionalText(x, ['startTime','timeSlot','subject','note']));
    case 'tutoring:settings':
      c.settings = true;
      return object(v);
    default: return false;
  }
}

function totals(snapshot) {
  const counts = { exercises:0, sets:0, plans:0, library:0, meals:0, recipes:0, students:0, sessions:0,
    goals:false, rest:false, settings:false };
  for (const [name, raw] of snapshot) {
    const { title } = describe(name);
    let valid = false;
    try {
      const value = JSON.parse(raw, (k, v) => {
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') throw new Error();
        return v;
      });
      valid = !!value && inspect(name, value, counts);
    } catch (err) { /* 不输出含有记录内容的解析错误 */ }
    if (!valid) throw new Error(title + '格式异常，无法安全恢复，请核对原文件');
  }
  return counts;
}

module.exports = { current, describe, totals };
