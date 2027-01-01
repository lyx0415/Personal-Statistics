// 与设备宽度无关的 750 单位画布。单一蓝白配色，全部图形与文字在本机绘制，无网络图片或字体依赖。
const width = 750;
const C = {
  navy: '#08245B', deep: '#0D3A8F', blue: '#1F5AD6', royal: '#2E6FE8', sky: '#5A96F6',
  ice: '#E6F0FF', tint: '#F3F8FF', paper: '#ECF3FD', white: '#FFFFFF',
  ink: '#11284D', body: '#33496B', mute: '#607497', line: '#D9E6F8', faint: '#B9CCE8',
};

function roundRect(ctx, x, y, w, h, r, fill, stroke, lineWidth) {
  if (w <= 0 || h <= 0) return;
  r = Math.min(r, w / 2, h / 2);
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
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lineWidth || 1.5; ctx.stroke(); }
}
function rect(ctx, x, y, w, h, r, fill) { roundRect(ctx, x, y, w, h, r, fill); }
function circle(ctx, x, y, radius, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}
function ring(ctx, x, y, radius, color, thickness) {
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = thickness;
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.stroke();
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
    size = Math.max(minimum || 18, Math.floor(size * limit / actual));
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
  line(ctx, [[-15, 40], [15, 40]], 6, fill);
  for (const dx of [-19, 0, 19]) {
    ctx.beginPath();
    ctx.moveTo(dx, -16);
    ctx.bezierCurveTo(dx + 10, -27, dx - 10, -30, dx, -42);
    ctx.stroke();
  }
  ctx.restore();
}

