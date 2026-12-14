// 一次汇总一个自然月，点选日期 / 切换图表时复用结果。
const F = require('./format');
const M = require('./meals');
const T = require('./training');

function move(date, offset) {
  const d = F.parseDateStr(date);
  const last = new Date(d.getFullYear(), d.getMonth() + offset + 1, 0);
  last.setDate(Math.min(last.getDate(), d.getDate()));
  return F.toDateStr(last);
}

function trainingReport(days) {
  const parts = new Map();
  const movements = new Map();
  const counts = { days: 0, done: 0, total: 0, volume: 0, minutes: 0 };
  let volume = 0, seconds = 0;
  const daily = days.map(({ date, items }) => {
    const info = T.summary(items);
    counts.total += info.total;
    counts.done += info.done;
    if (info.done) counts.days++;
    volume += Math.round(info.volume * 100);
    for (const item of items) {
      const key = T.keyOf(item);
      for (const set of item.sets) {
        if (!set.done) continue;
        parts.set(item.part, (parts.get(item.part) || 0) + 1);
        let movement = movements.get(key);
        if (!movement) {
          movement = { id: movements.size, name: item.name, part: item.part, unit: item.unit, sets: 0, days: 0 };
          movements.set(key, movement);
        }
        if (movement.latest !== date) movement.days++;
        movement.latest = date;
        movement.sets++;
        // 负重动作看单组最大重量，同重看次数；徒手和计时动作按单组次数或时长。
        const weight = item.unit === '次' ? Number(set.weight) : 0;
        const reps = Number(set.reps);
        if (!movement.best || weight > movement.best.weight ||
            (weight === movement.best.weight && reps >= movement.best.reps)) {
          movement.best = { weight, reps, date };
        }
        if (item.unit === '秒') seconds += Number(set.reps);
        if (item.unit === '分钟') seconds += Math.round(Number(set.reps) * 100) * 0.6;
      }
    }
    return {
      date, done: info.done, total: info.total, volume: info.volume,
      names: items.map((x) => x.name).join('、').slice(0, 120),
    };
  });
  counts.volume = volume / 100;
  counts.minutes = Math.round(seconds * 100 / 60) / 100;
  const distribution = Array.from(parts, ([name, value]) => ({
    name, value, percent: Math.round(value / counts.done * 1000) / 10,
  })).sort((a, b) => b.value - a.value);
  const exercises = Array.from(movements.values(), ({ id, name, part, unit, sets, days, best }) => ({
    id, name, part, sets, days, date: best.date,
    result: best.weight ? best.weight + ' kg' + (best.reps ? ' × ' + best.reps + ' 次' : '') :
      best.reps ? best.reps + ' ' + unit : '仅记组数',
  })).sort((a, b) => b.sets - a.sets || b.days - a.days);
  return { counts, distribution, daily, exercises };
}

function mealsReport(days) {
  const counts = { days: 0, meals: 0, complete: 0, foods: 0 };
  const sums = M.macros.map((m) => ({ ...m, known: 0, sum: 0 }));
  const daily = days.map(({ date, items }) => {
    const info = M.summary(items);
    counts.meals += info.mealCount;
    counts.foods += items.length;
    if (items.length) {
      counts.days++;
      if (!info.partial) counts.complete++;
    }
    const values = {};
    info.values.forEach((m, i) => {
      // 某一种营养有漏填时，只排除该项当天的均值样本，明确的 0 参与计算。
      if (items.length && !m.partial) {
        sums[i].known++;
        sums[i].sum += Math.round(Number(m.value) * 100);
        values[m.key] = Number(m.value);
      }
    });
    return {
      date, meals: info.mealCount, values, partial: info.partial,
      detail: items.length ? M.describe(items) : '',
    };
  });
  const averages = sums.map(({ key, label, sum, known }) => ({
    key, label, known, average: known ? String(Math.round(sum / known) / 100) : '—',
  }));
  return { counts, averages, daily };
}

function cells(date, training, meals) {
  const d = F.parseDateStr(date);
  const { first, last } = F.monthRange(d.getFullYear(), d.getMonth() + 1);
  const skip = (first.getDay() + 6) % 7;
  const length = Math.ceil((skip + last.getDate()) / 7) * 7;
  return Array.from({ length }, (_, i) => {
    const day = i - skip + 1;
    if (day <= 0 || day > last.getDate()) return { id: 'pad' + i };
    const t = training && training.daily[day - 1];
    const m = meals && meals.daily[day - 1];
    const id = date.slice(0, 8) + F.pad2(day);
    return {
      day, id, trained: !!(t && t.done), planned: !!(t && t.total && !t.done), ate: !!(m && m.meals),
    };
  });
}

function trend(report, key, goal) {
  if (!report) return null;
  const series = report.daily.map((row) => {
    if (key === 'done') return row.total ? row.done : null;
    if (key === 'volume') return row.done ? row.volume : null;
    return row.values[key] == null ? null : row.values[key];
  });
  const known = series.filter((v) => v !== null);
  if (!known.length) return null;
  const peak = Math.max(...known);
  const max = Math.max(1, peak, Number(goal || 0));
  return {
    peak, goal: goal || '', goalLine: goal ? Number(goal) / max * 100 : 0,
    bars: series.map((value, i) => ({
      date: report.daily[i].date, known: value !== null, height: value / max * 100,
    })),
  };
}
module.exports = { move, trainingReport, mealsReport, cells, trend };
