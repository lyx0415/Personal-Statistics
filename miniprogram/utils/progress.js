// 以训练日为单位，只有已勾选组参与比较。不同动作的负重没有可比性，部位看组数、次数和容量。
const D = require('./diary');
const F = require('./format');
const T = require('./training');
const { openPage } = require('./local');

const ranges = ['本月', '近90天', '近半年', '全部'];
const round = (v) => Math.round(v * 100) / 100;
const signed = (n) => n > 0 ? '+' + n : String(n);
const dayNumber = (date) => Date.parse(date + 'T00:00:00Z') / 86400000;

function endOfPeriod(date, today = F.todayStr()) {
  if (today.slice(0, 7) === date.slice(0, 7)) return today;
  const d = F.parseDateStr(date);
  return F.toDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
}

function rangeStart(end, index) {
  const d = F.parseDateStr(end);
  if (index === 0) return end.slice(0, 8) + '01';
  if (index === 1) return F.toDateStr(F.addDays(d, -89));
  if (index === 2) {
    const from = new Date(d.getFullYear(), d.getMonth() - 5, 0);
    from.setDate(Math.min(from.getDate(), d.getDate()) + 1);
    return F.toDateStr(from);
  }
  return '';
}

function add(day, set, unit) {
  day.sets++;
  const w = set.weight === '' || set.weight == null ? null : Number(set.weight);
  const r = set.reps ? Number(set.reps) : null;
  if (r !== null && (day.reps == null || r > day.reps)) {
    day.reps = r;
    day.repWeight = w;
  }
  if (unit === '次' && r !== null) day.totalReps = (day.totalReps || 0) + r;
  if (w === null) return;
  if (day.weight == null || w > day.weight || (w === day.weight && r > day.atWeight)) {
    day.weight = w;
    day.atWeight = r;
  }
  if (unit === '次' && r !== null) day.volume = round((day.volume || 0) + w * r);
}

function collect(end) {
  const rows = new Map();
  function getDay(key, name, part, unit, group, date) {
    if (!rows.has(key)) rows.set(key, { key, name, part, unit, group, days: [] });
    const entry = rows.get(key);
    const day = entry.days[entry.days.length - 1];
    if (day && day.date === date) return day;
    const next = { date, sets: 0 };
    entry.days.push(next);
    return next;
  }
  D.visit('training', (items, date) => {
    for (const item of items) {
      const key = T.keyOf(item);
      for (const set of item.sets) {
        if (!set.done) continue;
        add(getDay(key, item.name, item.part, item.unit, false, date), set, item.unit);
        add(getDay(item.part, item.part, item.part, '', true, date), set, item.unit);
      }
    }
  }, F.toDateStr(F.addDays(F.parseDateStr(end), 1)));
  const list = Array.from(rows.values());
  for (const row of list) {
    row.days.reverse();
    row.metrics = [];
    const has = (key) => row.days.some((d) => d[key] != null);
    if (!row.group && has('weight')) row.metrics.push({ key: 'weight', label: '最高重量', unit: 'kg' });
    if (!row.group && has('reps')) row.metrics.push({ key: 'reps', label: row.unit === '次' ? '最多次数' : '最长时间', unit: row.unit });
    if (has('volume')) row.metrics.push({ key: 'volume', label: '容量', unit: 'kg' });
    if (row.group && has('totalReps')) row.metrics.push({ key: 'totalReps', label: '总次数', unit: '次' });
    row.metrics.push({ key: 'sets', label: '组数', unit: '组' });
    row.primary = row.metrics[0].key;
    if (row.primary === 'weight' && row.days.every((d) => !d.weight) && has('reps')) row.primary = 'reps';
  }
  return list.sort((a, b) => Number(a.group) - Number(b.group) || b.days.length - a.days.length);
}

// 图上按实际日期定位。长记录按桶保留极值，统计和逐日列表始终使用全部样本。
function chart(points) {
  if (!points.length) return null;
  const first = points[0], last = points[points.length - 1];
  let low = first.value, high = first.value;
  for (const p of points) {
    low = Math.min(low, p.value);
    high = Math.max(high, p.value);
  }
  const step = Math.max(.01, Math.pow(10, Math.floor(Math.log10(Math.max(high - low, high * .05, .01)))) / 2);
  const floor = Math.max(0, round(Math.floor(low / step - .25) * step));
  const top = round(Math.ceil(high / step + .25) * step);
  const start = dayNumber(first.date), span = dayNumber(last.date) - start;
  points.forEach((p) => {
    p.x = span ? round(100 * (dayNumber(p.date) - start) / span) : 50;
    p.y = round((top - p.value) / (top - floor) * 100);
  });
  const marks = [first];
  const size = Math.max(1, Math.ceil(points.length / 56));
  for (let i = 1; i < points.length - 1; i += size) {
    const chunk = points.slice(i, Math.min(i + size, points.length - 1));
    const min = chunk.reduce((a, b) => a.value < b.value ? a : b);
    const max = chunk.reduce((a, b) => a.value > b.value ? a : b);
    if (min.value === max.value) marks.push(min);
    else marks.push(...(min.date < max.date ? [min, max] : [max, min]));
  }
  if (points.length > 1) marks.push(last);
  const steps = marks.map((p, i) => {
    const next = marks[i + 1];
    if (!next) return { x:p.x, y:p.y, date:p.date };
    const dx = (next.x - p.x) * 5.22, dy = (next.y - p.y) * 2.36;
    return { x:p.x, y:p.y, date:p.date, length:round(Math.sqrt(dx * dx + dy * dy) / 5.22), angle:round(Math.atan2(dy, dx) * 180 / Math.PI) };
  });
  const delta = round(last.value - first.value);
  return {
    steps, first, last, low, high, floor, top, count:points.length, delta,
    change: points.length === 1 ? '首次记录' : delta ? signed(delta) : '持平',
  };
}

function series(row, key, start) {
  const points = [];
  for (const day of row.days) {
    if (day.date < start || day[key] == null) continue;
    const value = day[key];
    let detail = day.sets + ' 组';
    if (key === 'weight' && day.atWeight) detail = day.atWeight + ' ' + row.unit + ' · ' + detail;
    if (key === 'reps' && day.repWeight != null) detail = day.repWeight + ' kg · ' + detail;
    if (key === 'sets') detail = day.volume != null ? day.volume + ' kg 容量' : '';
    const prev = points[points.length - 1];
    const diff = prev ? round(value - prev.value) : null;
    points.push({ date:day.date, value, detail, diff, change:prev ? (diff ? signed(diff) : '持平') : '起点' });
  }
  return { chart:chart(points), points };
}

function open(page, date, key, name) {
  if (page.flush && !page.flush()) return;
  openPage(page, {
    url: '/pages/progress/progress?date=' + date + (key ? '' : '&all=1'),
    success: (res) => { if (key && res.eventChannel) res.eventChannel.emit('focus', key, name || ''); },
  });
}

module.exports = { collect, ranges, rangeStart, endOfPeriod, series, open };
