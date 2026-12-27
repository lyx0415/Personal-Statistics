// 按板块、按月存放，保存时只重写该月。模板独立存放，不对旧家教数据做迁移。
const F = require('./format');
const local = require('./local');

// 每个板块最多保留一份选中日摘要、一份月初之前的摘要。同月选日只需扫描当月。
const histories = new Map();
const previousMonths = new Map();
function past(kind, before, build, data, cache = histories) {
  const hit = cache.get(kind);
  if (hit && hit.before === before && hit.build === build) return hit.value;
  const value = build(before, data);
  cache.set(kind, { before, build, value });
  return value;
}
function priorMonths(kind, date, build) {
  return past(kind, date.slice(0, 8) + '01', build, null, previousMonths);
}
function clearHistoryCache() { histories.clear(); previousMonths.clear(); }

// 切到「我的」前若有训练输入写入失败，不能导出过期数据或让旧输入覆盖刚恢复的记录。
let unsavedPage;
let revision = 0;
function rememberFailure(page) { unsavedPage = page; }
function requireSaved() {
  if (unsavedPage && !unsavedPage.flush()) throw new Error('有训练修改尚未保存，请先回训练页重试');
  unsavedPage = null;
}
function afterRestore() { clearHistoryCache(); revision++; }
function storageRevision() { return revision; }

function dateOK(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) && F.toDateStr(F.parseDateStr(date)) === date;
}

function prefix(kind) {
  if (kind !== 'training' && kind !== 'meals') throw new Error('未知记录类型');
  return 'daily:' + kind + ':';
}

function monthKey(kind, date) {
  if (!dateOK(date)) throw new Error('无效日期');
  return prefix(kind) + date.slice(0, 7);
}

function monthData(kind, date) {
  return local.read(monthKey(kind, date), {});
}

function day(kind, date) {
  return rows(monthData(kind, date), date);
}

// 月历只读选中月份。与 visit 共用行校验，其他月份的损坏数据不会阻塞本月。
function month(kind, date) {
  const data = monthData(kind, date);
  const first = date.slice(0, 7) + '-01';
  const d = F.parseDateStr(first);
  const count = F.monthRange(d.getFullYear(), d.getMonth() + 1).last.getDate();
  return Array.from({ length: count }, (_, i) => {
    const key = first.slice(0, 8) + F.pad2(i + 1);
    return { date: key, items: rows(data, key) };
  });
}

function rows(data, date) {
  if (data[date] === undefined) return [];
  if (!Array.isArray(data[date])) throw new Error('记录格式错误');
  return data[date];
}

function saveDay(kind, date, list) {
  const key = monthKey(kind, date);
  const data = local.read(key, {});
  rows(data, date);
  if (list.length) data[date] = list;
  else delete data[date];
  local.write(key, data);
  for (const cache of [histories, previousMonths]) {
    const cached = cache.get(kind);
    if (cached && date < cached.before) cache.delete(kind);
  }
}

function templates(kind) {
  return local.read(prefix(kind) + 'templates', []);
}

function saveTemplate(kind, item) {
  const list = templates(kind);
  if (item.id) {
    const at = list.findIndex((t) => t.id === item.id);
    if (at === -1) throw new Error('模板已删除');
    list[at] = item;
  } else {
    list.unshift(Object.assign({}, item, { id: local.uid() }));
  }
  local.write(prefix(kind) + 'templates', list);
}

function moveTemplateFirst(kind, id) {
  const list = templates(kind);
  const index = list.findIndex((x) => x.id === id);
  if (index < 1) return;
  const [chosen] = list.splice(index, 1);
  list.unshift(chosen);
  local.write(prefix(kind) + 'templates', list);
}

function removeTemplate(kind, id) {
  local.write(prefix(kind) + 'templates', templates(kind).filter((t) => t.id !== id));
}

// 个人设置使用专属键，不参加月记录遍历。完整备份包含这些键。
function preferenceKey(kind, name) {
  if (!['training:rest', 'training:library', 'meals:goals'].includes(kind + ':' + name)) {
    throw new Error('未知个人设置');
  }
  return prefix(kind) + name;
}
function preferences(kind, name, fallback) {
  return local.read(preferenceKey(kind, name), fallback);
}
function savePreferences(kind, name, value) {
  local.write(preferenceKey(kind, name), value);
}

function visitMonth(data, callback, before) {
  for (const date of Object.keys(data).sort().reverse()) {
    if (before && date >= before) continue;
    const list = rows(data, date);
    if (list.length && callback(list, date) === false) return false;
  }
}

