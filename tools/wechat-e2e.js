// 微信模拟器流程测试。只针对 stage-wechat.js 生成的隔离目录，禁止直接在正式工程运行。
const automator = require('miniprogram-automator');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { prefix } = require('./stage-wechat');
const F = require('../miniprogram/utils/format');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const out = path.resolve(__dirname, '../docs/模拟器验收');
fs.mkdirSync(out, { recursive: true });

async function test() {
  const m = await automator.connect({ wsEndpoint: 'ws://127.0.0.1:9531' });
  const errors = [];
  const pass = [];
  const screenshots = [];
  const device = await m.systemInfo();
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
    await wait(1000);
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
    await wait(1000);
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
      id: 'qa001', name: '示例学生', subject: '数学', classTime: '周日 14:30',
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
    await check('无训练初始状态', (await state('summary')).done, 0);
    await shot('训练空白');
    await act('choosePlan'); await ready('plans');
    await check('三分化', (await state('plans')).length, 3);
    await shot('分化模板');
    await act('apply', { i: 0 }); await ready('training');
    await check('套用时不计已完成', (await state('summary')).done, 0);
    await check('模板计划组数', (await state('summary')).total, 12);
    await act('onSetInput', { i: 0, j: 0, field: 'weight' }, '32.5');
    await act('onSetInput', { i: 0, j: 0, field: 'reps' }, '12');
    await act('fillSets', { i: 0 });
    await act('toggleSet', { i: 0, j: 0 });
    await act('toggleSet', { i: 0, j: 1 });
    await check('沿用上组并累计容量', (await state('summary')).volume, 780);
    await check('部位累计', (await state('summary')).body, '胸部 2 组');
    await shot('训练');
    await act('addSet', { i: 0 });
    await check('追加组不自动完成', (await state('items'))[0].sets[3].done, false);
    await act('saveAsPlan'); await ready('routine');
    await act('nameInput', {}, '我的推日'); await act('save'); await ready('training');
    await check('存为模板清除完成状态', (await read('daily:training:templates'))[0].items[0].sets[0].done, false);
    await act('pickDay', { date: before }); await act('choosePlan'); await ready('plans');
    await check('我的模板优先', await state('group'), '我的');
    await act('apply', { i: 0 }); await ready('training');
    await check('跨日期复用负重', (await state('items'))[0].sets[0].weight, '32.5');
    await act('addExercise'); await ready('exercise');
    await shot('动作库');
    await act('custom'); await input('name', '支撑练习'); await input('count', '2');
    await act('pick', { field: 'unit', value: '秒' });
    await act('pick', { field: 'part', value: '核心' }); await input('reps', '45');
    await act('submit'); await ready('training');
    await check('自定义计时动作', (await state('items'))[4].sets[1].reps, '45');
    await act('toggleSet', { i: 4, j: 0 });
    await act('showHistory'); await ready('history');
    await check('历史列表日期', (await state('days')).map((d) => d.date), [today, before]);
    await act('select', { date: today }); await ready('training');
    await check('历史定位且另一日修改不影响原日', (await state('summary')).done, 2);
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
    await check('全天克数合计', (await state('values')).map((v) => v.value), ['111.2','27.8','54']);
    await shot('饮食');
    await act('edit', { index: 1 }); await ready('meal-edit'); await input('food', '水果'); await input('fat', '0');
    await act('save'); await ready('meals');
    await check('同餐多条合并为一个餐次', await state('mealCount'), 2);
    await check('部分克数未填需标注', await state('partial'), true);
    const fruit = (await state('groups'))[1].items[1];
    await act('edit', { index: 1, id: fruit.id }); await ready('meal-edit');
    await input('protein', '0.5'); await input('carb', '10.1'); await act('save'); await ready('meals');
    await check('补齐克数后的统计', (await state('values')).map((v) => v.value), ['121.3','27.8','54.5']);
    await check('零克为有效值', await state('partial'), false);
    await act('showHistory'); await ready('history');
    await check('饮食历史', (await state('days')).length, 1);
    await back('meals');
    await act('jumpWeek', { days: -7 }); await check('跨周空白', await state('mealCount'), 0);
    await act('goToday'); await check('回到今天', await state('mealCount'), 2);
    await tab('profile');
    await check('三个板块汇总', await state('overview'), { students: 1, sessions: 2, income: '¥350.63', training: 2, meals: 1 });
    await shot('我的');
    await check('原始账本仍在', (await read('jiajiao:sessions'))[0].amount, 200);
    await check('未捕获异常', errors.length, 0);
    fs.writeFileSync(path.join(out, width + '-验收.json'), JSON.stringify({ model: device.model, width, height: device.windowHeight, date: today, report, pass, screenshots }, null, 2));
    console.log(pass.length + ' checks passed');
  } finally { await m.disconnect(); }
}
const timeout = setTimeout(() => { console.error('微信模拟器超时'); process.exit(1); }, 240000);
test().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => clearTimeout(timeout));
