// utils/store.js 数据访问层：本地优先（wx.setStorageSync），接口为 Promise 风格，
// 便于将来无缝切换微信云开发云数据库（wx.cloud.database）。
//
// 云开发切换点：只需将下方各方法替换为云数据库 CRUD 调用，
// 业务代码（页面）无需任何改动。

const KEYS = {
  STUDENTS: 'jiajiao:students',
  SESSIONS: 'jiajiao:sessions',
  SETTINGS: 'jiajiao:settings',
};

const { uid, read, write } = require('./local');
const { lessonAmount } = require('./format');

// 第二次写入失败时尽量恢复前面的改动，避免留下半套数据。
function replaceAll(changes) {
  const original = changes.map(([key]) => read(key, key === KEYS.SETTINGS ? {} : []));
  let written = 0;
  try {
    changes.forEach(([key, value]) => { write(key, value); written++; });
  } catch (error) {
    for (let i = written - 1; i >= 0; i--) write(changes[i][0], original[i]);
    throw error;
  }
}

/* ---------- 底层 ---------- */
async function getStudents() { return read(KEYS.STUDENTS, []); }
async function setStudents(list) { write(KEYS.STUDENTS, list); return true; }
async function getSessions() { return read(KEYS.SESSIONS, []); }
async function setSessions(list) { write(KEYS.SESSIONS, list); return true; }
async function getSettings() { return read(KEYS.SETTINGS, {}); }
async function setSettings(obj) { write(KEYS.SETTINGS, obj); return true; }

/* ---------- 学生 CRUD ---------- */
async function addStudent(data) {
  const list = await getStudents();
  const stu = Object.assign(
    { id: uid(), name: '', address: '', grade: '', subject: '', classTime: '', durationHours: 2, feePerHour: 100, note: '', createdAt: Date.now() },
    data
  );
  list.unshift(stu);
  await setStudents(list);
  return stu;
}

async function updateStudent(id, patch) {
  const list = await getStudents();
  const i = list.findIndex((s) => s.id === id);
  if (i < 0) return null;
  list[i] = Object.assign({}, list[i], patch);
  await setStudents(list);
  return list[i];
}

async function removeStudent(id) {
  const list = await getStudents();
  const next = list.filter((s) => s.id !== id);
  // 级联删除该学生的课时记录
  const sessions = await getSessions();
  replaceAll([[KEYS.STUDENTS, next], [KEYS.SESSIONS, sessions.filter((r) => r.studentId !== id)]]);
  return true;
}

/* ---------- 课时记录 CRUD ---------- */
async function addSession(data) {
  const list = await getSessions();
  const hours = Number(data.hours || 0);
  const fee = Number(data.feePerHour || 0);
  const rec = Object.assign(
    { id: uid(), studentId: '', studentName: '', subject: '', date: '', timeSlot: '', startTime: '', hours: 0, feePerHour: 0, amount: 0, note: '', createdAt: Date.now() },
    data,
    { hours, feePerHour: fee, amount: lessonAmount(hours, fee) }
  );
  list.push(rec);
  await setSessions(list);
  return rec;
}

async function updateSession(id, patch) {
  const list = await getSessions();
  const i = list.findIndex((r) => r.id === id);
  if (i < 0) return null;
  const merged = Object.assign({}, list[i], patch);
  const hours = Number(merged.hours || 0);
  const fee = Number(merged.feePerHour || 0);
  merged.hours = hours;
  merged.feePerHour = fee;
  merged.amount = lessonAmount(hours, fee);
  list[i] = merged;
  await setSessions(list);
  return merged;
}

async function removeSession(id) {
  const list = await getSessions();
  await setSessions(list.filter((r) => r.id !== id));
  return true;
}

/* ---------- 便捷查询 ---------- */
function getStudentById(id) {
  return getStudents().then((list) => list.find((s) => s.id === id) || null);
}

/** 获取某天的记录（按时间从早到晚） */
function getSessionsByDate(date) {
  return getSessions().then((list) =>
    list.filter((r) => r.date === date).sort((a, b) =>
      (a.startTime || '99:99').localeCompare(b.startTime || '99:99') || a.createdAt - b.createdAt
    )
  );
}

async function clearAll() {
  replaceAll([[KEYS.STUDENTS, []], [KEYS.SESSIONS, []], [KEYS.SETTINGS, {}]]);
  return true;
}

/** 批量导入（演示数据 / 数据恢复用），返回条数 */
async function importData(students, sessions) {
  replaceAll([[KEYS.STUDENTS, students || []], [KEYS.SESSIONS, sessions || []]]);
  return { students: (students || []).length, sessions: (sessions || []).length };
}

module.exports = {
  KEYS,
  getStudents, setStudents, getSessions, setSessions, getSettings, setSettings,
  addStudent, updateStudent, removeStudent, getStudentById,
  addSession, updateSession, removeSession, getSessionsByDate,
  clearAll, importData,
};
