// 与设备宽度无关的 750 单位画布。全部图形和文字在本机绘制，无网络图片或字体依赖。
const themes = [
  { id: 'night', name: '夜跑', top: '#111b32', end: '#263e62', ink: '#182744', pop: '#cdf965', accent: '#2f5ca7', paper: '#eaf0f6', tint: '#eaf1fc' },
  { id: 'blue', name: '晴蓝', top: '#133baf', end: '#3274f2', ink: '#152e58', pop: '#99f4e7', accent: '#225bc6', paper: '#e8f1ff', tint: '#eaf2ff' },
  { id: 'pine', name: '松绿', top: '#063b36', end: '#157060', ink: '#123f39', pop: '#ffdd86', accent: '#116d5f', paper: '#eaf2ed', tint: '#e4f3ed' },
];
const colors = ['#3976e9', '#0da982', '#f69c3b'];
const width = 750;
const mute = '#596c86';
const hairline = '#e3eaf1';

function rect(ctx, x, y, w, h, r, fill) {
  if (w <= 0 || h <= 0) return;
  r = Math.min(r, w / 2, h / 2);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.fill();
}
function circle(ctx, x, y, radius, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}
function line(ctx, points, thickness, color) {
  ctx.beginPath();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.stroke();
}
function font(ctx, size, bold) {
  ctx.font = (bold ? 'bold ' : '') + size + 'px sans-serif';
}
function measure(ctx, str, size, bold = false) {
  font(ctx, size, bold);
  return ctx.measureText(String(str)).width;
}
// 按字符测量中英文混排，避免把代理对拆成两行。
function take(ctx, str, limit, suffix = '…') {
  if (ctx.measureText(str).width <= limit) return [str, ''];
  let fit = '';
  for (const ch of str) {
    if (ctx.measureText(fit + ch + suffix).width > limit) break;
    fit += ch;
  }
  return [fit + suffix, str.slice(fit.length)];
}
function text(ctx, str, x, y, size, fill, bold, limit, align = 'left', minimum) {
  let value = String(str);
  let actual = measure(ctx, value, size, bold);
  if (limit && actual > limit) {
    size = Math.max(minimum || 22, Math.floor(size * limit / actual));
    font(ctx, size, bold);
    value = take(ctx, value, limit)[0];
    actual = ctx.measureText(value).width;
  }
  ctx.fillStyle = fill;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
  return actual;
}
function dumbbell(ctx, x, y, scale, angle, fill, edge) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  rect(ctx, -87, -7, 174, 14, 5, fill);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    rect(ctx, 39, -48, 21, 96, 8, edge);
    rect(ctx, 62, -32, 14, 64, 6, edge);
    rect(ctx, 36, -52, 20, 96, 8, fill);
    rect(ctx, 60, -36, 13, 64, 6, fill);
    ctx.restore();
  }
  ctx.restore();
}
function bowl(ctx, x, y, size, fill) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  ctx.strokeStyle = fill;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, -2, 38, 0, Math.PI);
  ctx.closePath();
  ctx.stroke();
  line(ctx, [[-15, 40],[15, 40]], 6, fill);
  for (const dx of [-19, 0, 19]) {
    ctx.beginPath();
    ctx.moveTo(dx, -16);
    ctx.bezierCurveTo(dx + 10, -27, dx - 10, -30, dx, -42);
    ctx.stroke();
  }
  ctx.restore();
}

