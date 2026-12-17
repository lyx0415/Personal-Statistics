// 教学仅引用动作库身份，不扩展个人记录、模板或备份格式。正文由详情页按需加载。
const Catalog = require('./exercise-catalog');

const areas = ['全部', '胸部', '背部', '肩部', '手臂', '核心', '臀髋', '腿部', '脚踝', '全身'];
const stages = ['全部', '力量训练', '热身激活', '拉伸放松'];
const byName = new Map(Catalog.exercises.map((x) => [x.name, x]));
const guides = [];
const byId = new Map();
const identity = new Map();
function normalize(value) {
  return value.toLowerCase().replace(/[\s·/（）()\-、]/g, '');
}
function group(stage, part, entries) {
  for (const [id, name, equipment, target, extra = '', terms = ''] of entries) {
    const exercise = byName.get(name);
    const parts = [part, ...extra.split(' ').filter(Boolean)];
    const keywords = [name, Catalog.aliases[name] || '', terms, target, equipment, stages[stage], ...parts].map(normalize);
    const row = { id, name, exercise, stage, parts, target, equipment, keywords };
    guides.push(row);
    byId.set(id, row);
    identity.set(name, row);
  }
}

group(1, '胸部', [
  ['crossover', '绳索夹胸', '龙门架', '胸大肌', '', '龙门架夹胸 胸部夹胸'],
  ['bench', '杠铃卧推', '杠铃 · 平凳', '胸大肌、肱三头肌', '手臂', '平板推胸'],
  ['incline', '上斜哑铃卧推', '哑铃 · 上斜凳', '胸大肌上部', '', '上斜哑铃推胸'],
  ['dip', '双杠臂屈伸（胸）', '双杠', '胸大肌、肱三头肌', '手臂', '双杠撑 dip'],
  ['pecDeck', '蝴蝶机夹胸', '蝴蝶机', '胸大肌'],
  ['dbBench', '哑铃卧推', '哑铃 · 平凳', '胸大肌、肱三头肌'],
  ['chestPress', '器械推胸', '推胸机', '胸大肌'],
  ['pushUp', '俯卧撑', '徒手', '胸大肌、肱三头肌', '手臂'],
  ['floorPress', '哑铃地板卧推', '哑铃 · 瑜伽垫', '胸大肌、肱三头肌'],
  ['dbFly', '哑铃飞鸟', '哑铃 · 平凳', '胸大肌', '', '平板飞鸟 胸部飞鸟'],
  ['smithBench', '史密斯卧推', '史密斯机 · 平凳', '胸大肌'],
  ['inclineBench', '上斜杠铃卧推', '杠铃 · 上斜凳', '胸大肌上部'],
]);
group(1, '背部', [
  ['pullUp', '引体向上', '单杠', '背阔肌、肱二头肌', '手臂', '正握引体'],
  ['machineRow', '器械划船', '划船器械', '背阔肌、菱形肌', '', '固定式划船'],
  ['seatedRow', '坐姿划船', '低位滑轮', '背阔肌、斜方肌中部'],
  ['pulldown', '高位下拉', '下拉机', '背阔肌、肱二头肌', '', '拉背'],
  ['assisted', '辅助引体向上', '辅助引体机', '背阔肌、肱二头肌'],
  ['chinUp', '反手引体向上', '单杠', '背阔肌、肱二头肌', '手臂'],
  ['bbRow', '杠铃划船', '杠铃', '背阔肌、菱形肌', '', '俯身杠铃划船'],
  ['dbRow', '单臂哑铃划船', '哑铃 · 平凳', '背阔肌'],
  ['supportedRow', '胸托哑铃划船', '哑铃 · 上斜凳', '菱形肌、斜方肌中部'],
  ['straightPull', '直臂下压', '龙门架', '背阔肌', '', '绳索直臂下拉'],
  ['deadlift', '硬拉', '杠铃', '臀大肌、腿后侧、竖脊肌', '臀髋 腿部', '传统硬拉'],
  ['extension', '山羊挺身', '罗马椅', '臀大肌、竖脊肌', '臀髋 核心', '俯身挺身 躯干伸髋 罗马椅背伸'],
]);
group(1, '肩部', [
  ['press', '哑铃推肩', '哑铃 · 靠背凳', '三角肌前束、肱三头肌'],
  ['rearFly', '俯身哑铃飞鸟', '哑铃', '三角肌后束', '背部', '后束飞鸟 肩飞鸟'],
  ['facePull', '面拉', '龙门架 · 绳索', '三角肌后束、肩外旋肌群', '背部'],
  ['cableY', '龙门架 Y 举', '双侧低位滑轮', '斜方肌下部、三角肌', '背部', '龙门架y字举 绳索y字抬举'],
  ['lateral', '侧平举', '轻哑铃', '三角肌中束', '', '侧举 站姿侧平举 侧飞鸟'],
  ['dbLateral', '哑铃侧平举', '哑铃', '三角肌中束'],
  ['cableLateral', '绳索侧平举', '低位滑轮', '三角肌中束'],
  ['reverseFly', '反向飞鸟', '上斜凳 · 哑铃', '三角肌后束', '背部', '胸托反向飞鸟'],
  ['reverseDeck', '蝴蝶机反向飞鸟', '蝴蝶机', '三角肌后束、菱形肌', '背部'],
  ['ohp', '杠铃推举', '杠铃', '三角肌、肱三头肌', '', '站姿推肩 军事推举 ohp'],
  ['machinePress', '器械推肩', '推肩机', '三角肌、肱三头肌'],
]);
group(1, '手臂', [
  ['curl', '哑铃弯举', '哑铃', '肱二头肌'],
  ['pushdown', '绳索下压', '高位滑轮 · 绳索', '肱三头肌'],
  ['hammer', '锤式弯举', '哑铃', '肱肌、肱桡肌', '', '锤举'],
  ['barCurl', '杠铃弯举', '杠铃', '肱二头肌'],
  ['inclineCurl', '上斜哑铃弯举', '哑铃 · 上斜凳', '肱二头肌'],
  ['preacher', '牧师凳弯举', '牧师凳 · 曲杠', '肱二头肌'],
  ['overhead', '绳索过顶臂屈伸', '龙门架 · 绳索', '肱三头肌长头'],
  ['closeBench', '窄握卧推', '杠铃 · 平凳', '肱三头肌、胸大肌', '胸部'],
  ['kickback', '哑铃俯身臂屈伸', '哑铃 · 平凳', '肱三头肌'],
]);
group(1, '核心', [
  ['reverseHyper', '反向山羊挺身', '反向挺身机', '臀大肌、腰盆稳定', '臀髋 背部', '高位下拉做哑铃反向山羊挺身 俯卧反向挺身'],
  ['plank', '平板支撑', '瑜伽垫', '腹横肌、腹直肌'],
  ['sidePlank', '侧桥', '瑜伽垫', '腹斜肌、臀中肌'],
  ['crunch', '卷腹', '瑜伽垫', '腹直肌'],
  ['reverseCrunch', '反向卷腹', '瑜伽垫', '腹直肌'],
  ['pallof', '帕洛夫推', '弹力带', '核心抗旋转', '', '抗旋转推 pallof'],
  ['kneeRaise', '悬垂提膝', '单杠', '腹直肌、髋屈肌'],
  ['wheel', '健腹轮', '健腹轮 · 软垫', '躯干抗伸展', '', '腹肌轮'],
]);
group(1, '腿部', [
  ['dbMarch', '站姿哑铃提膝', '轻哑铃 · 固定扶手', '髋屈肌、单腿稳定', '臀髋 核心', '单腿负重抬腿'],
  ['lungePress', '弓步蹲哑铃推肩', '哑铃', '股四头肌、臀大肌、三角肌', '肩部 全身', '弓箭步推举'],
  ['jumpLunge', '跳跃弓步蹲', '徒手', '下肢爆发力、落地控制', '全身'],
  ['adduction', '髋内收', '坐姿内收机', '大腿内收肌群', '臀髋'],
  ['singleCalf', '单腿提踵', '固定扶手', '小腿三头肌', '脚踝', '单腿垫脚尖'],
  ['squat', '深蹲', '杠铃 · 深蹲架', '股四头肌、臀大肌', '臀髋', '杠铃深蹲 后蹲'],
  ['goblet', '高脚杯深蹲', '哑铃', '股四头肌、臀大肌', '臀髋'],
  ['legPress', '腿举', '腿举机', '股四头肌、臀大肌'],
  ['splitSquat', '保加利亚分腿蹲', '低凳', '股四头肌、臀大肌', '臀髋', '保加利亚蹲'],
  ['lunge', '弓步蹲', '徒手', '股四头肌、臀大肌', '臀髋'],
  ['reverseLunge', '反向弓步蹲', '徒手', '股四头肌、臀大肌', '臀髋', '后撤箭步蹲'],
  ['legExtension', '腿屈伸', '腿屈伸机', '股四头肌'],
  ['legCurl', '腿弯举', '腿弯举机', '腘绳肌'],
  ['calf', '提踵', '固定扶手', '小腿三头肌', '脚踝', '双腿踮脚'],
  ['seatedCalf', '坐姿提踵', '坐姿提踵机', '比目鱼肌', '脚踝'],
]);
group(1, '臀髋', [
  ['dbRdl', '哑铃罗马尼亚硬拉', '哑铃', '臀大肌、腘绳肌', '腿部'],
  ['rdl', '罗马尼亚硬拉', '杠铃', '臀大肌、腘绳肌', '腿部', '杠铃罗马尼亚硬拉'],
  ['abduction', '髋外展', '坐姿外展机', '臀中肌、臀小肌', '腿部', '坐姿外展肌'],
  ['hipThrust', '臀推', '稳固训练凳', '臀大肌'],
  ['barThrust', '杠铃臀推', '杠铃 · 训练凳', '臀大肌'],
  ['singleRdl', '单腿罗马尼亚硬拉', '哑铃', '臀大肌、腘绳肌', '腿部'],
  ['cableKick', '绳索后踢腿', '低位滑轮 · 脚环', '臀大肌'],
]);
group(1, '全身', [
  ['carry', '农夫行走', '哑铃', '握力、核心稳定', '核心 手臂'],
  ['thruster', '哑铃深蹲推举', '哑铃', '腿、臀、肩协同', '腿部 肩部'],
  ['swing', '壶铃摆动', '壶铃', '臀大肌、腘绳肌', '臀髋'],
  ['climber', '登山跑', '徒手', '核心稳定、心肺耐力', '核心'],
]);
group(2, '肩部', [
  ['wallSlide', '弹力带绑肘滑墙', '环形弹力带 · 墙', '肩胛上回旋、肩屈', '背部', '推肩热身 前锯肌'],
  ['internal', '弹力带肩内旋', '弹力带', '肩胛下肌', '背部', '拉类动作 拉前热身'],
  ['external', '弹力带外旋', '弹力带', '冈下肌、小圆肌', '', '肩袖激活'],
  ['wallPush', '前锯肌推墙', '墙', '前锯肌、肩胛前伸', '胸部 背部', '推肩 拉类动作 肩胛外展'],
  ['scaption', '肩胛平面抬举', '徒手', '冈上肌、三角肌', '', '推肩热身 满罐式'],
  ['scapPush', '肩胛俯卧撑', '瑜伽垫', '肩胛后缩与外展、前锯肌', '胸部 背部', '推类动作 肩胛后缩外展'],
  ['shoulderCircle', '肩关节环绕', '徒手', '肩关节活动度', '', '绕肩'],
  ['pullApart', '弹力带拉开', '弹力带', '三角肌后束、菱形肌', '背部', '肩胛后缩'],
]);
group(2, '背部', [
  ['tyw', '俯卧 TYW', '瑜伽垫', '斜方肌中下部、菱形肌', '肩部', 'T Y W YTW 中下斜方肌'],
  ['retract', '弹力带肩胛后缩', '弹力带', '斜方肌中部、菱形肌', '肩部', '肩胛骨后缩 拉前热身'],
  ['thoracic', '胸椎旋转', '瑜伽垫', '胸椎活动度', '核心 胸部', '开书式'],
  ['catCow', '猫牛式', '瑜伽垫', '脊柱屈伸控制', '核心'],
]);
group(2, '手臂', [
  ['elbow', '弹力带三头后伸', '弹力带', '肱三头肌、肘伸控制', '', '肘关节激活'],
  ['radial', '手腕桡偏', '桌面', '桡侧腕屈肌与伸肌', '', '桡偏能力 腕关节热身'],
  ['bandPush', '弹力带下压', '弹力带', '肱三头肌', '', '推类动作 推前热身'],
]);
group(2, '核心', [
  ['deadBug', '死虫式', '瑜伽垫', '腰盆稳定', '', 'dead bug'],
  ['birdDog', '鸟狗式', '瑜伽垫', '核心抗旋转', '背部 臀髋', 'bird dog'],
]);
group(2, '臀髋', [
  ['airplane', '单腿支撑旋转', '固定扶手', '髋旋转、单腿平衡', '腿部 核心', '髋飞机 单腿旋转'],
  ['bridge', '臀桥', '瑜伽垫', '臀大肌、骨盆控制', '核心'],
  ['clam', '蚌式开合', '瑜伽垫', '臀中肌、髋外旋肌群', '', '蚌式开合腿'],
  ['walk', '弹力带侧走', '环形弹力带', '臀中肌', '腿部', '螃蟹走'],
  ['hipSwitch', '90/90 髋旋转', '瑜伽垫', '髋内外旋', '腿部', '坐姿髋旋转 9090'],
  ['hipCircle', '髋关节环绕', '固定扶手', '髋关节活动度', '腿部', '绕髋'],
]);
group(2, '腿部', [
  ['march', '徒手提膝', '徒手', '髋屈肌、单腿支撑', '臀髋', '单腿提膝'],
  ['airSquat', '徒手深蹲', '徒手', '髋膝踝协同', '臀髋', '自重深蹲'],
  ['sideLunge', '侧弓步蹲', '徒手', '大腿内侧、髋膝控制', '臀髋', '侧弓步'],
]);
group(2, '脚踝', [
  ['ankleWall', '踝关节顶墙', '墙', '踝背屈活动度', '腿部', '膝盖顶墙'],
  ['tibialis', '胫骨前肌抬脚', '墙', '胫骨前肌', '腿部', '勾脚尖'],
]);
group(2, '全身', [
  ['jacks', '开合跳', '徒手', '全身升温、协调'],
  ['brisk', '快走', '徒手', '全身升温、心肺耐力', '腿部', '低冲击热身'],
]);
group(3, '臀髋', [
  ['frog', '青蛙趴', '软垫', '髋内收肌群', '腿部', '青蛙式 青蛙趴热身 下肢热身'],
  ['glute', '臀肌拉伸', '瑜伽垫', '臀部外旋肌群', '', '仰卧四字拉伸'],
  ['flexor', '髋屈肌拉伸', '软垫', '髋前侧', '腿部', '髂腰肌拉伸'],
  ['butterfly', '蝴蝶式拉伸', '瑜伽垫', '大腿内收肌群', '腿部'],
]);
group(3, '腿部', [
  ['quad', '股四头肌拉伸', '固定扶手', '大腿前侧'],
  ['ham', '腘绳肌拉伸', '低凳', '大腿后侧'],
  ['calfStretch', '小腿拉伸', '墙', '腓肠肌', '脚踝'],
]);
group(3, '手臂', [
  ['bicepsStretch', '肱二头肌拉伸', '墙', '肱二头肌、上臂前侧', '胸部', '推类动作 推前热身 二头拉伸'],
  ['tricepsStretch', '肱三头肌拉伸', '徒手', '肱三头肌', '肩部', '三头拉伸'],
  ['wristStretch', '前臂屈肌拉伸', '徒手', '手腕、前臂内侧', '', '手腕放松'],
]);
group(3, '胸部', [['pecStretch', '胸肌拉伸', '门框', '胸大肌、胸前侧', '肩部', '开胸']]);
group(3, '背部', [
  ['latStretch', '背阔肌拉伸', '稳固长凳', '背阔肌、体侧', '肩部'],
  ['child', '婴儿式', '瑜伽垫', '背部、臀髋', '臀髋 核心'],
]);
group(3, '肩部', [['shoulderStretch', '肩后侧拉伸', '徒手', '三角肌后束', '', '肩后束拉伸']]);
group(3, '全身', [['roller', '泡沫轴放松', '泡沫轴', '大腿前侧、小腿后侧', '腿部', '滚轴']]);