// 只扫描本板块的月键。回调返回 false 时提前停止，如寻找上一次训练。
function visit(kind, callback, before) {
  const p = prefix(kind);
  const until = before && before.slice(0, 7);
  const keys = wx.getStorageInfoSync().keys.filter((k) =>
    k.indexOf(p) === 0 && /^\d{4}-\d{2}$/.test(k.slice(p.length)) &&
    (!before || k.slice(p.length) < until || (k.slice(p.length) === until && !before.endsWith('-01')))
  ).sort().reverse();
  for (const key of keys) {
    if (visitMonth(local.read(key, {}), callback, before) === false) return;
  }
}

function viewDay(kind, date, metric) {
  const selected = F.parseDateStr(date);
  const start = F.addDays(selected, -((selected.getDay() + 6) % 7));
  const today = F.todayStr();
  const months = {};
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = F.addDays(start, i);
    const s = F.toDateStr(d);
    const key = monthKey(kind, s);
    if (!months[key]) months[key] = local.read(key, {});
    const list = rows(months[key], s);
    days.push({
      date: s, label: s === today ? '今' : F.WEEKDAYS[d.getDay()], day: d.getDate(),
      marked: list.length > 0, value: metric(list),
    });
  }
  const week = {
    date, days, today,
    dateText: selected.getFullYear() + '年' + (selected.getMonth() + 1) + '月' + selected.getDate() + '日',
  };
  const data = months[monthKey(kind, date)];
  return { week, data, items: rows(data, date) };
}
function week(kind, date, metric) { return viewDay(kind, date, metric).week; }

// 一级栏目之间用 reLaunch 平级切换，不传 URL 参数。指定日期的跳转仅在目标页 onShow 消费一次。
let pendingTab;
let currentTab;
function enterTab(kind) {
  const changed = currentTab !== kind;
  currentTab = kind;
  return changed;
}
function switchDay(page, kind, date, section) {
  if (page.opening || !dateOK(date) || !['training', 'meals', 'insights'].includes(kind)) return;
  if (page.flush && !page.flush()) return;
  page.opening = true;
  const request = { kind, date, section };
  pendingTab = request;
  wx.reLaunch({
    url: '/pages/' + kind + '/' + kind,
    fail() {
      if (pendingTab === request) pendingTab = null;
      local.tip('切换失败，请重试');
    },
    complete() { page.opening = false; },
  });
}

function takeTarget(kind) {
  if (!pendingTab || pendingTab.kind !== kind) return null;
  const request = pendingTab;
  pendingTab = null;
  return request;
}

// 只有主栏目切换才重置到今天。编辑、查历史、看趋势后返回仍在原日期。
function showDay(page) {
  const switched = enterTab(page.kind);
  const target = takeTarget(page.kind);
  const date = (target && target.date) || page.selectedDate || (switched || !page.data.date ||
    page.data.date === page.data.today ? F.todayStr() : page.data.date);
  if ((target || (switched && !page.selectedDate && page.data.today)) && wx.pageScrollTo) {
    wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  }
  page.selectedDate = '';
  return { date, section: target && target.section };
}

function showPoster() {
  if (this.data.sharePreview || !dateOK(this.data.date)) return;
  if (this.flush && !this.flush()) return;
  local.openPage(this, { url: '/pages/poster/poster?date=' + this.data.date });
}

function onTabItemTap() {
  if (this.data.inactive || this.data.sharePreview || !this.data.date) return;
  const today = F.todayStr();
  if (this.data.date !== today) this.changeDay(today);
  if (wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
}

const navigation = {
  onTabItemTap, showPoster,
  showMonth() { switchDay(this, 'insights', this.data.date, this.kind); },
  pickDay(e) { this.changeDay(e.currentTarget.dataset.date || e.detail.value); },
  jumpWeek(e) {
    this.changeDay(F.toDateStr(F.addDays(F.parseDateStr(this.data.date), Number(e.currentTarget.dataset.days))));
  },
  goToday() { this.changeDay(F.todayStr()); },
  showHistory() {
    if (this.flush && !this.flush()) return;
    local.openPage(this, {
      url: '/pages/history/history?kind=' + this.kind,
      events: { selectDate: (date) => { this.selectedDate = date; } },
    });
  },
};

module.exports = {
  dateOK, day, month, prefix, monthKey, saveDay, templates, saveTemplate, removeTemplate, moveTemplateFirst,
  visit, visitMonth, monthData, viewDay, week, past, priorMonths, clearHistoryCache, preferences, savePreferences,
  navigation, switchDay, takeTarget, showDay, showPoster,
  enterTab, onTabItemTap,
  rememberFailure, requireSaved, afterRestore, storageRevision,
};