function motif(ctx, theme, exercise) {
  ctx.save();
  // 两条跑道弧线与一个实心配重盘，避免依赖 emoji 和特殊字形。
  ctx.translate(624, 152);
  ctx.rotate(-.5);
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,.10)';
    ctx.lineWidth = 2;
    ctx.arc(0, 0, 86 + 13 * i, -.92, 4.72);
    ctx.stroke();
  }
  circle(ctx, 0, 0, 77, 'rgba(255,255,255,.08)');
  circle(ctx, 0, 0, 66, theme.pop);
  line(ctx, [[-112,-33],[-82,-33]], 5, theme.pop);
  line(ctx, [[-121,-15],[-91,-15]], 5, '#fff');
  circle(ctx, 91, 53, 6, theme.pop);
  ctx.restore();
  if (exercise) dumbbell(ctx, 624, 152, .68, -.5, theme.top, '#fff');
  else bowl(ctx, 624, 152, .92, theme.top);
}
function metric(ctx, x, label, value, unit, theme) {
  text(ctx, label, x, 112, 25, '#e3edff', false, 203);
  const reserve = measure(ctx, unit, 26, true) + 10;
  const used = text(ctx, value, x - 2, 178, 72, theme.pop, true, 220 - reserve);
  text(ctx, unit, x + used + 8, 190, 26, '#fff', true);
}
function header(ctx, data, theme) {
  const gradient = ctx.createLinearGradient(0, 0, width, 265);
  gradient.addColorStop(0, theme.top);
  gradient.addColorStop(1, theme.end);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, 270);
  motif(ctx, theme, !!data.training);
  for (let i = 0; i < 3; i++) {
    line(ctx, [[47 + i * 14, 58],[58 + i * 14, 35]], 8, theme.pop);
  }
  text(ctx, data.title, 103, 48, 31, '#ffffff', true);
  text(ctx, data.date + '   ' + data.weekday, 704, 48, 27, '#ffffff', true, 340, 'right');
  const { training, meals } = data;
  if (training) metric(ctx, 46, '完成训练', training.done, '组', theme);
  else metric(ctx, 46, '饮食记录', meals.count, '餐', theme);
  if (meals && meals.kcal !== '') metric(ctx, 267, '估算摄入', meals.kcal, '千卡', theme);
  else if (training && meals) metric(ctx, 267, '饮食记录', meals.count, '餐', theme);
  else if (training) metric(ctx, 267, '训练动作', training.count, '项', theme);
  else metric(ctx, 267, '食物记录', meals.rows.reduce((n, x) => n + x.count, 0), '项', theme);
}
function section(ctx, y, label, icon, summary, theme) {
  rect(ctx, 50, y + 28, 52, 52, 17, theme.tint);
  if (icon === 'lift') dumbbell(ctx, 76, y + 54, .219, -.48, theme.accent, theme.accent);
  else bowl(ctx, 76, y + 54, .388, theme.accent);
  text(ctx, label, 117, y + 55, 33, theme.ink, true);
  text(ctx, summary, 697, y + 55, 25, theme.accent, true, 367, 'right');
}

function trainingLayout(ctx, data) {
  const badges = [];
  let x = 50, y = 103;
  for (const label of data.parts) {
    const w = Math.min(648, Math.ceil(measure(ctx, label, 24, true)) + 34);
    if (x + w > 700) { y += 56; x = 50; }
    badges.push({ label, x, y, w });
    x += w + 12;
  }
  const notes = [];
  if (data.more) notes.push('另有 ' + data.more + ' 项计入总数');
  if (data.range) notes.push('范围为各组最小至最大值');
  if (data.partial) notes.push('* 仅计已填值');
  const table = y + 62;
  return { badges, table, note: notes.join('  ·  '), height: table + 52 + data.rows.length * 63 + (notes.length ? 48 : 0) + 23 };
}

function trainingCard(ctx, y, data, theme, layout) {
  rect(ctx, 24, y, 702, layout.height, 30, '#ffffff');
  section(ctx, y, '训练明细', 'lift', data.volume ? '记录容量 ' + data.volume + ' kg' :
    data.count + ' 个动作', theme);
  for (const badge of layout.badges) {
    rect(ctx, badge.x, y + badge.y, badge.w, 44, 13, theme.tint);
    text(ctx, badge.label, badge.x + 17, y + badge.y + 22, 24, theme.accent, true, badge.w - 34);
  }
  let rowY = y + layout.table;
  const countX = data.weights ? 338 : 432;
  const nameWidth = countX - 101;
  rect(ctx, 45, rowY, 660, 52, 12, '#f3f6fa');
  text(ctx, '动作', 60, rowY + 26, 23, mute);
  text(ctx, '组数', countX, rowY + 26, 23, mute, false, 80, 'center');
  if (data.weights) text(ctx, '重量 kg', 493, rowY + 26, 23, mute, false, 135, 'right');
  text(ctx, '次数 / 时长', 690, rowY + 26, 23, mute, false, 177, 'right');
  rowY += 52;
  for (const [i, item] of data.rows.entries()) {
    if (i) rect(ctx, 56, rowY, 638, 1.5, 0, hairline);
    text(ctx, item.name, 60, rowY + 32, 27, theme.ink, true, nameWidth);
    text(ctx, item.count, countX, rowY + 32, 28, theme.ink, true, 68, 'center');
    if (data.weights) result(ctx, item.weight, 493, rowY, 118, theme.ink);
    result(ctx, item.reps, 690, rowY, data.weights ? 180 : 210, theme.ink);
    rowY += 63;
  }
  if (layout.note) {
    text(ctx, layout.note, 60, rowY + 17, 22, mute, false, 630);
    rowY += 48;
  }
  rect(ctx, 56, rowY + 5, 638, 7, 4, theme.tint);
  rect(ctx, 56, rowY + 5, 638 * data.done / data.total, 7, 4, theme.accent);
}

// 两个长小数挤不进同一列时在范围符号处换行，保留单位和末位数字。
function result(ctx, value, x, y, limit, color) {
  if (value.includes('–') && measure(ctx, value, 20) > limit) {
    const [low, high] = value.split('–');
    text(ctx, low + '–', x, y + 18, 22, color, false, limit, 'right', 18);
    text(ctx, high, x, y + 45, 22, color, false, limit, 'right', 18);
  } else text(ctx, value, x, y + 32, 27, color, false, limit, 'right', 18);
}

