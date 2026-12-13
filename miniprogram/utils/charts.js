// utils/charts.js 轻量 Canvas 图表渲染（无第三方依赖）
// 同一套绘制代码同时运行于 微信小程序 canvas(type=2d) 与 HTML5 canvas。
// 配色遵循 dataviz 验证过的调色板；线图单序列，柱/环采用固定顺序分类色。
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Charts = factory();
})(this, function () {
  'use strict';

  // —— 调色板（dataviz 验证通过）——
  const PALETTE = {
    blue: '#2a78d6',
    orange: '#eb6834',
    aqua: '#1baf7a',
    yellow: '#eda100',
    magenta: '#e87ba4',
    green: '#008300',
    violet: '#4a3aa7',
    red: '#e34948',
    grid: '#e1e0d9',
    ink2: '#52514e',
    ink3: '#898781',
    baseline: '#c3c2b7',
  };
  const CATEGORICAL = [PALETTE.blue, PALETTE.orange, PALETTE.aqua, PALETTE.yellow, PALETTE.magenta, PALETTE.green, PALETTE.violet, PALETTE.red];

  function hexToRgba(hex, a) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${a})`;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, 0);
    ctx.arcTo(x, y + h, x, y, 0);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function fmtVal(v) {
    if (typeof v === 'number') return v % 1 === 0 ? String(v) : v.toFixed(1);
    return String(v);
  }

  /** 把最大值向上取整到“好看”的刻度（1/2/2.5/5/10 × 10^k） */
  function niceCeil(v) {
    if (!(v > 0)) return 1;
    const pow = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / pow;
    const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
    return nice * pow;
  }

  // —— 折线/面积图（单序列：收入趋势）——
  // opts: { data:[{x, y}], w, h, formatY, color }
  function drawLine(ctx, w, h, opts) {
    const d = opts.data || [];
    if (!d.length) return;
    const color = opts.color || PALETTE.blue;
    const padL = opts.padL != null ? opts.padL : 30;
    const padR = opts.padR != null ? opts.padR : 20;
    const padT = 10;
    const padB = opts.padB != null ? opts.padB : 20;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    let maxY = 0;
    d.forEach((p) => { if (p.y > maxY) maxY = p.y; });
    maxY = niceCeil(maxY);

    // 水平网格（3 条）
    ctx.strokeStyle = PALETTE.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = PALETTE.ink3;
    ctx.font = '10px -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 3; i++) {
      const v = (maxY / 3) * i;
      const y = h - padB - (plotH * i) / 3;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(w - padR, y);
      ctx.stroke();
      ctx.fillText(opts.formatY ? opts.formatY(v) : fmtVal(v), padL - 6, y);
    }

    const stepX = d.length > 1 ? plotW / (d.length - 1) : 0;
    const px = (i) => padL + stepX * i;
    const py = (v) => h - padB - (v / maxY) * plotH;

    // 面积渐变
    const grad = ctx.createLinearGradient(0, padT, 0, h - padB);
    grad.addColorStop(0, hexToRgba(color, 0.18));
    grad.addColorStop(1, hexToRgba(color, 0.01));
    ctx.beginPath();
    d.forEach((p, i) => { i === 0 ? ctx.moveTo(px(i), py(p.y)) : ctx.lineTo(px(i), py(p.y)); });
    ctx.lineTo(px(d.length - 1), h - padB);
    ctx.lineTo(px(0), h - padB);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // 折线（2px）
    ctx.beginPath();
    d.forEach((p, i) => { i === 0 ? ctx.moveTo(px(i), py(p.y)) : ctx.lineTo(px(i), py(p.y)); });
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();

    // 数据点（≥8px 标记，仅非零点）
    d.forEach((p, i) => {
      if (!p.y) return;
      ctx.beginPath();
      ctx.arc(px(i), py(p.y), 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // X 轴标签（最多显示 ~7 个，稀疏采样）
    ctx.fillStyle = PALETTE.ink3;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const labelEvery = Math.max(1, Math.ceil((d.length - 1) / (w < 320 ? 4 : 5)));
    d.forEach((p, i) => {
      if (i !== d.length - 1 && (i % labelEvery !== 0 || (d.length - i - 1) * stepX < 34)) return;
      const label = p.x;
      ctx.fillText(label, px(i), h - padB + 6);
    });
  }

  // —— 柱状图（可选水平/垂直，垂直带圆角）——
  // opts: { data:[{label, value, color?}], w, h, horizontal, formatY, barColor, showPct }
  function drawBars(ctx, w, h, opts) {
    const d = opts.data || [];
    if (!d.length) return;
    const horizontal = !!opts.horizontal;
    const color = opts.barColor || PALETTE.blue;
    const padL = horizontal ? 78 : 30;
    const padR = horizontal ? 58 : 8;
    const padT = 8;
    const padB = horizontal ? 8 : 22;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;

    let maxV = 0;
    d.forEach((p) => { if (p.value > maxV) maxV = p.value; });
    maxV = maxV || 1;

    ctx.font = '12px -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textBaseline = 'middle';

    if (horizontal) {
      // 标签 + 水平条
      const rowH = Math.min(32, (plotH - (d.length - 1) * 6) / d.length);
      d.forEach((p, i) => {
        const y = padT + i * (rowH + 6);
        ctx.fillStyle = PALETTE.ink2;
        ctx.textAlign = 'right';
        const label = p.label.length > 5 ? p.label.slice(0, 5) + '…' : p.label;
        ctx.fillText(label, padL - 10, y + rowH / 2);
        const bw = (p.value / maxV) * plotW;
        ctx.fillStyle = p.color || color;
        roundRectPath(ctx, padL, y, Math.max(bw, 3), rowH, rowH / 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.ink3;
        ctx.textAlign = 'left';
        ctx.fillText(opts.formatY ? opts.formatY(p.value) : fmtVal(p.value), padL + bw + 6, y + rowH / 2);
      });
    } else {
      // 垂直柱
      const gap = 6;
      const slot = plotW / d.length;
      const bw = Math.max(4, Math.min(26, slot - gap));
      d.forEach((p, i) => {
        const cx = padL + slot * i + slot / 2;
        const bh = (p.value / maxV) * plotH;
        const y = h - padB - bh;
        ctx.fillStyle = p.color || color;
        roundRectPath(ctx, cx - bw / 2, y, bw, Math.max(bh, 2), Math.min(4, bw / 2));
        ctx.fill();
        ctx.fillStyle = PALETTE.ink3;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(p.label, cx, h - padB + 6);
      });
    }
  }

  // —— 环形图（分类占比）——
  // opts: { data:[{label, value, color?}], w, h, centerTitle, centerSub, formatY }
  function drawDonut(ctx, w, h, opts) {
    const d = opts.data || [];
    const total = d.reduce((s, p) => s + p.value, 0);
    if (!total) return;
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) / 2 - 10;
    const r = R * 0.62;
    const lineW = R - r;

    let start = -Math.PI / 2;
    d.forEach((p, i) => {
      const ang = (p.value / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(cx, cy, (R + r) / 2, start, start + ang);
      ctx.strokeStyle = p.color || CATEGORICAL[i % CATEGORICAL.length];
      ctx.lineWidth = lineW;
      ctx.stroke();
      start += ang;
    });

    // 中心文字
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (opts.centerSub) {
      ctx.fillStyle = PALETTE.ink3;
      ctx.font = '11px -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(opts.centerSub, cx, cy - 8);
      ctx.fillStyle = PALETTE.ink1 || '#1a1a19';
      const label = opts.formatY ? opts.formatY(total) : fmtVal(total);
      const fontSize = Math.min(16, Math.floor(2.8 * r / Math.max(label.length, 1)));
      ctx.font = 'bold ' + fontSize + 'px -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(label, cx, cy + 12);
    } else {
      ctx.fillStyle = PALETTE.ink2;
      ctx.font = '12px -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.fillText(opts.centerTitle || '合计', cx, cy);
    }
  }

  return {
    PALETTE,
    CATEGORICAL,
    hexToRgba,
    drawLine,
    drawBars,
    drawDonut,
  };
});
