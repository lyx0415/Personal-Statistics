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

// 内置计划只提供可改的动作与组数，不假定用户负重或实际完成情况。
const splits = [
  ['三分化', [
    ['推 · 胸肩三头', '杠铃卧推', '上斜哑铃卧推', '侧平举', '绳索下压'],
    ['拉 · 背与二头', '高位下拉', '坐姿划船', '面拉', '哑铃弯举'],
    ['腿 · 臀腿核心', '深蹲', '罗马尼亚硬拉', '腿弯举', '卷腹'],
  ]],
  ['二分化', [
    ['上肢', '哑铃卧推', '高位下拉', '哑铃推肩', '坐姿划船'],
    ['下肢', '深蹲', '腿举', '臀推', '提踵'],
  ]],
  ['四分化', [
    ['胸与三头', '杠铃卧推', '绳索夹胸', '绳索下压'],
    ['背与二头', '引体向上', '杠铃划船', '锤式弯举'],
    ['臀腿', '深蹲', '臀推', '腿弯举'],
    ['肩与核心', '哑铃推肩', '侧平举', '反向飞鸟', '平板支撑'],
  ]],
  ['五分化', [
    ['胸部', '杠铃卧推', '上斜哑铃卧推', '绳索夹胸'],
    ['背部', '高位下拉', '坐姿划船', '直臂下压'],
    ['腿部', '深蹲', '腿举', '腿弯举', '提踵'],
    ['肩部', '哑铃推肩', '侧平举', '面拉'],
    ['手臂', '杠铃弯举', '锤式弯举', '绳索下压', '臂屈伸'],
  ]],
  ['全身', [
    ['徒手训练', '深蹲', '俯卧撑', '臀桥', '平板支撑'],
    ['器械训练', '腿举', '器械推胸', '高位下拉', '哑铃推肩'],
  ]],
];

function makeSet(source) {
  const s = source || {};
  return { id: uid(), weight: s.weight || '', reps: s.reps || '', done: false };
}

function makeExercise(item, count) {
  return {
    id: uid(), name: item.name, part: item.part, unit: item.unit,
    sets: Array.from({ length: count || 1 }, () => makeSet(item)),
  };
}

function plans(group) {
  const split = splits.find((s) => s[0] === group);
  if (!split) return [];
  return split[1].map(([name, ...names], i) => ({
    id: 'preset-' + group + i, name, group,
    items: names.map((n) => makeExercise(exercises.find((x) => x.name === n), 3)),
  }));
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

function describe(item) {
  const done = item.sets.filter((s) => s.done);
  const details = done.map((s) =>
    [s.weight ? s.weight + 'kg' : '', s.reps ? s.reps + item.unit : ''].filter(Boolean).join(' × ')
  );
  return done.length + '组 ' + details.filter(Boolean).join('、');
}

module.exports = { parts, units, exercises, splits, plans, makeSet, makeExercise, copyPlan, validNumber, summary, describe };
