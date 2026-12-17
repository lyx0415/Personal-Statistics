// 静态清单仅供查看。由训练页确认后把全新、未完成的副本追加到选定日期。
const Guides = require('./guide-index');
const T = require('./training');
const Library = require('./exercise-library');

function twelve(ids, first = T.DEFAULT_SETS) {
  return ids.map((id, i) => ({ id, count: i === 0 ? first : T.DEFAULT_SETS, reps: '12' }));
}

const plans = [
  {
    key: 'push', title: '胸 + 二头', prep: '推类热身',
    warmup: ['bicepsStretch', 'bandPush', 'scapPush', 'radial'],
    work: twelve(['crossover', 'bench', 'incline', 'dip', 'curl'], 2),
    tip: '先轻松活动肩肘，再用轻重量试推。双杠支撑不稳时可换器械推胸。',
  },
  {
    key: 'pull', title: '背 + 三头', prep: '拉类热身',
    warmup: ['internal', 'wallPush', 'tyw', 'elbow'],
    work: twelve(['pullUp', 'machineRow', 'seatedRow', 'pulldown', 'pushdown'], 2),
    tip: '引体可以用辅助机。划船先固定躯干，最后再做绳索下压。',
  },
  {
    key: 'shoulder', title: '肩 + 核心', prep: '推肩热身',
    warmup: ['scaption', 'wallSlide', 'retract', 'scapPush'],
    work: twelve(['press', 'rearFly', 'facePull', 'cableY', 'reverseHyper']),
    tip: '这里的飞鸟练肩后束。练中束可搜侧平举。Y 举先用轻重量找轨迹。',
  },
  {
    key: 'lower', title: '下肢', prep: '下肢热身',
    warmup: ['frog', 'airplane'],
    work: [
      { id: 'dbMarch' }, { id: 'lungePress' }, { id: 'dbRdl', note: '参考 15 kg' },
      { id: 'jumpLunge', note: '参考 5 kg' }, { id: 'adduction' }, { id: 'abduction' },
      { id: 'reverseHyper' }, { id: 'singleCalf' },
    ],
    tip: '参考重量仅作清单备注，不自动填入。跳跃先徒手练落地，疲劳时改为反向弓步蹲。',
  },
];

function get(key) { return plans.find((plan) => plan.key === key); }
function row({ id, count, reps, note }) {
  const guide = Guides.get(id);
  return {
    id, name: guide.name, stage: guide.stage, target: guide.target, equipment: guide.equipment,
    label: count ? count + ' × ' + reps : note || '',
  };
}
function describe(plan) {
  return {
    ...plan, warmup: plan.warmup.map((id) => row({ id })), work: plan.work.map(row),
  };
}

// 普通添加沿用动作库组数和上次完成值。从训练日进入时，单项和整日都采用明确标出的组次。
function prepare({ id, planKey }, existing, memory) {
  const plan = get(planKey);
  if (planKey && !plan) return null;
  const entry = plan && plan.work.find((x) => x.id === id);
  if (id ? !Guides.get(id) || (plan && !entry) : !plan) return null;
  const choices = id ? [entry || { id }] : plan.work;
  const current = new Map(existing.map((x) => [T.keyOf(x), x]));
  const custom = new Map(Library.read().map((x) => [T.keyOf(x), x]));
  const items = [];
  let first;
  for (const entry of choices) {
    const x = Guides.get(entry.id).exercise;
    const key = T.keyOf(x);
    if (current.has(key)) {
      if (!first) first = current.get(key).id;
      continue;
    }
    const item = Library.toExercise(custom.get(key) || x, memory, false, entry.count);
    if (entry.reps) item.sets.forEach((s) => { s.reps = entry.reps; });
    items.push(item);
  }
  return { items, first, skipped: choices.length - items.length, plan:id ? null : plan };
}

module.exports = { plans, get, row, describe, prepare };
