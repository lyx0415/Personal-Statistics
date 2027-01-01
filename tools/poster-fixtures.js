// 全部使用合成数据，禁止从设备导入真实健康或家教记录做截图。
function examples() {
  const set = (name, part, weights, reps, unit = '次') => ({
    name, part, unit, sets: weights.map((weight, i) => ({
      weight: String(weight), reps: String(Array.isArray(reps) ? reps[i] : reps), done: true,
    })),
  });
  const meal = (slot, food, carb, protein, fat, grams) => ({ slot, food, carb, protein, fat, grams });
  const completed = [
    set('绳索夹胸', '胸部', [10, 10], 12),
    set('杠铃卧推', '胸部', [45, 50, 55, 60], [12, 10, 10, 8]),
    set('上斜哑铃卧推', '胸部', [20, 20, 20, 20], 12),
    set('双杠臂屈伸（胸）', '胸部', ['', '', '', ''], 10),
    set('哑铃弯举', '手臂', [10, 10, 12.5, 12.5], [12, 12, 10, 10]),
  ];
  const meals = [
    meal('早餐', '牛奶燕麦', '40', '12', '6', '250'),
    meal('早餐', '水煮蛋', '1', '13', '10'),
    meal('午餐', '糙米饭、香煎鸡胸肉、西兰花', '85', '52.5', '14'),
    meal('晚餐', '烤三文鱼、芦笋、紫薯', '56', '36', '20'),
    meal('加餐', '希腊酸奶、蓝莓', '24', '12', '3'),
  ];
  const goals = { carb: '250', protein: '150', fat: '60' };
  const full = { date: '2026-12-17', hasTraining: true, hasMeals: true, total: 20, completed, meals, goals };
  const incomplete = {
    ...full,
    completed: [set('平板支撑', '核心', ['', ''], [45, 60], '秒'), set('慢跑', '有氧', [''], 30.5, '分钟')],
    total: 3, meals: [meal('早餐', '咖啡', '0', '', '0'), meal('午餐', '低脂酸奶', '20.5', '6', '0')],
  };
  const busy = {
    ...full, total: 35, completed: Array.from({ length: 14 }, (_, i) =>
      set('长动作名' + '深蹲训练'.repeat(8), ['胸部', '背部', '手臂', '肩部', '腿部', '核心', '有氧', '臀部', '全身', '拉伸', '其他'][i % 11],
        ['99999.99', '0'], ['99999', ''], '次')),
    meals: Array.from({ length: 28 }, (_, i) =>
      meal(['早餐','午餐','晚餐','加餐'][i%4], '水果🍓酸奶'.repeat(45), '99999.99', '99999.99', '99999.99')),
  };
  const snacks = {
    ...full, hasTraining: false, completed: [], total: 0,
    meals: [
      ...Array.from('米蛋奶瓜鱼肉菜豆面虾茶饼梨', (food) => meal('早餐',food,'1','1','1')),
      ...Array.from('鸡米粉梨蛋果奶汤粥肉茶鱼虾藕瓜菜豆饼', (food) => meal('午餐',food,'1','1','1')),
      meal('晚餐','黑麦面包、煎蛋、番茄、酸奶','2','3','1','250'),
    ],
  };
  return { full, incomplete, busy, snacks };
}
module.exports = { examples };
