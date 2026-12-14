// 预览期间只处理副本。确认时复核涉及的存储键，失败时按写入的逆序恢复原值。
const D = require('./diary');
const CSV = require('./csv-import');
const { KEYS } = require('./store');
const { uid } = require('./local');

function load(key) {
  const raw = wx.getStorageSync(key);
  if (raw === '' || raw == null) return null;
  const list = key === KEYS.SESSIONS || key === KEYS.STUDENTS;
  if (typeof raw !== 'object' || list !== Array.isArray(raw)) throw new Error('本机记录格式异常，请先检查原始数据');
  return raw;
}

function numeric(x) { return x == null || x === '' ? '' : String(Number(x)); }

function signature(kind, row) {
  if (kind === 'training') return JSON.stringify([row.part, row.name, row.unit,
    row.sets.map((s) => [numeric(s.weight), numeric(s.reps), !!s.done])]);
  if (kind === 'meals') return JSON.stringify([row.slot, row.food, numeric(row.grams),
    numeric(row.carb), numeric(row.protein), numeric(row.fat)]);
  return JSON.stringify([row.date, row.studentName, row.subject || '', row.timeSlot || '', row.startTime || '',
    numeric(row.hours), numeric(row.feePerHour), numeric(row.amount), row.note || '']);
}

// 老 CSV 没有编号，按内容与出现次数匹配，不能把同一天吃两份相同食物合成一份。
function indexRows(kind, rows) {
  const ids = new Map(), counts = new Map();
  for (const row of rows) {
    const key = signature(kind, row);
    counts.set(key, (counts.get(key) || 0) + 1);
    if (row.id) ids.set(row.id, { key, studentId:row.studentId });
  }
  return (row) => {
    const key = signature(kind, row);
    if (row.id) {
      const hit = ids.get(row.id);
      if (!hit) return 'added';
      const relink = kind === 'tutoring' && row.studentId && row.studentId !== hit.studentId;
      return hit.key === key && !relink ? 'skipped' : 'conflicts';
    }
    const n = counts.get(key);
    if (!n) return 'added';
    counts.set(key, n - 1);
    return 'skipped';
  };
}

function studentIndex(list) {
  const byId = new Map(), byName = new Map(), created = new Map();
  const add = (student) => {
    byId.set(student.id, student);
    const key = JSON.stringify([student.name, student.subject || '']);
    byName.set(key, byName.has(key) ? null : student);
  };
  list.forEach(add);
  return (row, line) => {
    const key = JSON.stringify([row.studentName, row.subject]);
    let student = row.studentId ? byId.get(row.studentId) : byName.get(key);
    if (student === null) throw new Error('第 ' + line + ' 行，旧文件有同名同科学生，无法确定归属');
    if (!student) {
      student = {
        id:row.studentId || uid(), name:row.studentName, subject:row.subject, address:'', grade:'',
        classTime:'', note:'', createdAt:Date.now(),
      };
      add(student);
      created.set(student.id, '');
      list.push(student);
    }
    // 只用最新课时填充本次新建学生的默认值，不触碰已有个人资料。
    if (created.has(student.id) && created.get(student.id) <= row.date) {
      created.set(student.id, row.date);
      Object.assign(student, { name:row.studentName, subject:row.subject, durationHours:row.hours, feePerHour:row.feePerHour });
    }
    return student.id;
  };
}

function merge({ kind, records }, get) {
  const summary = { kind, name:CSV.names[kind], unit:kind === 'training' ? '个动作' : kind === 'meals' ? '条餐食' : '条课时',
    first:records[0].date, last:records[0].date, added:0, skipped:0, conflicts:0, students:0, sets:0, legacy:false };
  const tutoring = kind === 'tutoring';
  const students = tutoring && get(KEYS.STUDENTS, []);
  const findStudent = tutoring && studentIndex(students);
  const before = tutoring && students.length;
  const lookups = new Map();
  for (const { date, row, line } of records) {
    if (date < summary.first) summary.first = date;
    if (date > summary.last) summary.last = date;
    if (!row.id) summary.legacy = true;
    const key = tutoring ? KEYS.SESSIONS : date;
    if (!lookups.has(key)) {
      let target;
      if (tutoring) target = get(key, []);
      else {
        const month = get(D.monthKey(kind, date), {});
        if (month[date] === undefined) month[date] = [];
        target = month[date];
        if (!Array.isArray(target)) throw new Error(date + ' 的本机数据格式异常');
      }
      lookups.set(key, { target, compare:indexRows(kind, target) });
    }
    const { target, compare } = lookups.get(key);
    const result = compare(row);
    summary[result]++;
    if (result !== 'added') continue;
    if (kind === 'training') summary.sets += row.sets.length;
    const saved = { ...row, id:row.id || uid() };
    if (tutoring) {
      saved.studentId = findStudent(row, line);
      saved.createdAt = Date.now();
    }
    target.push(saved);
  }
  if (tutoring) summary.students = students.length - before;
  return summary;
}

function preview(texts) {
  if (!Array.isArray(texts) || !texts.length || texts.length > 3) throw new Error('每次请选择 1 到 3 份 CSV');
  const snapshots = new Map(), summaries = [], kinds = new Set();
  function get(key, fallback) {
    if (!snapshots.has(key)) {
      const before = JSON.stringify(load(key));
      snapshots.set(key, { key, before, after:JSON.parse(before) || fallback });
    }
    return snapshots.get(key).after;
  }
  let added = 0, conflicts = 0, skipped = 0;
  texts.forEach((text, index) => {
    try {
      const decoded = CSV.decode(text);
      if (kinds.has(decoded.kind)) throw new Error(CSV.names[decoded.kind] + '文件重复，每类一次只能选一份');
      kinds.add(decoded.kind);
      const summary = merge(decoded, get);
      added += summary.added;
      skipped += summary.skipped;
      conflicts += summary.conflicts;
      summaries.push(summary);
    } catch (error) {
      throw new Error((texts.length > 1 ? '文件 ' + (index + 1) + ' · ' : '') + error.message);
    }
  });
  return { snapshots, summaries, added, conflicts, skipped };
}

function apply(plan) {
  if (!plan || !plan.added) throw new Error('没有需要新增的记录');
  const changes = [], written = [];
  for (const entry of plan.snapshots.values()) {
    if (JSON.stringify(load(entry.key)) !== entry.before) throw new Error('本机数据已变化，请重新预览');
    if (entry.before !== JSON.stringify(entry.after) && Object.keys(entry.after).length) changes.push(entry);
  }
  try {
    for (const entry of changes) {
      wx.setStorageSync(entry.key, entry.after);
      written.push(entry);
      if (JSON.stringify(load(entry.key)) !== JSON.stringify(entry.after)) throw new Error('写入核对失败');
    }
  } catch (error) {
    let failed = false;
    for (const { key, before } of written.reverse()) {
      try {
        if (before === 'null') wx.removeStorageSync(key);
        else wx.setStorageSync(key, JSON.parse(before));
        if (JSON.stringify(load(key)) !== before) failed = true;
      } catch (err) { failed = true; }
    }
    if (failed) throw new Error('部分写入未能恢复，请先核对本机记录，保留原文件');
    throw new Error('导入失败，原数据已保留。请检查本机存储空间');
  } finally {
    D.clearHistoryCache();
  }
}

module.exports = { preview, apply };