function foodLines(ctx, content, count) {
  const width = 393;
  const [first, rest] = take(ctx, content, width, '');
  if (!rest) return [first];
  const suffix = '… 共' + count + '项';
  // 优先从食物之间换行，保留完整的名称与克数。两行仍放不下时才作省略。
  const last = first.lastIndexOf('、');
  if (last > 0) {
    const next = content.slice(last + 1);
    if (ctx.measureText(next).width <= width) return [first.slice(0,last),next];
  }
  const grams = first.match(/ [\d.]*$/);
  const move = grams && /^[\d.]*g/.test(rest) ? grams[0].length : 0;
  const cut = first.length - move;
  const next = content.slice(cut).replace(/^[、\s]+/, '');
  const second = take(ctx, next, width, suffix)[0];
  return [first.slice(0,cut).replace(/[、\s]+$/, ''),second.replace(/、… 共/, '… 共')];
}

function mealLayout(ctx, meals) {
  let height = 225;
  const rows = [];
  for (const row of meals.rows) {
    const short = row.count + ' 项食物';
    const content = row.foods || short;
    font(ctx, 26, false);
    const lines = foodLines(ctx, content, row.count);
    const size = lines.length === 1 ? 72 : 105;
    rows.push({ ...row, lines, offset: height, size });
    height += size;
  }
  return { rows, height: height + 14 + (meals.partial ? 46 : 0) };
}

function mealCard(ctx, y, data, theme, layout) {
  rect(ctx, 24, y, 702, layout.height, 30, '#fff');
  const summary = [data.count + ' 餐', data.kcal ? '约 ' + data.kcal + ' 千卡' : '部分未填'].join('  ·  ');
  section(ctx, y, '饮食记录', 'meal', summary, theme);
  for (const [i, m] of data.macros.entries()) {
    const x = 50 + 222 * i;
    rect(ctx, x, y + 101, 206, 110, 20, ['#edf4ff','#e8f8f2','#fff4e5'][i]);
    circle(ctx, x + 24, y + 131, 7, colors[i]);
    text(ctx, m.label, x + 41, y + 132, 23, mute, true);
    const unit = m.value === '—' ? '' : 'g' + (m.partial ? '*' : '');
    const used = text(ctx, m.value, x + 17, y + 176, 36, theme.ink, true, 141, 'left', 18);
    if (unit) text(ctx, unit, x + 23 + used, y + 179, 23, theme.ink);
  }
  for (const [i, row] of layout.rows.entries()) {
    const mid = y + row.offset + row.size / 2;
    if (i) rect(ctx, 56, y + row.offset, 638, 1.5, 0, hairline);
    text(ctx, row.slot, 55, mid, 26, theme.ink, true, 72);
    for (const [j, str] of row.lines.entries()) {
      text(ctx, str, 139, mid + (row.lines.length === 1 ? 0 : j ? 18 : -18), 26, '#394d66', false, 393);
    }
    text(ctx, row.kcal !== '' ? row.kcal + ' 千卡' : '—', 693, mid, 25, theme.accent, true, 145, 'right', 19);
  }
  if (data.partial) {
    const some = data.macros.some((m) => m.partial && m.value !== '—');
    const note = some ? '部分营养未填，* 仅计已填值，全天热量暂不估算' : '营养未填齐，全天热量暂不估算';
    text(ctx, note, 56, y + layout.height - 36, 22, mute, false, 637);
  }
}

function draw(canvas, data, themeId, scale = 1.5) {
  const theme = themes.find((x) => x.id === themeId) || themes[0];
  const ctx = canvas.getContext('2d');
  const training = data.training && trainingLayout(ctx, data.training);
  const meals = data.meals && mealLayout(ctx, data.meals);
  const top = 244;
  const height = top + (training ? training.height : 0) + (meals ? meals.height : 0) + (meals && training ? 19 : 0) + 72;
  // 兼容小内存设备。长图根据总高度降低倍率，不裁掉尾部。
  const factor = Math.min(scale, 3800 / height);
  canvas.width = Math.round(width * factor);
  canvas.height = Math.round(height * factor);
  ctx.scale(canvas.width / width, canvas.height / height);
  ctx.fillStyle = theme.paper;
  ctx.fillRect(0, 0, width, height);
  header(ctx, data, theme);
  if (training) trainingCard(ctx, top, data.training, theme, training);
  if (meals) mealCard(ctx, top + (training ? training.height + 19 : 0), data.meals, theme, meals);
  const foot = data.training ? '训练进度  ' + data.training.done + ' / ' + data.training.total + ' 组' : '按已记录的餐食汇总';
  text(ctx, foot, 45, height - 36, 23, mute, false, 415);
  text(ctx, '日常记录', 704, height - 36, 23, theme.accent, true, 196, 'right');
  return { width: canvas.width, height: canvas.height };
}

module.exports = { draw, themes };
