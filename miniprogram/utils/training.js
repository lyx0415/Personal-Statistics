const D = require('./diary');
const { uid } = require('./local');

const library = {
  胸部: ['杠铃卧推', '上斜哑铃卧推', '哑铃卧推', '器械推胸', '俯卧撑', '绳索夹胸', '哑铃飞鸟'],
  背部: ['引体向上', '高位下拉', '杠铃划船', '坐姿划船', '单臂哑铃划船', '直臂下压', '硬拉'],
  腿部: ['深蹲', '腿举', '保加利亚分腿蹲', '腿屈伸', '腿弯举', '提踵', '弓步蹲'],
  臀部: ['臀推', '臀桥', '罗马尼亚硬拉', '髋外展', '绳索后踢腿'],
  肩部: ['哑铃推肩', '侧平举', '面拉', '反向飞鸟', '杠铃推举', '前平举'],
  手臂: ['哑铃弯举', '杠铃弯举', '锤式弯举', '绳索下压', '臂屈伸', '仰卧臂屈伸'],
  核心: ['卷腹', '平板支撑', '俄罗斯转体', '悬垂举腿', '死虫式', '侧桥'],
  有氧: ['慢跑', '快走', '骑行', '跳绳', '游泳', '椭圆机', '划船机'],
  全身: ['波比跳', '开合跳', '壶铃摆动', '登山跑'],
  其他: [],
};
const parts = Object.keys(library);
const units = ['次', '秒', '分钟'];
const exercises = [];
parts.forEach((part) => library[part].forEach((name) => {
  const unit = part === '有氧' ? '分钟' : ['平板支撑', '侧桥'].includes(name) ? '秒' : '次';
  exercises.push({ name, part, unit });
}));

function makeSet(source) {
  const s = source || {};
  return { id: uid(), weight: s.weight == null ? '' : String(s.weight), reps: s.reps == null ? '' : String(s.reps), done: false };
}

function makeExercise(item, count) {
  return {
    id: uid(), name: item.name, part: item.part, unit: item.unit,
    sets: Array.from({ length: count || 1 }, () => makeSet(item)),
  };
}

function copyPlan(items) {
  return items.map((item) => ({
    id: uid(), name: item.name, part: item.part, unit: item.unit,
    sets: item.sets.map(makeSet),
  }));
}

function validNumber(value, field, unit) {
  if (value === '') return true;
  if (field === 'reps' && unit !== '分钟') return /^\d{1,5}$/.test(value) && Number(value) > 0;
  return /^(?:\d{1,5}(?:\.\d{1,2})?|\.\d{1,2})$/.test(value) &&
    (field === 'weight' || Number(value) > 0);
}

function summary(items) {
  let total = 0, done = 0, volume = 0;
  const byPart = {};
  items.forEach((item) => {
    total += item.sets.length;
    item.sets.forEach((s) => {
      if (!s.done) return;
      done++;
      byPart[item.part] = (byPart[item.part] || 0) + 1;
      if (item.unit === '次') volume += Math.round(Number(s.weight) * 100) * Number(s.reps);
    });
  });
  return {
    done, total, volume: volume / 100,
    percent: total ? Math.round(done * 100 / total) : 0,
    body: Object.keys(byPart).map((key) => key + ' ' + byPart[key] + ' 组').join('  ·  '),
  };
}

// 以所选训练日为界。按动作、部位和计量单位区分，避免把秒当成次数。
function keyOf(item) {
  return JSON.stringify([item.name.trim().toLowerCase(), item.part, item.unit]);
}

function completed(items) {
  return items.map((item) => ({ ...item, sets: item.sets.filter((s) => s.done) }))
    .filter((item) => item.sets.length);
}

function history(date) {
  const byExercise = new Map();
  let last = null;
  D.visit('training', (items, d) => {
    const done = completed(items);
    if (!done.length) return;
    if (!last) last = { date: d, items: done };
    for (const x of done) {
      const key = keyOf(x);
      const entry = byExercise.get(key);
      if (!entry) {
        byExercise.set(key, { date: d, item: { ...x, sets: x.sets.slice() } });
      } else if (entry.date === d) {
        // 同一天分两次添加的同一动作，按当天记录顺序合并。
        entry.item.sets.push(...x.sets);
      }
    }
  }, date);
  return { byExercise, last };
}

function formatSet(s, unit) {
  return [s.weight !== '' && s.weight != null ? s.weight + 'kg' : '',
    s.reps ? s.reps + unit : ''].filter(Boolean).join(' × ');
}

function describe(item) {
  const sets = item.sets.filter((s) => s.done);
  const details = sets.map((s) => formatSet(s, item.unit)).filter(Boolean);
  if (details.length === sets.length && new Set(details).size === 1) {
    return details[0] + ' · ' + sets.length + ' 组';
  }
  return sets.length + ' 组' + (details.length ? ' · ' + details.join(' / ') : '');
}

// 不改组数、完成状态或源模板。多出的组不推算重量，显式 0 也属于已填写。
function remember(item, previous, replace = false) {
  if (!previous || keyOf(previous) !== keyOf(item)) return item;
  const sets = item.sets.map((s, j) => {
    const old = previous.sets[j];
    if (s.done || !old || !old.done) return s;
    const next = { ...s };
    for (const field of ['weight', 'reps']) {
      if ((replace || s[field] === '') && old[field] !== '' && old[field] != null) {
        next[field] = String(old[field]);
      }
    }
    return next;
  });
  return { ...item, sets };
}

function weekStats(days) {
  const max = Math.max(1, ...days.map((d) => d.value));
  return {
    trained: days.filter((d) => d.value > 0).length,
    weekSets: days.reduce((sum, d) => sum + d.value, 0),
    bars: days.map((d) => ({
      date: d.date, label: d.label, sets: d.value, height: Math.round(d.value / max * 100),
    })),
  };
}

function planCard(plan) {
  return {
    id: plan.id, name: plan.name, count: plan.items.length, total: summary(plan.items).total,
    description: plan.items.map((item) => item.name + ' ×' + item.sets.length).join('  /  '),
  };
}

module.exports = {
  parts, units, exercises, makeSet, makeExercise, copyPlan, validNumber, summary, describe,
  keyOf, history, remember, planCard, weekStats,
};