function guideId(item) {
  const row = identity.get(item.name);
  return row && row.exercise.part === item.part && row.exercise.unit === item.unit ? row.id : '';
}
function get(id) { return byId.get(id); }
// 每区精选 3–5 个常用动作，并作为视频核对清单。其余教学可随时通过搜索或分类查看。
const featured = {
  胸部: ['bench', 'incline', 'crossover', 'dip', 'pushUp'],
  背部: ['pullUp', 'pulldown', 'seatedRow', 'machineRow', 'bbRow'],
  肩部: ['press', 'lateral', 'rearFly', 'facePull', 'cableY'],
  手臂: ['curl', 'pushdown', 'hammer', 'barCurl'],
  核心: ['plank', 'crunch', 'deadBug', 'reverseHyper'],
  臀髋: ['dbRdl', 'barThrust', 'abduction', 'bridge', 'frog'],
  腿部: ['squat', 'legPress', 'splitSquat', 'adduction', 'lunge'],
  脚踝: ['singleCalf', 'ankleWall', 'calfStretch'],
  全身: ['lungePress', 'jumpLunge', 'carry', 'climber'],
};
function selection(area) {
  if (area) return (featured[areas[area]] || []).map(get);
  // 把各部位的第一项先排出来，首屏可以直接看到不同部位。
  const list = [];
  for (let i = 0; i < 5; i++) {
    for (const name of areas.slice(1)) {
      if (featured[name][i]) list.push(get(featured[name][i]));
    }
  }
  return list;
}
function search(stage, area, input) {
  const terms = input.trim().split(/\s+/).map(normalize).filter(Boolean);
  return guides.filter((row) => (!stage || row.stage === stage) &&
    (!area || row.parts.includes(areas[area])) &&
    terms.every((word) => row.keywords.some((text) => text.includes(word))));
}
module.exports = { guides, areas, stages, guideId, get, search, selection, featured };
