// utils/format.js 格式化与常量（纯函数，可被 Node 单测复用）
const pad2 = (n) => (n < 10 ? '0' + n : '' + n);

/** Date -> 'YYYY-MM-DD' */
function toDateStr(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

/** 'YYYY-MM-DD' -> Date（本地时区） */
function parseDateStr(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function todayStr() {
  return toDateStr(new Date());
}

/** 金额千分位格式化，保留最多两位小数，去掉多余 0 */
function fmtMoney(n) {
  const num = typeof n === 'number' ? n : Number(n || 0);
  const fixed = Math.round(num * 100) / 100;
  const parts = String(fixed).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return parts.join('.');
}

/** 金额 + ¥ 符号 */
function money(n) {
  return '¥' + fmtMoney(n);
}

/** '2026-8' -> '2026年8月' */
function fmtMonth(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${y}年${m}月`;
}

/** Date -> '2026年8月' */
function fmtMonthOfDate(d) {
  return `${d.getFullYear()}年${d.getMonth() + 1}月`;
}

/** Date -> '8月5日' 或 '今天'/'明天'/'昨天' */
function fmtDay(d, today) {
  const t = today || todayStr();
  const s = toDateStr(d);
  if (s === t) return '今天';
  // d 是明天 ⟺ d-1 == 今天；d 是昨天 ⟺ d+1 == 今天
  if (toDateStr(addDays(d, -1)) === t) return '明天';
  if (toDateStr(addDays(d, 1)) === t) return '昨天';
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** Date -> '周五' */
function fmtWeekday(d) {
  return '周' + WEEKDAYS[d.getDay()];
}

/** 加 n 天 */
function addDays(date, n) {
  const d = new Date(date.getTime());
  d.setDate(d.getDate() + n);
  return d;
}

/** 近 N 天的日期数组（含今天），从旧到新 */
function lastNDays(n, end) {
  const e = end ? new Date(end.getTime()) : new Date();
  const arr = [];
  for (let i = n - 1; i >= 0; i--) arr.push(addDays(e, -i));
  return arr;
}

/** 月份第一天/最后一天 */
function monthRange(year, month) {
  const first = new Date(year, month - 1, 1);
  const last = new Date(year, month, 0);
  return { first, last };
}

/** 课时费格式化 */
function fmtFee(n) {
  return `${fmtMoney(n)}元/时`;
}

/** 从「周六 14:00」这类文本中提取 'HH:MM' 开始时间，找不到返回 '' */
function extractTime(text) {
  const m = /(\d{1,2})[:：](\d{2})/.exec(text || '');
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? pad2(Number(m[1])) + ':' + m[2] : '';
}

/** 开始时间 + 时长(小时) → 结束时间 'HH:MM'；输入非法返回 '' */
function addHoursToTime(startTime, hours) {
  if (!startTime || !/^\d{1,2}:\d{2}$/.test(startTime)) return '';
  const [h, m] = startTime.split(':').map(Number);
  if (h > 23 || m > 59 || !Number.isFinite(Number(hours)) || Number(hours) < 0) return '';
  const totalMin = h * 60 + m + Math.round(Number(hours || 0) * 60);
  const nh = ((Math.floor(totalMin / 60) % 24) + 24) % 24;
  const nm = totalMin % 60;
  return pad2(nh) + ':' + pad2(nm);
}

/** '14:00' + 2小时 → '14:00-16:00'；缺开始时间返回 '' */
function fmtTimeRange(startTime, hours) {
  const end = addHoursToTime(startTime, hours);
  return startTime && end ? `${startTime}-${end}` : '';
}

/** 时长格式化：2.5 -> '2.5小时' */
function fmtHours(n) {
  const num = Number(n || 0);
  return `${Math.round(num * 100) / 100}小时`;
}

const GRADES = [
  '小学一年级', '小学二年级', '小学三年级', '小学四年级', '小学五年级', '小学六年级',
  '初中一年级', '初中二年级', '初中三年级',
  '高中一年级', '高中二年级', '高中三年级',
  '其他',
];

const SUBJECTS = ['语文', '数学', '英语', '物理', '化学', '生物', '历史', '地理', '政治', '信息技术', '音乐', '美术', '其他'];

const TIMESLOTS = ['早上', '上午', '中午', '下午', '晚上'];

const MONTHS_CN = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月'];

// 输入最多两位小数，以百分之一小时和分相乘，在最终金额上四舍五入。
function lessonAmount(hours, fee) {
  const duration = Math.round(Number(hours) * 100);
  const cents = Math.round(Number(fee) * 100);
  return Math.round(duration * cents / 100) / 100;
}

function validLesson(hours, fee) {
  return [hours, fee].every((v) =>
    /^(?:\d{1,7}(?:\.\d{1,2})?|\.\d{1,2})$/.test(String(v)) && Number(v) > 0
  );
}

module.exports = {
  validLesson, lessonAmount,
  pad2, toDateStr, parseDateStr, todayStr, fmtMoney, money, fmtMonth,
  fmtMonthOfDate, fmtDay, WEEKDAYS, fmtWeekday, addDays, lastNDays, monthRange,
  fmtFee, fmtHours, GRADES, SUBJECTS, TIMESLOTS, MONTHS_CN,
  extractTime, addHoursToTime, fmtTimeRange,
};
