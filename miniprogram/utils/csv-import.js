// CSV 仅读取为文本。按表头匹配，兼容旧版中蛋白质与脂肪顺序不同、没有重量或记录 ID 的文件。
const { headers } = require('./export');
const F = require('./format');
const D = require('./diary');
const T = require('./training');
const M = require('./meals');
const { uid } = require('./local');

const maxBytes = 6 * 1024 * 1024;
const names = { training:'训练', meals:'饮食', tutoring:'家教' };

function invalid(line, message) {
  throw new Error('第 ' + line + ' 行，' + message);
}

// 支持字段内的逗号、成对双引号、换行，以及 Windows / Unix 换行符。
function scan(text, visit, limit = maxBytes) {
  if (typeof text !== 'string' || !text.length) throw new Error('没有可读取的内容');
  if (text.length > limit) throw new Error('文件过大，请分批导入');
  if (/[\0\uFFFD]/.test(text)) throw new Error('请使用 UTF-8 编码的原始 CSV');
  let row = [], field = '', quoted = false, ended = false, line = 1, first = 1, count = 0;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i <= text.length; i++) {
    const c = text[i];
    if (field.length > 8192 || row.length > 16) invalid(first, '列数或文字长度超出范围');
    if (quoted) {
      if (c === undefined) invalid(first, '引号未闭合');
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; ended = true; }
      } else {
        if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) line++;
        field += c;
      }
    } else if (c === ',' || c === '\n' || c === '\r' || c === undefined) {
      row.push(field);
      field = '';
      ended = false;
      if (c === ',') continue;
      if (row.length > 1 || row[0].trim()) {
        if (++count > 40001) invalid(first, '每份最多 4 万行，请分批导入');
        visit(row, first);
      }
      if (c === '\r' && text[i + 1] === '\n') i++;
      row = [];
      first = ++line;
    } else if (ended) invalid(first, '右引号后应为逗号或换行');
    else if (c === '"') {
      if (field) invalid(first, '请检查双引号');
      quoted = true;
    } else field += c;
  }
}

function schema(columns, line) {
  const labels = columns.map((x) => x.trim());
  const kind = Object.keys(headers).find((key) => {
    const expected = headers[key];
    const required = expected.filter((x) => !x.endsWith('ID') && x !== '食物重量(g)');
    return required.every((x) => labels.includes(x)) && labels.every((x) => expected.includes(x));
  });
  if (!kind || new Set(labels).size !== labels.length) invalid(line, '表头不符，请使用本程序导出的 CSV');
  if (kind === 'tutoring' && labels.includes('学生ID') !== labels.includes('课时ID')) invalid(line, '缺少学生或课时编号列');
  const indexes = headers[kind].map((label) => labels.indexOf(label));
  const modern = labels.some((label) => label.endsWith('ID'));
  return { kind, indexes, modern };
}

function unescapeCell(s, modern) {
  return /^'\s*[=+@-]/.test(s) || (modern && s.startsWith("''")) ? s.slice(1) : s;
}

function readId(raw, line) {
  if (!raw) return '';
  if (!/^id_[A-Za-z0-9_-]{1,64}$/.test(raw)) invalid(line, '记录编号格式不正确');
  return raw.slice(3);
}

function exercise(record, fields, line) {
  const [date, part, name, order, weight, reps, unit, done, rawId] = fields;
  const id = readId(rawId, line);
  if (!name.trim() || name.length > 80 || !T.parts.includes(part) || !T.units.includes(unit)) {
    invalid(line, '请检查动作名、部位和单位');
  }
  if (!T.validNumber(weight, 'weight', unit) || !T.validNumber(reps, 'reps', unit) || !['是','否'].includes(done)) {
    invalid(line, '请检查重量、次数或时长及完成状态');
  }
  if (order === '1') record = { date, line, row:{ id, name, part, unit, sets:[] } };
  if (!record || record.date !== date || record.row.id !== id || record.row.part !== part ||
      record.row.name !== name || record.row.unit !== unit || String(record.row.sets.length + 1) !== order) {
    invalid(line, '同一动作须从第 1 组开始，组序连续');
  }
  record.row.sets.push({ id:uid(), weight, reps, done:done === '是' });
  return record;
}

function meal(fields, line) {
  const [date, slot, food, carb, protein, fat, grams, id] = fields;
  const item = M.normalize({ slot, food, grams, carb, protein, fat });
  if (!item || food.length > 300) invalid(line, '请检查餐次、食物和克数');
  return { date, line, row:{ ...item, id:readId(id, line) } };
}

function lesson(fields, line) {
  const [date, studentName, subject, timeSlot, startTime, endTime, hours, fee, amount, note, id, student] = fields;
  if (!studentName.trim() || studentName.length > 80 || subject.length > 80 || timeSlot.length > 40) {
    invalid(line, '请检查学生、科目和时段');
  }
  if (!F.validLesson(hours, fee) || !/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) !== F.lessonAmount(hours, fee)) {
    invalid(line, '请检查课时、费率和金额是否一致');
  }
  const end = F.addHoursToTime(startTime, hours);
  if ((startTime && !end) || endTime !== end) invalid(line, '请检查开始和结束时间');
  return { date, line, row:{
    id:readId(id, line), studentId:readId(student, line), studentName, subject, timeSlot, startTime,
    date, hours:Number(hours), feePerHour:Number(fee), amount:Number(amount), note,
  } };
}

function decode(text) {
  let layout;
  const records = [], ids = new Set();
  scan(text, (columns, line) => {
    if (!layout) { layout = schema(columns, line); return; }
    const { indexes, kind, modern } = layout;
    if (columns.length !== indexes.filter((i) => i !== -1).length) invalid(line, '列数与表头不一致');
    const fields = indexes.map((i) => i === -1 ? '' : unescapeCell(columns[i], modern));
    if (!D.dateOK(fields[0])) invalid(line, '日期应为有效的 YYYY-MM-DD');
    const last = records[records.length - 1];
    const item = kind === 'training' ? exercise(last, fields, line) :
      kind === 'meals' ? meal(fields, line) : lesson(fields, line);
    if (item === last) return;
    if (item.row.id) {
      if (ids.has(item.row.id)) invalid(line, '文件内有重复的记录编号');
      ids.add(item.row.id);
    }
    records.push(item);
  });
  if (!records.length) throw new Error('没有可导入的记录');
  return { kind:layout.kind, records };
}

module.exports = { decode, names, maxBytes, scan };
