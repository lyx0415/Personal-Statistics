// 仅作初筛。宽泛词和相似变式不自动通过，实际动作仍需要人工确认。
const topics = {
  bench: [/杠铃卧推|平板卧推|卧推教学/, /上斜|下斜|哑铃|窄握|史密斯/],
  incline: [/上斜哑铃(卧推|推胸)|哑铃上斜(卧推|推胸)/],
  crossover: [/(绳索|龙门架|拉力器)夹胸/, /蝴蝶机/],
  dip: [/双杠臂屈伸|双杠撑/, /三头为主/],
  pushUp: [/俯卧撑|伏地挺身/, /钻石|单手|倒立/],
  pullUp: [/引体向上|正握引体/, /反手|辅助|单臂/],
  pulldown: [/高位下拉/, /单臂|反握|颈后/],
  seatedRow: [/坐姿(绳索|低位)?划船/],
  machineRow: [/(固定|固定器械|器械)划船/],
  bbRow: [/杠铃划船/, /反手|反握/],
  press: [/哑铃(推肩|肩推|推举)/, /阿诺德|弓步/],
  lateral: [/侧平举/, /绳索|器械|龙门架/],
  rearFly: [/俯身(哑铃|反向|后束)?飞鸟|哑铃俯身飞鸟/],
  facePull: [/面拉/, /弹力带/],
  cableY: [/(龙门架|绳索|拉力器)y字?(上|抬)?举/],
  curl: [/哑铃弯举|哑铃二头弯举/, /锤式|上斜|牧师凳|集中/],
  pushdown: [/绳索(三头)?下压|三头绳索下压/],
  hammer: [/锤式弯举|锤举/],
  barCurl: [/杠铃弯举/],
  plank: [/平板支撑/, /侧平板/],
  crunch: [/卷腹/, /反向|绳索|负重|自行车/],
  deadBug: [/死虫式|死虫动作/],
  reverseHyper: [/反向(山羊挺身|背伸|挺身)|reversehyper/],
  dbRdl: [/哑铃罗马尼亚硬拉|罗马尼亚哑铃硬拉|哑铃rdl/, /单腿/],
  barThrust: [/杠铃臀推/],
  abduction: [/(坐姿|器械)(髋)?外展/],
  bridge: [/臀桥/, /单腿|杠铃/],
  frog: [/青蛙趴|青蛙式/],
  squat: [/杠铃深蹲|深蹲教学|后蹲/, /徒手|哈克|哑铃|高脚杯|前蹲|史密斯/],
  legPress: [/腿举|倒蹬|蹬腿机/, /单腿/],
  splitSquat: [/保加利亚(分腿)?蹲/],
  adduction: [/(坐姿|器械)(髋)?内收|坐姿夹腿/],
  lunge: [/弓步蹲|箭步蹲/, /跳跃|交替|后撤|反向|侧弓步|推肩/],
  singleCalf: [/单腿提踵|单脚提踵|单腿踮脚/],
  ankleWall: [/踝关节顶墙|膝盖顶墙|踝背屈靠墙/],
  calfStretch: [/小腿拉伸|腓肠肌拉伸|拉伸小腿/],
  lungePress: [/(弓步|箭步)(蹲)?(哑铃)?推肩|弓步推举/],
  jumpLunge: [/跳跃弓步蹲|弓步跳|箭步跳/],
  carry: [/农夫行走|农夫走/],
  climber: [/登山跑|登山者动作/],
};
function matches(id, title) {
  if (!Object.hasOwn(topics, id) || typeof title !== 'string') return false;
  const [positive, exclude] = topics[id];
  const text = title.normalize('NFKC').toLowerCase().replace(/[\s、·_#\-]/g, '');
  return positive.test(text) && (!exclude || !exclude.test(text));
}
module.exports = { topics, matches };
