// 微信模拟器流程测试。只针对 stage-wechat.js 生成的隔离目录，禁止直接在正式工程运行。
const automator = require('miniprogram-automator');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prefix } = require('./stage-wechat');
const F = require('../miniprogram/utils/format');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const out = path.resolve(__dirname, '../docs/模拟器验收-2.5');
fs.mkdirSync(out, { recursive: true });

async function test() {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9531' });
  const errors = [];
  const pass = [];
  const screenshots = [];
  const device = await m.evaluate(() => {
    const { windowWidth, windowHeight } = wx.getWindowInfo();
    return { windowWidth, windowHeight, model: wx.getDeviceInfo().model };
  });
  const width = device.windowWidth;
  console.log('模拟器', device.model, width, device.windowHeight);
  m.on('exception', (error) => { console.error(error); errors.push(error); });
  m.on('console', (msg) => { if (msg.type === 'error') { errors.push(msg); console.error(msg); } });
  async function check(label, actual, expected) {
    assert.deepEqual(actual, expected, label);
    pass.push(label);
    console.log('✓', label);
  }
  const route = () => m.evaluate(() => getCurrentPages().slice(-1)[0].route);
  const state = (key) => m.evaluate((k) => getCurrentPages().slice(-1)[0].data[k], key);
  async function until(fn, label) {
    for (let n = 0; n < 140; n++) {
      if (await fn()) return;
      await wait(160);
    }
    throw new Error(label + ' 超时，当前 ' + await route());
  }
  async function ready(name) {
    await until(async () => await route() === 'pages/' + name + '/' + name, name);
    await wait(680);
  }
  async function act(method, dataset = {}, value, ms = 80) {
    await m.evaluate((method, dataset, value) => {
      const page = getCurrentPages().slice(-1)[0];
      page[method]({ currentTarget: { dataset }, detail: { value } });
    }, method, dataset, value);
    await wait(ms);
  }
  async function tab(name) {
    await m.evaluate((n) => { wx.switchTab({ url: '/pages/' + n + '/' + n }); }, name);
    await ready(name);
  }
  async function back(name) {
    await m.evaluate(() => { wx.navigateBack(); });
    await ready(name);
  }
  async function shot(name) {
    await wait(520);
    const file = width + '-' + name + '.png';
    await m.screenshot({ path: path.join(out, file) });
    screenshots.push(file);
    console.log('截图', file);
  }
  const today = F.todayStr();
  const before = F.toDateStr(F.addDays(new Date(), -1));
  const input = (field, value) => act('input', { field }, value);
  const read = (key) => m.evaluate((key) => wx.getStorageSync(key), prefix + key);
  const clearTest = () => m.evaluate((p) => {
    wx.getStorageInfoSync().keys.filter((key) => key.indexOf(p) === 0).forEach((key) => wx.removeStorageSync(key));
  }, prefix);

  try {
    // 隔离开关在 QA 复制时注入。模拟器连错工程就拒绝写入。
    await check('测试键空间', await m.evaluate(() => getApp().globalData.qaPrefix), prefix);
    await clearTest();
    const sample = {
      id: 'qa001', name: '学生 A', subject: '数学', classTime: '周日 14:30',
      grade: '高中一年级', feePerHour: 120.5, durationHours: 1.25,
    };
    await m.evaluate((prefix, sample, today) => {
      wx.setStorageSync(prefix + 'jiajiao:students', [sample]);
      wx.setStorageSync(prefix + 'jiajiao:sessions', [{
        id: 'old', date: today, hours: 2, feePerHour: 100, amount: 200, timeSlot: '上午',
        studentName: sample.name, studentId: sample.id, subject: sample.subject, createdAt: 1,
      }]);
      wx.reLaunch({ url: '/pages/calendar/calendar' });
    }, prefix, sample, today);
    await wait(2400);
    await ready('calendar');
    await until(async () => await state('todayIncome') === '¥200', '读取旧账本');
    await check('旧版无开始时间课时', await state('todayCount'), 1);
    await act('goStudents'); await ready('students');
    await check('学生列表', (await state('items'))[0].feeText, '120.5元/时');
    await act('onTap', { id: sample.id }); await ready('student-edit');
    await check('学生编辑回显', (await state('form')).durationHours, '1.25');
    await back('students'); await tab('calendar');
    await act('goAdd'); await ready('day-detail');
    await act('onStudentPick', {}, 0);
    await act('onFieldInput', { field: 'hours' }, '1.5');
    await act('onFieldInput', { field: 'feePerHour' }, '90.05');
    await check('按分四舍五入', await state('amountPreview'), '¥135.08');
    await act('onStudentPick', {}, 0);
    await check('自动带出固定时间', (await state('form')).startTime, '14:30');
    await check('金额预览', await state('amountPreview'), '¥150.63');
    await act('save', {}, null, 200);
    await check('增加课时', await state('dayTotal'), '¥350.63');
    await check('开始时间顺序和时长', (await state('sessions'))[0].timeText, '14:30-15:45 · 1.25小时');
    await shot('课时');
    await back('calendar');
    await check('日历保留小数', (await state('cells')).find((x) => x.date === today).income, '350.63');
    await shot('家教');
    await act('goStats'); await ready('stats'); await act('onRangeTap', { idx: 2 });
    await check('本周统计', (await state('hero')).incomeText, '¥350.63');
    await m.evaluate(() => {
      getApp().canvasReport = {};
      const page = getCurrentPages().slice(-1)[0];
      ['trendChart', 'subjectChart', 'studentChart', 'weekdayChart'].forEach((id) =>
        wx.createSelectorQuery().in(page).select('#' + id).fields({ node: true, size: true }).exec((res) => {
          const canvas = res[0].node;
          const ctx = canvas.getContext('2d');
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let visible = 0;
          for (let i = 3; i < data.length; i += 4) if (data[i] > 0) visible++;
          getApp().canvasReport[id] = { w: canvas.width, h: canvas.height, visible };
        })
      );
    });
    await wait(700);
    const report = await m.evaluate(() => getApp().canvasReport);
    console.log(report);
    await check('四张图表都有可见像素', Object.values(report).filter((r) => r.visible > 100).length, 4);
    await back('calendar');
    await tab('training');
    await check('空白训练首页', (await state('items')).length, 0);
    await check('无训练初始状态', (await state('summary')).done, 0);
    await shot('训练空白');
    await act('showPoster'); await ready('poster');
    await check('当天无记录不生成海报',await state('empty'),true);
    await back('training');
    await act('showGuides'); await ready('guides');
    await act('input',{},'杠铃卧推');
    await act('open',{id:'bench'}); await ready('guide');
    await check('卧推教学三步', (await state('steps')).length,3);
    await shot('动作详解');
    await back('guides'); await back('training');
    await act('pickDay',{date:before});
    await check('训练点选前一天',await state('date'),before);
    await tab('meals'); await act('pickDay',{date:before});
    await check('饮食点选前一天',await state('date'),before);
    await tab('training');
    await check('切回训练默认今天',await state('date'),today);
    await act('pickDay',{date:before});
    await check('首次使用没有预制计划', await state('quick'), []);
    await act('choosePlan'); await ready('routine');
    await act('nameInput', {}, '胸肩训练');
    await act('addExercise'); await ready('exercise');
    await check('动作库仍可使用', (await state('matches')), 254);
    await check('模板内添加动作按计划模式处理', await state('forPlan'), true);
    await act('toggle', { index: 0 }); await act('toggle', { index: 1 });
    await act('review');
    await act('adjustCount', { row:0, step:1 });
    await check('复查逐项调组数', (await state('list')).map((x) => x.count), [5,4]);
    await act('adjustCount', { row:0, step:-1 });
    await act('submit'); await ready('routine');
    await check('多选动作加入个人模板', (await state('items')).length, 2);
    await act('save'); await ready('training');
    await check('新建后直接回到训练页', (await state('quick'))[0].name, '胸肩训练');
    await act('choosePlan'); await ready('plans');
    await check('个人模板计划组数', (await state('plans'))[0].total, 8);
    await act('apply', { i: 0 }); await ready('training');
    await check('套用时不计已完成', (await state('summary')).done, 0);
    await check('计划日期保持不变', await state('date'), before);
    await act('onSetInput', { i: 0, j: 0, field: 'weight' }, '32.5');
    await act('onSetInput', { i: 0, j: 0, field: 'reps' }, '12');
    await act('fillSets', { i: 0 });
    await m.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0];
      getApp().motion = [];
      page.toggleSet({ currentTarget: { dataset: { i: 0, j: 0 } } });
      for (const ms of [0, 60, 140, 240, 480]) {
        setTimeout(() => {
          const q = wx.createSelectorQuery().in(page);
          q.select('.fill').fields({ size: true, computedStyle: ['transition-duration'] });
          q.select('.tick-pop').fields({ computedStyle: ['animation-name'] });
          q.exec(([bar, tick]) => getApp().motion.push({
            width: bar.width, duration: bar['transition-duration'], animation: tick && tick['animation-name'],
          }));
        }, ms);
      }
    });
    await wait(760);
    const motion = await m.evaluate(() => getApp().motion);
    const reduced = motion.length > 0 && motion.every((r) => r.duration === '0s');
    if (!reduced) {
      await check('进度条有中间帧', new Set(motion.map((r) => r.width)).size > 1, true);
      await check('勾选动效已挂载', motion.some((r) => (r.animation || '').includes('check-in')), true);
    }
    await act('toggleSet', { i: 0, j: 1 });
    await check('沿用上组并累计容量', (await state('summary')).volume, 780);
    await check('部位累计', (await state('summary')).body, '胸部 2 组');
    await act('finishExercise', { i: 0 });
    await check('完成整个动作', (await state('summary')).done, 4);
    await check('动作完成反馈', (await state('effect')).exercise, (await state('items'))[0].id);
    await shot('完成动作');
    await act('toggleSet', { i: 0, j: 2 });
    await act('toggleSet', { i: 0, j: 3 });
    await check('勾选可撤销', (await state('summary')).done, 2);
    await act('addSet', { i: 0 });
    await check('追加组沿用数值并清除完成状态',
      (await state('items'))[0].sets.slice(-1).map((s) => [s.weight, s.reps, s.done]), [['32.5','12',false]]);
    await act('saveAsPlan'); await ready('routine');
    await act('nameInput', {}, '胸肩加练'); await act('save'); await ready('training');
    await check('存为模板清除完成状态', (await read('daily:training:templates'))[0].items[0].sets[0].done, false);
    await act('goToday');
    const quick = await state('quick');
    await check('训练首页显示自建模板', quick.map((q) => q.name), ['胸肩加练','胸肩训练']);
    await check('周汇总按本周已完成组计算', await state('weekSets'), new Date().getDay() === 1 ? 0 : 2);
    await act('choosePlan'); await ready('plans');
    await act('moveFirst', { id: quick[1].id });
    await check('调整个人模板顺序', (await state('plans'))[0].id, quick[1].id);
    await shot('我的模板');
    await back('training');
    await check('首页顺序同步', (await state('quick'))[0].name, '胸肩训练');
    await shot('个人训练');
    await act('startPlan', { id: quick[1].id });
    await check('空白模板仅预填上次已完成的组', (await state('items'))[0].sets.map((s) => s.weight), ['32.5','32.5','','']);
    await check('套用后不篡改模板', (await read('daily:training:templates'))[0].items[0].sets[0].weight, '');
    await act('onSetInput', { i: 0, j: 0, field: 'weight' }, '35');
    await act('onSetInput', { i: 0, j: 0, field: 'reps' }, '10');
    await act('toggleSet', { i: 0, j: 0 });
    await check('修改记忆数值后勾选', (await state('summary')).volume, 350);
    await act('fillSets', { i: 0 });
    await shot('训练');
    await m.evaluate(() => {
      const page = getCurrentPages().slice(-1)[0];
      const q = wx.createSelectorQuery().in(page);
      q.selectAll('.set-input').boundingClientRect();
      q.selectAll('.tick-box').boundingClientRect();
      q.exec(([fields, ticks]) => {
        getApp().layout = { first: fields[0], fields, ticks };
      });
    });
    await until(() => m.evaluate(() => !!getApp().layout), '读取训练控件位置');
    const boxes = await m.evaluate(() => getApp().layout);
    await check('首组重量输入框在首屏可见', boxes.first.top >= 0 && boxes.first.bottom <= device.windowHeight, true);
    await check('输入和完成控件无横向溢出', boxes.fields.concat(boxes.ticks).every((r) => r.left >= 0 && r.right <= width + 1), true);
    await act('addExercise'); await ready('exercise');
    await check('最近动作位于首位', (await state('list'))[0].name, '杠铃卧推');
    await shot('动作库');
    await act('custom'); await input('name', '支撑练习'); await input('count', '2');
    await act('pick', { field: 'unit', value: '秒' });
    await act('pick', { field: 'part', value: '核心' }); await input('reps', '45');
    await act('submit'); await ready('training');
    await check('自定义计时动作', (await state('items'))[2].sets[1].reps, '45');
    await check('动作已独立入库', (await read('daily:training:library'))[0].name, '支撑练习');
    await act('addExercise'); await ready('exercise');
    await act('choosePart', { part:'自建' });
    await check('未完成时可从自建动作查找', (await state('list'))[0].name, '支撑练习');
    await back('training');
    await act('onSetFocus',{ i:0, j:0, field:'weight' });
    await check('历史重量提示', (await state('assist')).options[0].value,'32.5');
    await act('hideOptions');
    await act('toggleSet', { i: 2, j: 0 });
    await act('showHistory'); await ready('history');
    await check('历史列表日期', (await state('days')).map((d) => d.date), [today, before]);
    await act('select', { date: before }); await ready('training');
    await check('历史定位且另一日修改不影响原日', (await state('summary')).volume, 780);
    await act('goToday');
    await check('回到今天保留打勾', (await state('summary')).done, 2);
    await act('progress', { i:2 }); await ready('progress');
    await check('点训练动作进入对应计时趋势', [await state('name'),await state('suffix'),(await state('current')).value], ['支撑练习','秒',45]);
    await back('training');
    await tab('meals');
    await check('默认早中晚和加餐', (await state('groups')).length, 4);
    await act('templates'); await ready('meal-templates');
    await act('edit'); await ready('meal-edit');
    await input('templateName', '工作日早餐'); await input('food', '燕麦、牛奶、煮鸡蛋');
    await input('carb', '42.5'); await input('fat', '13'); await input('protein', '22');
    await act('save'); await ready('meal-templates');
    const template = (await state('templates'))[0];
    await check('提前建餐食模板', template.name, '工作日早餐');
    await act('use', { id: template.id }); await ready('meal-edit'); await input('fat', '12.8');
    await shot('餐食录入');
    await act('save'); await ready('meals');
    await check('使用模板可修改但原模板不变', (await read('daily:meals:templates'))[0].fat, '13');
    await act('edit', { index: 1 }); await ready('meal-edit');
    await input('food', '米饭、鸡腿、蔬菜'); await input('carb', '68.7'); await input('fat', '15'); await input('protein', '32');
    await act('toggleCopy', {}, true); await act('save'); await ready('meals');
    await check('记餐同时存模板', (await read('daily:meals:templates')).length, 2);
    await check('全天克数合计', (await state('values')).map((v) => v.value), ['111.2','54','27.8']);
    await shot('饮食');
    await act('edit', { index: 1 }); await ready('meal-edit'); await input('food', '水果'); await input('fat', '0');
    await act('save'); await ready('meals');
    await check('同餐多条合并为一个餐次', await state('mealCount'), 2);
    await check('部分克数未填需标注', await state('partial'), true);
    const fruit = (await state('groups'))[1].items[1];
    await act('edit', { index: 1, id: fruit.id }); await ready('meal-edit');
    await input('protein', '0.5'); await input('carb', '10.1'); await act('save'); await ready('meals');
    await check('补齐克数后的统计', (await state('values')).map((v) => v.value), ['121.3','54.5','27.8']);
    await check('零克为有效值', await state('partial'), false);
    await act('showHistory'); await ready('history');
    await check('饮食历史', (await state('days')).length, 1);
    await back('meals');
    await act('jumpWeek', { days: -7 }); await check('跨周空白', await state('mealCount'), 0);
    await act('goToday'); await check('回到今天', await state('mealCount'), 2);
    // 测试确认和取消均使用隔离工程中的 wx.showModal 桩，绝不操作真实账本。
    const tomorrow = F.toDateStr(F.addDays(new Date(), 1));
    await act('pickDay', { date: tomorrow });
    await check('空白餐次可复用上次', (await state('groups'))[1].canRepeat, true);
    await m.mockWxMethod('showModal', { confirm: false, cancel: true });
    try {
      await act('repeat', { index: 1 }, null, 250);
      await check('取消整餐复用不记入', await state('mealCount'), 0);
      await m.mockWxMethod('showModal', { confirm: true, cancel: false });
      await act('repeat', { index: 1 }, null, 300);
      await check('整餐复用保留两条食物', (await state('groups'))[1].items.length, 2);
      await check('整餐复用生成独立记录', (await state('groups'))[1].items[1].id !== fruit.id, true);
      await check('整餐营养合计', (await state('values')).map((v) => v.value), ['78.8','32.5','15']);
      await check('已有记录不再整餐追加', (await state('groups'))[1].canRepeat, false);
    } finally { await m.restoreWxMethod('showModal'); }
    await act('edit', { index: 2 }); await ready('meal-edit');
    await input('food', '蔬菜'); await input('carb', '6.2');
    await act('save', { more: true });
    await check('保存并再记保留晚餐并清空表单', [await state('slot'),await state('food'),await state('carb')], ['晚餐','','']);
    await input('food', '牛奶'); await input('protein', '8');
    await act('save'); await ready('meals');
    await check('连续记餐每条只记一次', (await state('groups'))[2].items.length, 2);
    await act('edit', { index:1 }); await ready('meal-edit');
    await act('shelf',{id:'previous'});
    await check('前一天同餐含今天复用过的记录', (await state('suggestions')).length, 2);
    await act('shelf',{id:'frequent'});
    await check('常吃按餐次统计', (await state('suggestions')).map((x) => x.frequency), [2,2]);
    await shot('常吃');
    await back('meals');
    await act('goToday');
    await check('复用不修改原日饮食', (await state('values')).map((v) => v.value), ['121.3','54.5','27.8']);
    await act('goals'); await ready('goals');
    for (const [key,value] of [['carb','200'],['protein','100'],['fat','60']]) await act('input',{key},value);
    await act('save'); await ready('meals');
    await check('三项目标热量', await state('targetKcal'), '1740');
    const protein = (await state('values'))[1];
    await check('摄入和目标保留，未达目标时不显示差额', [protein.value,protein.target,protein.status],['54.5','100','']);
    await act('edit', { index: 3 }); await ready('meal-edit');
    await input('food','水果');
    await check('跨餐次补全匹配', (await state('suggestions'))[0].food, '水果');
    await act('use', { index:0 });
    await check('补全数值保留当前餐次', [await state('slot'),await state('protein')], ['加餐','0.5']);
    await act('save'); await ready('meals');
    await m.evaluate(() => {
      wx.pageScrollTo({scrollTop:0,duration:0});
      const page = getCurrentPages().slice(-1)[0];
      const q = wx.createSelectorQuery().in(page);
      getApp().goalLayout = null;
      q.selectAll('.goal-target').boundingClientRect();
      q.selectAll('.nutri-fill').boundingClientRect();
      q.selectAll('.goal-status').boundingClientRect();
      q.exec(([targets,bars,statuses]) => { getApp().goalLayout = [targets.length,bars.length,statuses.length]; });
    });
    await until(() => m.evaluate(() => !!getApp().goalLayout),'读取目标布局');
    await check('三项目标和进度条可见，差额行已移除',await m.evaluate(() => getApp().goalLayout),[3,3,0]);
    await shot('每日目标');
    await act('showPoster'); await ready('poster');
    await until(async () => !!await state('image'), '生成每日海报');
    const firstImage = await state('image');
    await check('海报选中训练和饮食', [await state('hasTraining'),await state('hasMeals')],[true,true]);
    await shot('每日海报');
    await act('change',{key:'weights'});
    await act('change',{key:'scope',value:1});
    await until(async () => !!await state('image') && (await state('image'))!==firstImage, '重新生成海报');
    await check('训练海报隐藏重量',await state('weights'),false);
    await back('meals');
    await act('showMonth'); await ready('insights');
    await check('饮食跳月历', await state('section'),'meals');
    await check('月历日期定位', await state('date'),today);
    await act('pick',{date:before}); await check('月历点选前一天',await state('date'),before);
    await act('pick',{date:today}); await check('月历点选后一天',await state('date'),today);
    await check('当天饮食汇总', (await state('food')).meals,3);
    await check('当天训练汇总', (await state('workout')).done,2);
    await act('selectMetric',{index:3});
    await check('月历热量目标与日期摄入', [(await state('chart')).goal, (await state('chart')).bars[await state('dayIndex')].value], ['1740',996]);
    await shot('月历饮食');
    await act('selectSection',{ section:'training' });
    await shot('月历训练');
    await check('月历只标首个动作部位', (await state('cells')).find((x) => x.id === today).badge.label,'胸');
    await check('详情仍显示两个部位', (await state('workout')).tags.map((x) => x.label).sort(),['核','胸']);
    await act('progress',{part:'胸部'}); await ready('progress');
    await check('胸部汇总不混合比较动作重量', [await state('group'),await state('metricKey')],[true,'volume']);
    await act('metric',{key:'totalReps'});
    await check('胸部按天统计总次数', (await state('current')).value, 10);
    await back('insights');
    const movement = (await state('exercises')).findIndex((x) => x.name === '杠铃卧推');
    if (today.slice(0,7) === before.slice(0,7)) {
      await check('月内变化与跨月曲线同口径', (await state('exercises'))[movement].change.delta,2.5);
    }
    await act('progress',{index:movement}); await ready('progress');
    const graph = await state('chart');
    await check('卧推按训练日比较最高重量', [graph.count,graph.first.value,graph.last.value,graph.delta],[2,32.5,35,2.5]);
    await shot('动作趋势');
    await m.evaluate(() => {
      const p = getCurrentPages().slice(-1)[0];
      const q = wx.createSelectorQuery().in(p);
      q.select('.plot').boundingClientRect();
      q.select('.stroke').boundingClientRect();
      q.exec(([box, line]) => {
        getApp().lineWidth = line && line.width;
        p.inspect({detail:{x:box.left}});
      });
    });
    await until(async () => (await state('current')).date === before,'点选前次重量');
    await check('趋势连线可见', await m.evaluate(() => getApp().lineWidth > 100), true);
    await act('metric',{key:'volume'});
    await check('切换到容量趋势', (await state('chart')).delta, -430);
    await act('period',{index:3});
    await check('全部历史范围', await state('start'), before);
    await back('insights');
    await act('open',{ kind:'training' }); await ready('training');
    await check('月历回到训练', await state('date'),today);
    await act('progress',{i:0}); await ready('progress');
    await act('openDay',{date:before}); await ready('training');
    await check('趋势明细跳回相应训练日', await state('date'),before);
    await act('goToday');
    await tab('profile');
    await check('三个板块汇总', await state('overview'), { students: 1, sessions: 2, income: '¥350.63', training: 2, meals: 2 });
    await check('移除家教样例入口', await m.evaluate(() => typeof getCurrentPages().slice(-1)[0].loadDemo), 'undefined');
    await shot('我的');
    await act('restore'); await ready('restore');
    const { headers, csv } = require('../miniprogram/utils/export');
    const samples = [
      csv([headers.training,
        ['2020-01-01','腿部','深蹲',1,'40','8','次','是','id_test1'],
        ['2020-01-01','腿部','深蹲',2,'45','4','次','是','id_test1'],
        ['2020-01-01','腿部','深蹲',3,'42.5','12','次','是','id_test1'],
        ['2020-01-01','腿部','深蹲',4,'55','1','次','否','id_test1'],
      ]),
      csv([headers.meals,['2020-01-01','早餐','燕麦,牛奶','40','12','6','250','id_test2']]),
      csv([headers.tutoring,['2020-01-01','学生 A','数学','上午','09:00','10:00','1','100','100','备注','id_test3','id_qa001']]),
    ];
    const tempFiles = await m.evaluate((p, rows) => {
      if (getApp().globalData.qaPrefix !== p) throw Error('非隔离目录');
      const fs = wx.getFileSystemManager();
      return rows.map((text, i) => {
        const name = 'qa-v25-' + Date.now() + '-' + i + '.csv';
        const path = wx.env.USER_DATA_PATH + '/' + name;
        fs.writeFileSync(path, text, 'utf8');
        return { path, name, size:text.length * 3, type:'file' };
      });
    },prefix,samples);
    try {
      await m.mockWxMethod('chooseMessageFile', { tempFiles });
      await act('choose');
      await until(async () => !await state('busy'),'读取沙箱 CSV');
      await check('三文件预览', [await state('added'),await state('error')],[3,'']);
      await shot('导入预览');
      await m.mockWxMethod('showModal',{confirm:false,cancel:true});
      await act('confirm');
      await check('取消导入不写入', (await read('jiajiao:sessions')).length, 2);
      await m.mockWxMethod('showModal',{confirm:true,cancel:false});
      await act('confirm');
      await check('导入三类记录完成', [await state('done'),await state('error')],[true,'']);
      await check('课时关联原有学生', (await read('jiajiao:students')).length, 1);
      await check('课时金额保留', (await read('jiajiao:sessions'))[2].amount,100);
      await check('训练组状态保留', (await read('daily:training:2020-01'))['2020-01-01'][0].sets[0].done,true);
      await check('含逗号食物名保留', (await read('daily:meals:2020-01'))['2020-01-01'][0].food,'燕麦,牛奶');
      await act('reset');
      await act('paste');
      await act('input',{},samples[1]);
      await act('inspect');
      await check('粘贴后识别重复文件', [await state('added'),await state('skipped')],[0,1]);
      const full = await m.evaluate(() => getApp().globalData.qaExport());
      await m.evaluate((p) => {
        if (getApp().globalData.qaPrefix !== p) throw Error('非隔离目录');
        wx.removeStorageSync(p + 'daily:meals:goals');
      },prefix);
      await act('reset'); await act('paste'); await act('input',{},full); await act('inspect');
      await check('完整备份预览', [await state('full'),await state('changed')],[true,true]);
      await shot('完整备份');
      await act('confirm');
      await check('恢复营养目标和全部数据', await m.evaluate(() => getApp().globalData.qaExport()),full);
      await act('undo'); await check('撤销恢复',!!(await read('daily:meals:goals')),false);
      await act('paste'); await act('input',{},full); await act('inspect'); await act('confirm');
    } finally {
      await m.restoreWxMethod('showModal');
      await m.restoreWxMethod('chooseMessageFile');
      await m.evaluate((files) => {
        const fs = wx.getFileSystemManager();
        files.forEach((file) => fs.unlinkSync(file.path));
      },tempFiles);
    }
    await back('profile');
    await check('返回后刷新本机汇总', await state('overview'), { students:1, sessions:3, income:'¥450.63', training:3, meals:3 });
    await tab('training');
    await act('pickDay', { date:'2020-01-01' });
    await check('CSV 恢复训练组次顺序', (await state('items'))[0].sets.map((x) => x.weight),['40','45','42.5','55']);
    await act('progress',{i:0}); await ready('progress');
    await check('40、45、42.5 取最重的 45，忽略未完成的 55', [(await state('current')).value,(await state('current')).detail],[45,'4 次 · 3 组']);
    await tab('profile');
    // 只读取分享回调结果，绝不选择收件人或实际发送。
    for (const name of ['profile', 'training', 'meals', 'insights', 'calendar']) {
      if (name !== 'profile') await tab(name);
      const payload = await m.evaluate(() => {
        const page = getCurrentPages().slice(-1)[0];
        return [page.onShareAppMessage({ from: 'menu' }), page.onShareTimeline()];
      });
      const title = '个人统计助手 · 记训练、饮食和家教课时';
      await check(name + ' 分享不包含当前记录或页面参数', payload, [
        { title, path: '/pages/training/training', imageUrl: '/images/share-card.jpg' },
        { title, query: 'from=timeline', imageUrl: '/images/share-icon.jpg' },
      ]);
    }
    await check('原始账本仍在', (await read('jiajiao:sessions'))[0].amount, 200);
    if (errors.length) console.error(errors);
    await check('未捕获异常', errors.length, 0);
    await check('仍为隔离工程', await m.evaluate(() => getApp().globalData.qaPrefix), prefix);
    await clearTest();
    await check('已移除本轮隔离测试记录', await m.evaluate((p) => wx.getStorageInfoSync().keys.some((k) => k.startsWith(p)), prefix), false);
    fs.writeFileSync(path.join(out, width + '-验收.json'), JSON.stringify({ model: device.model, width, height: device.windowHeight, date: today, report, motion, pass, screenshots }, null, 2));
    console.log(pass.length + ' checks passed');
  } finally { await m.disconnect(); }
}
const timeout = setTimeout(() => { console.error('微信模拟器超时'); process.exit(1); }, 240000);
test().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => clearTimeout(timeout));
