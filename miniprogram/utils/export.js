const F = require('./format');
const D = require('./diary');

// 前缀避免表格软件自动把纯数字 ID 改成科学计数法。旧版导出没有 ID。
const headers = {
  training: ['日期', '部位', '动作', '组序', '重量(kg)', '次数或时长', '单位', '已完成', '动作ID'],
  meals: ['日期', '餐次', '食物', '碳水(g)', '蛋白质(g)', '脂肪(g)', '食物重量(g)', '记录ID'],
  tutoring: ['日期', '学生', '科目', '时段', '开始时间', '结束时间', '课时(小时)', '课时费(元/时)', '金额(元)', '备注', '课时ID', '学生ID'],
};
const ref = (id) => id ? 'id_' + id : '';

function cell(v) {
  let s = String(v == null ? '' : v);
  if (s.startsWith("'") || /^\s*[=+@-]/.test(s)) s = "'" + s;
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

function csv(rows) {
  return '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
}

function tutoring(sessions) {
  const rows = [headers.tutoring];
  sessions.slice().sort((a, b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || '')))
    .forEach((r) => rows.push([
      r.date, r.studentName, r.subject, r.timeSlot, r.startTime, F.addHoursToTime(r.startTime, r.hours),
      r.hours, r.feePerHour, r.amount, r.note, ref(r.id), ref(r.studentId),
    ]));
  return rows;
}

function diary(kind) {
  const training = kind === 'training';
  const rows = [headers[kind]];
  D.visit(kind, (list, date) => list.forEach((r) => {
    if (training) r.sets.forEach((s, j) => rows.push([
      date, r.part, r.name, j + 1, s.weight, s.reps, r.unit, s.done ? '是' : '否', ref(r.id),
    ]));
    else rows.push([date, r.slot, r.food, r.carb, r.protein, r.fat, r.grams, ref(r.id)]);
  }));
  return rows;
}

module.exports = { headers, csv, tutoring, diary };
