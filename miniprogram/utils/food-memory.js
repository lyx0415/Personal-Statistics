// 只在内存里索引。打开表单时合并历史摘要、同日记录和模板，输入期间不再读盘。
const D = require('./diary');
const M = require('./meals');
const F = require('./format');

function compact(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, '');
}

function add(catalog, row, day, current = false) {
  const food = M.normalize(row);
  if (!food) return;
  const term = compact(food.food);
  const identity = JSON.stringify([food.slot, term, food.grams, ...M.macros.map((m) => food[m.key])]);
  const entry = catalog.get(identity) || { ...food, id: row.id, name: '', last: '', uses: 0, term, aliases: '' };
  // 同名不同份量保留为不同选项，覆盖相同项时复制，避免修改历史缓存。
  if (!day) {
    catalog.set(identity, { ...entry, name: entry.name || row.name, aliases: entry.aliases + ' ' + compact(row.name) });
  } else {
    catalog.set(identity, { ...entry, last: day > entry.last ? day : entry.last,
      previous: current ? entry.previous || '' : entry.previous || day, uses: entry.uses + 1 });
  }
}

function earlier(date) {
  const catalog = new Map();
  D.visit('meals', (rows, d) => {
    for (let i = rows.length - 1; i >= 0; i--) add(catalog, rows[i], d);
  }, date);
  return catalog;
}

function build(presets, date, editingId) {
  let catalog = new Map();
  let incomplete = false;
  try { catalog = new Map(D.past('meals', date, earlier)); }
  catch (err) { incomplete = true; }
  try {
    const rows = D.day('meals', date);
    for (let i = rows.length - 1; i >= 0; i--) {
      if (!editingId || rows[i].id !== editingId) add(catalog, rows[i], date, true);
    }
  } catch (err) { incomplete = true; }
  presets.forEach((row) => add(catalog, row));
  return { entries: Array.from(catalog.values()), incomplete };
}

// 最近按日期排序，前一天严格限定所选餐次。常吃按食物名合并，保留最常用的份量。
function shelves(entries, slot, date) {
  const previous = F.toDateStr(F.addDays(F.parseDateStr(date), -1));
  const frequent = new Map();
  for (const item of entries) {
    if (!item.uses || item.slot !== slot) continue;
    const seen = frequent.get(item.term);
    const replace = !seen || item.uses > seen.uses || (item.uses === seen.uses && item.last > seen.last);
    frequent.set(item.term, { ...(replace ? item : seen), frequency:(seen ? seen.frequency : 0) + item.uses });
  }
  const recent = (a, b) => Number(b.slot === slot) - Number(a.slot === slot) || b.last.localeCompare(a.last);
  const result = [
    { id:'recent', label:'最近', items:entries.filter((x) => x.last).sort(recent) },
    { id:'previous', label:date === F.todayStr() ? '昨天' : '前一天', items:entries.filter((x) => x.slot === slot && x.previous === previous) },
    { id:'frequent', label:'常吃', items:Array.from(frequent.values()).filter((x) => x.frequency > 1)
      .sort((a,b) => b.frequency - a.frequency || recent(a, b)) },
    { id:'templates', label:'模板', items:entries.filter((x) => x.name).sort(recent) },
  ];
  return result.filter((x) => x.items.length);
}

function display(item, date, mode) {
  const source = mode === 'frequent' ? item.frequency + ' 次' : mode === 'previous' ? item.previous.slice(5) :
    mode === 'templates' || (!mode && item.name) ? '模板' : item.last === date ? '当天' : item.last.slice(5);
  return {
    ...item, source: source + ' · ' + item.slot,
    title: (item.name && item.name !== item.food ? item.name + ' · ' : '') + item.food,
    detail: M.describe([item]),
  };
}

function suggest(entries, slot, text, date, limit = 4, shelf) {
  if (shelf) {
    const suggestions = shelf.items.slice(0,limit).map((item) => display(item, date, shelf.id));
    return { suggestions, matchCount:shelf.items.length };
  }
  const query = compact(text);
  const matches = [];
  let matchCount = 0;
  for (const item of entries) {
    if (query && !item.term.includes(query) && !item.aliases.includes(query)) continue;
    const exact = query && (item.term === query || compact(item.name) === query);
    const prefix = query && (item.term.startsWith(query) || compact(item.name).startsWith(query));
    const score = (exact ? 8 : prefix ? 4 : 0) + (item.slot === slot ? 2 : 0) + (item.name ? 1 : 0);
    // 只维护前几个候选，避免每次敲键都给整个食物库排序。
    matchCount++;
    const at = matches.findIndex((x) => score > x.score || (score === x.score &&
      (item.last > x.item.last || (item.last === x.item.last && item.uses > x.item.uses))));
    if (at !== -1) matches.splice(at, 0, { item, score });
    else if (matches.length < limit) matches.push({ item, score });
    if (matches.length > limit) matches.pop();
  }
  const suggestions = matches.map(({ item }) => display(item, date));
  return { suggestions, matchCount };
}
module.exports = { build, shelves, suggest };