/* ---------------- 顶部主视觉 ---------------- */
const HEAD = 322;
function header(ctx, data) {
  const gradient = ctx.createLinearGradient(0, 0, width, HEAD);
  gradient.addColorStop(0, '#061C49');
  gradient.addColorStop(0.52, '#113A9F');
  gradient.addColorStop(1, '#2662DA');
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(width, 0);
  ctx.lineTo(width, HEAD - 42);
  ctx.quadraticCurveTo(width, HEAD, width - 42, HEAD);
  ctx.lineTo(42, HEAD);
  ctx.quadraticCurveTo(0, HEAD, 0, HEAD - 42);
  ctx.closePath();
  ctx.fill();

  // 同心圆与光点作为背景图形，全部落在蓝白色系内。
  const cx = 640, cy = 146;
  for (let i = 4; i >= 1; i--) ring(ctx, cx, cy, 44 + i * 26, 'rgba(255,255,255,' + (0.05 + (4 - i) * 0.02) + ')', 2);
  const glow = ctx.createRadialGradient(cx - 16, cy - 18, 4, cx, cy, 58);
  glow.addColorStop(0, 'rgba(255,255,255,0.42)');
  glow.addColorStop(1, 'rgba(255,255,255,0.10)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, 54, 0, Math.PI * 2);
  ctx.fill();
  if (data.training) dumbbell(ctx, cx, cy, 0.42, -0.42, '#FFFFFF', '#DCEBFF');
  else bowl(ctx, cx, cy + 2, 0.72, '#FFFFFF');

  // 左下角细斜线点缀
  for (let i = 0; i < 5; i++) line(ctx, [[30 + i * 12, 300], [58 + i * 12, 262]], 4, 'rgba(255,255,255,0.10)');

  rect(ctx, 44, 32, 148, 36, 18, 'rgba(255,255,255,0.15)');
  circle(ctx, 64, 50, 5, '#BFD9FF');
  text(ctx, '日常记录', 79, 51, 21, '#FFFFFF', true, 96);
  text(ctx, data.date + '  ' + data.weekday, 708, 51, 24, 'rgba(255,255,255,0.94)', true, 320, 'right');

  text(ctx, data.title, 44, 130, 56, '#FFFFFF', true, 430);
  const tagline = data.training && data.meals ? '训练与饮食 · 今日记录'
    : data.training ? '每一次完成都算数 · 今日训练' : '好好吃饭 · 今日饮食';
  text(ctx, tagline, 46, 178, 21, 'rgba(255,255,255,0.74)', false, 430);

  rect(ctx, 36, 210, 678, 88, 24, 'rgba(255,255,255,0.12)');
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.fillRect(375, 228, 1.5, 52);
  const stats = [];
  if (data.training) stats.push({ label: '完成训练', value: data.training.done + '/' + data.training.total, unit: '组' });
  if (data.meals) stats.push({ label: '估算摄入', value: data.meals.totals.kcal || '—', unit: data.meals.totals.kcal ? '千卡' : '' });
  if (data.training && !data.meals) {
    if (data.training.volume) stats.push({ label: '记录容量', value: data.training.volume, unit: 'kg' });
    else stats.push({ label: '训练动作', value: String(data.training.count), unit: '项' });
  }
  if (data.meals && !data.training) stats.push({ label: '记录餐次', value: String(data.meals.count), unit: '餐' });
  stats.slice(0, 2).forEach((item, i) => {
    const x = i === 0 ? 64 : 404;
    text(ctx, item.label, x, 236, 21, 'rgba(255,255,255,0.72)', false, 250);
    const used = text(ctx, item.value, x, 272, 42, '#FFFFFF', true, 190);
    if (item.unit) text(ctx, item.unit, x + used + 8, 277, 21, 'rgba(255,255,255,0.86)', true, 70);
  });
}

/* ---------------- 通用卡片 ---------------- */
function card(ctx, y, h) {
  rect(ctx, 24, y, 702, h, 30, '#FFFFFF');
  ctx.strokeStyle = 'rgba(190,210,238,0.55)';
  ctx.lineWidth = 1.5;
  roundRect(ctx, 24, y, 702, h, 30, null, 'rgba(190,210,238,0.65)', 1.5);
}
function cardHeader(ctx, y, no, title, meta) {
  rect(ctx, 50, y + 26, 46, 46, 15, C.ice);
  text(ctx, no, 73, y + 50, 20, C.blue, true, 40, 'center');
  text(ctx, title, 112, y + 49, 30, C.ink, true, 300);
  if (meta) text(ctx, meta, 698, y + 50, 21, C.blue, true, 300, 'right');
}

/* ---------------- 训练记录 ---------------- */
function trainingLayout(ctx, data) {
  const badges = [];
  let x = 52, y = 92;
  for (const label of data.parts) {
    font(ctx, 22, true);
    const w = Math.min(640, Math.ceil(ctx.measureText(label).width) + 30);
    if (x > 52 && x + w > 698) { y += 52; x = 52; }
    badges.push({ label, x, y, w });
    x += w + 10;
  }
  const lastY = badges.length ? badges[badges.length - 1].y : 92;
  const table = lastY + 42 + 18;
  const notes = [];
  if (data.more) notes.push('另有 ' + data.more + ' 项计入总数');
  if (data.range) notes.push('范围为各组最小至最大值');
  if (data.partial) notes.push('* 仅计已填值');
  const rowsEnd = table + 44 + data.rows.length * 56;
  const noteH = notes.length ? 36 : 0;
  const progress = rowsEnd + noteH + 10;
  return {
    badges, table, notes: notes.join('  ·  '), rowsEnd, progress,
    height: progress + 56,
  };
}

function trainingCard(ctx, y, data, layout) {
  card(ctx, y, layout.height);
  const meta = data.volume ? '容量 ' + data.volume + ' kg' : data.count + ' 个动作';
  cardHeader(ctx, y, '01', '训练记录', meta);
  for (const badge of layout.badges) {
    rect(ctx, badge.x, y + badge.y, badge.w, 42, 14, C.ice);
    text(ctx, badge.label, badge.x + 15, y + badge.y + 21, 22, C.blue, true, badge.w - 30);
  }
  const rowY = y + layout.table;
  rect(ctx, 44, rowY, 662, 44, 12, C.tint);
  const countX = data.weights ? 326 : 420;
  const nameWidth = countX - 104;
  text(ctx, '动作', 58, rowY + 22, 20, C.mute);
  text(ctx, '组数', countX, rowY + 22, 20, C.mute, false, 80, 'center');
  if (data.weights) text(ctx, '重量 kg', 486, rowY + 22, 20, C.mute, false, 130, 'right');
  text(ctx, '次数 / 时长', 692, rowY + 22, 20, C.mute, false, 190, 'right');
  let rowTop = rowY + 44;
  for (const [i, item] of data.rows.entries()) {
    if (i) rect(ctx, 56, rowTop, 638, 1.5, 0, C.line);
    const mid = rowTop + 28;
    text(ctx, item.name, 58, mid, 26, C.ink, true, nameWidth);
    text(ctx, item.count, countX, mid, 26, C.ink, true, 66, 'center');
    if (data.weights) result(ctx, item.weight, 486, mid, 116, C.body);
    result(ctx, item.reps, 692, mid, data.weights ? 188 : 248, C.body);
    rowTop += 56;
  }
  let footY = rowTop;
  if (layout.notes) {
    text(ctx, layout.notes, 58, footY + 21, 20, C.mute, false, 630);
    footY += 36;
  }
  const labelY = footY + 22;
  text(ctx, '训练进度', 58, labelY, 20, C.mute, false, 200);
  text(ctx, data.done + ' / ' + data.total + ' 组', 692, labelY, 20, C.blue, true, 220, 'right');
  const barW = 638;
  const barY = footY + 38;
  rect(ctx, 56, barY, barW, 8, 4, C.ice);
  if (data.total > 0 && data.done > 0) {
    const fillW = Math.max(8, barW * Math.min(1, data.done / data.total));
    const g = ctx.createLinearGradient(56, 0, 56 + barW, 0);
    g.addColorStop(0, '#1B50C4');
    g.addColorStop(1, '#4E8CF4');
    rect(ctx, 56, barY, fillW, 8, 4, g);
  }
}

function result(ctx, value, x, y, limit, color) {
  if (value.includes('–') && measure(ctx, value, 19) > limit) {
    const [low, high] = value.split('–');
    text(ctx, low + '–', x, y - 12, 20, color, false, limit, 'right', 17);
    text(ctx, high, x, y + 12, 20, color, false, limit, 'right', 17);
  } else text(ctx, value, x, y, 24, color, false, limit, 'right', 17);
}

/* ---------------- 饮食记录（按餐次汇总三大营养素） ---------------- */
const COL = { carb: 296, protein: 414, fat: 532, kcal: 692 };
function mealHeight(meals) {
  return (meals.partial ? 470 : 434);
}
function mealsCard(ctx, y, data, no) {
  const height = mealHeight(data);
  card(ctx, y, height);
  const meta = data.count + ' 餐 · ' + (data.totals.kcal ? '约 ' + data.totals.kcal + ' 千卡' : '热量待补全');
  cardHeader(ctx, y, no, '饮食记录', meta);
  const headY = y + 88;
  rect(ctx, 44, headY, 662, 44, 12, C.tint);
  text(ctx, '餐次', 58, headY + 22, 20, C.mute);
  text(ctx, '碳水 g', COL.carb, headY + 22, 20, C.mute, false, 100, 'center');
  text(ctx, '蛋白质 g', COL.protein, headY + 22, 20, C.mute, false, 116, 'center');
  text(ctx, '脂肪 g', COL.fat, headY + 22, 20, C.mute, false, 100, 'center');
  text(ctx, '千卡', COL.kcal, headY + 22, 20, C.mute, false, 92, 'right');

  const rowStart = headY + 44;
  data.slots.forEach((row, i) => {
    const top = rowStart + i * 52;
    if (i) rect(ctx, 56, top, 638, 1.5, 0, C.line);
    const mid = top + 26;
    const soft = row.empty;
    text(ctx, row.slot, 58, mid, 25, soft ? C.faint : C.ink, true, 90);
    const dash = '—';
    text(ctx, soft ? dash : row.carb, COL.carb, mid, 25, soft ? C.faint : C.ink, !soft, 100, 'center');
    text(ctx, soft ? dash : row.protein, COL.protein, mid, 25, soft ? C.faint : C.ink, !soft, 110, 'center');
    text(ctx, soft ? dash : row.fat, COL.fat, mid, 25, soft ? C.faint : C.ink, !soft, 100, 'center');
    text(ctx, soft ? dash : (row.kcal || dash), COL.kcal, mid, 24, soft ? C.faint : C.blue, true, 108, 'right');
  });

  const totalTop = rowStart + 4 * 52 + 12;
  const g = ctx.createLinearGradient(44, 0, 706, 0);
  g.addColorStop(0, '#1646B4');
  g.addColorStop(1, '#2E6FE8');
  rect(ctx, 44, totalTop, 662, 60, 18, g);
  const mid = totalTop + 30;
  text(ctx, '当日总计', 60, mid, 24, '#FFFFFF', true, 130);
  const t = data.totals;
  text(ctx, t.carb, COL.carb, mid, 25, '#FFFFFF', true, 100, 'center');
  text(ctx, t.protein, COL.protein, mid, 25, '#FFFFFF', true, 110, 'center');
  text(ctx, t.fat, COL.fat, mid, 25, '#FFFFFF', true, 100, 'center');
  text(ctx, t.kcal || '—', COL.kcal, mid, 25, '#FFFFFF', true, 108, 'right');
  if (data.partial) {
    const any = data.slots.some((s) => s.partial && !s.empty);
    text(ctx, any ? '部分餐次营养未填全，仅统计已填项。' : '营养未填齐，全天热量暂不估算。', 56, y + 438, 20, C.mute, false, 636);
  }
}

/* ---------------- 计划与实际摄入对比 ---------------- */
function planHeight(plan) {
  if (!plan) return 0;
  if (plan.hasGoals) return plan.partial ? 468 : 434;
  return plan.partial ? 360 : 330;
}
function planCard(ctx, y, plan, no) {
  card(ctx, y, planHeight(plan));
  cardHeader(ctx, y, no, '计划与实际摄入', plan.hasGoals ? '每日营养目标' : '未设每日目标');
  if (plan.hasGoals) {
    text(ctx, '热量', 54, y + 96, 21, C.mute, true, 120);
    const used = text(ctx, plan.actualKcal || '—', 52, y + 142, 50, C.ink, true, 200);
    text(ctx, '千卡', 52 + used + 10, y + 148, 21, C.mute, false, 60);
    text(ctx, '计划 ' + (plan.targetKcal || '—') + ' 千卡', 696, y + 142, 22, C.blue, true, 260, 'right');
    rect(ctx, 52, y + 164, 646, 14, 7, '#E1EDFD');
    if (plan.kcalPct > 0) {
      const g = ctx.createLinearGradient(52, 0, 698, 0);
      g.addColorStop(0, '#1849B7');
      g.addColorStop(1, '#4F8DF4');
      rect(ctx, 52, y + 164, 646 * plan.kcalPct / 100, 14, 7, g);
    }
    const start = 204;
    plan.rows.forEach((row, i) => {
      const top = y + start + i * 68;
      text(ctx, row.label, 54, top + 16, 23, C.ink, true, 130);
      const tail = '/ ' + (row.target || '未设') + ' g';
      font(ctx, 21, false);
      const tailW = ctx.measureText(tail).width;
      text(ctx, tail, 696, top + 17, 21, C.mute, false, 130, 'right');
      text(ctx, row.actual === '—' ? '—' : row.actual + ' g', 696 - tailW - 10, top + 15, 24, row.over ? C.navy : C.ink, true, 130, 'right');
      rect(ctx, 52, top + 30, 646, 12, 6, '#E1EDFD');
      if (row.pct > 0) {
        const g = ctx.createLinearGradient(52, 0, 698, 0);
        if (row.over) { g.addColorStop(0, '#0A2C6E'); g.addColorStop(1, '#1B4FC2'); }
        else { g.addColorStop(0, '#2A67DF'); g.addColorStop(1, '#6BA2F8'); }
        rect(ctx, 52, top + 30, 646 * row.pct / 100, 12, 6, g);
      }
    });
    if (plan.partial) text(ctx, '部分餐次营养未填全，仅统计已填项。', 54, y + 433, 20, C.mute, false, 636);
    return;
  }
  const used = text(ctx, plan.actualKcal || '—', 52, y + 122, 50, C.ink, true, 220);
  text(ctx, '千卡', 52 + used + 10, y + 128, 21, C.mute, false, 60);
  text(ctx, '实际摄入', 696, y + 122, 21, C.mute, true, 160, 'right');
  const tiles = [
    { label: '碳水', value: plan.rows[0].actual === '—' ? '—' : plan.rows[0].actual + ' g' },
    { label: '蛋白质', value: plan.rows[1].actual === '—' ? '—' : plan.rows[1].actual + ' g' },
    { label: '脂肪', value: plan.rows[2].actual === '—' ? '—' : plan.rows[2].actual + ' g' },
  ];
  tiles.forEach((t, i) => {
    const x = 48 + i * 218;
    rect(ctx, x, y + 158, 208, 92, 20, C.tint);
    text(ctx, t.label, x + 104, y + 188, 20, C.mute, true, 150, 'center');
    text(ctx, t.value, x + 104, y + 224, 30, C.ink, true, 176, 'center');
  });
  text(ctx, '在「我的 · 每日营养目标」设置后，可对比计划与实际摄入。', 52, y + 286, 21, C.mute, false, 640);
  if (plan.partial) text(ctx, '部分餐次营养未填全，仅统计已填项。', 52, y + 316, 20, C.mute, false, 640);
}

function footer(ctx, data, height) {
  rect(ctx, 44, height - 54, 662, 1.5, 0, C.line);
  text(ctx, '日常记录 · 训练与饮食', 44, height - 28, 19, C.mute, false, 360);
  text(ctx, '蓝白主题 · ' + data.date, 706, height - 28, 19, C.blue, true, 300, 'right');
}

function draw(canvas, data, scale = 1.5) {
  const ctx = canvas.getContext('2d');
  const training = data.training ? trainingLayout(ctx, data.training) : null;
  const mealsHeight = data.meals ? mealHeight(data.meals) : 0;
  const planH = data.plan ? planHeight(data.plan) : 0;
  const top = 346;
  const count = (training ? 1 : 0) + (data.meals ? 1 : 0) + (data.plan ? 1 : 0);
  const stack = (training ? training.height : 0) + mealsHeight + planH + 18 * Math.max(0, count - 1);
  const height = top + stack + 76;
  // 兼容小内存设备。长图根据总高度降低倍率，不裁掉尾部。
  const factor = Math.min(scale, 3800 / height);
  canvas.width = Math.round(width * factor);
  canvas.height = Math.round(height * factor);
  ctx.scale(canvas.width / width, canvas.height / height);

  // 纸面底色与淡蓝几何装饰
  ctx.fillStyle = C.paper;
  ctx.fillRect(0, 0, width, height);
  ring(ctx, 716, height - 150, 150, 'rgba(190,212,244,0.42)', 2);
  ring(ctx, 716, height - 150, 112, 'rgba(190,212,244,0.34)', 2);
  ring(ctx, 30, 470, 150, 'rgba(190,212,244,0.28)', 2);

  header(ctx, data);
  let y = top;
  let no = 1;
  if (training) {
    trainingCard(ctx, y, data.training, training);
    y += training.height + 18;
    no++;
  }
  if (data.meals) {
    mealsCard(ctx, y, data.meals, '0' + no);
    y += mealsHeight + 18;
    no++;
  }
  if (data.plan) {
    planCard(ctx, y, data.plan, '0' + no);
    y += planH + 18;
  }
  footer(ctx, data, height);
  return { width: canvas.width, height: canvas.height };
}

module.exports = { draw };
