// 只在内存里索引。打开表单时合并历史摘要、同日记录和模板，输入期间不再读盘。
const D = require('./diary');
const M = require('./meals');

function compact(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, '');
}

function add(catalog, row, day) {
  const food = M.normalize(row);
  if (!food) return;
  const term = compact(food.food);
  const identity = JSON.stringify([food.slot, term, food.grams, ...M.macros.map((m) => food[m.key])]);
  const entry = catalog.get(identity) || { ...food, id: row.id, name: '', last: '', uses: 0, term, aliases: '' };
  // 同名不同份量保留为不同选项，覆盖相同项时复制，避免修改历史缓存。
  if (!day) {
    catalog.set(identity, { ...entry, name: entry.name || row.name, aliases: entry.aliases + ' ' + compact(row.name) });
  } else {
    catalog.set(identity, { ...entry, last: day > entry.last ? day : entry.last, uses: entry.uses + 1 });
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
      if (!editingId || rows[i].id !== editingId) add(catalog, rows[i], date);
    }
  } catch (err) { incomplete = true; }
  presets.forEach((row) => add(catalog, row));
  return { entries: Array.from(catalog.values()), incomplete };
}

function suggest(entries, slot, text, date, limit = 4) {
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
  const suggestions = matches.map(({ item }) => {
    const source = item.name ? '模板' : item.last === date ? '当天' : item.last.slice(5);
    return {
      ...item, source: source + ' · ' + item.slot,
      title: (item.name && item.name !== item.food ? item.name + ' · ' : '') + item.food,
      detail: M.describe([item]),
    };
  });
  return { suggestions, matchCount };
}
module.exports = { build, suggest };
