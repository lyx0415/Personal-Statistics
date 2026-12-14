// 按板块、按月存放，保存时只重写该月。模板独立存放，不对旧家教数据做迁移。
const F = require('./format');
const local = require('./local');

// 每种日记仅缓存一个日期之前的只读摘要。当日数据在页面单独读取，
// 所以今天反复保存不会导致下次打开选择器时重新遍历所有历史月份。
const histories = new Map();
function past(kind, before, build) {
  const hit = histories.get(kind);
  if (hit && hit.before === before && hit.build === build) return hit.value;
  const value = build(before);
  histories.set(kind, { before, build, value });
  return value;
}
function clearHistoryCache() { histories.clear(); }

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

function day(kind, date) {
  const data = local.read(monthKey(kind, date), {});
  return rows(data, date);
}

// 月历只读选中月份。与 visit 共用行校验，其他月份的损坏数据不会阻塞本月。
function month(kind, date) {
  const data = local.read(monthKey(kind, date), {});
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
  const cached = histories.get(kind);
  if (cached && date < cached.before) histories.delete(kind);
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

// 个人设置使用专属键，不参加月记录遍历或 CSV 导出。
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

// 只扫描本板块的月键。回调返回 false 时提前停止，如寻找上一次训练。
function visit(kind, callback, before) {
  const p = prefix(kind);
  const keys = wx.getStorageInfoSync().keys.filter((k) =>
    k.indexOf(p) === 0 && /^\d{4}-\d{2}$/.test(k.slice(p.length)) &&
    (!before || k.slice(p.length) <= before.slice(0, 7))
  ).sort().reverse();
  for (const key of keys) {
    const data = local.read(key, {});
    for (const date of Object.keys(data).sort().reverse()) {
      if (before && date >= before) continue;
      const list = rows(data, date);
      if (list.length && callback(list, date) === false) return;
    }
  }
}

function week(kind, date, metric) {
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
  return {
    date, days, today,
    dateText: selected.getFullYear() + '年' + (selected.getMonth() + 1) + '月' + selected.getDate() + '日',
  };
}

// switchTab 不传 URL 参数。只在目标页 onShow 消费一次，手动切换标签时保持原日期。
let pendingTab;
function switchDay(page, kind, date, section) {
  if (page.opening || !dateOK(date) || !['training', 'meals', 'insights'].includes(kind)) return;
  if (page.flush && !page.flush()) return;
  page.opening = true;
  const request = { kind, date, section };
  pendingTab = request;
  wx.switchTab({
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

function showDate(page) {
  const target = takeTarget(page.kind);
  const date = (target && target.date) || page.selectedDate ||
    (!page.data.date || page.data.date === page.data.today ? F.todayStr() : page.data.date);
  page.selectedDate = '';
  if (target && wx.pageScrollTo) wx.pageScrollTo({ scrollTop: 0, duration: 0 });
  return date;
}

const navigation = {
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
  dateOK, day, month, monthKey, saveDay, templates, saveTemplate, removeTemplate, moveTemplateFirst,
  visit, week, past, clearHistoryCache, preferences, savePreferences, navigation, switchDay, takeTarget, showDate,
};
