const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { instance, event, mem, reset } = require('./mini-mock');
const D = require('../miniprogram/utils/diary');
const F = require('../miniprogram/utils/format');
const T = require('../miniprogram/utils/training');
const Report = require('../miniprogram/utils/month-report');
const P = require('../miniprogram/utils/progress');
const E = require('../miniprogram/utils/export');
const CSV = require('../miniprogram/utils/csv-import');
const R = require('../miniprogram/utils/restore');
const Store = require('../miniprogram/utils/store');

const date = '2026-03-01', before = '2026-02-28';
const food = { id:'one', slot:'早餐', food:'牛奶燕麦', grams:'200', carb:'40', protein:'12', fat:'6' };
const exercise = (name = '杠铃卧推', part = '胸部', weight = '45', reps = '8', unit = '次') => {
  const row = T.makeExercise({ name, part, weight, reps, unit }, 1);
  row.sets[0].done = true;
  return row;
};
const workout = () => {
  const row = exercise();
  row.sets.push({ ...T.makeSet({ weight:'70', reps:'5' }), done:false });
  return row;
};
const oldMeals = '日期,餐次,食物,碳水(g),脂肪(g),蛋白质(g)\r\n';
const oldMeal = '2026-03-01,早餐,鸡蛋,,5,6';
const oldGym = E.headers.training.slice(0, 8).join(',') + '\n';
const oldClass = E.headers.tutoring.slice(0,10).join(',') + '\n';
const lesson = '2026-02-28,学生甲,数学,下午,14:00,15:15,1.25,120.5,150.63,';
const file = (...rows) => E.csv([E.headers.meals, ...rows]);
const meal = [date,'早餐','牛奶燕麦','40','12','6','200','id_one'];
beforeEach(reset);

test('月历只标第一个动作部位，详情保留其他部位、饮食和计划', () => {
  const rows = [exercise(),exercise('深蹲','腿部'),exercise('推肩','肩部'),exercise('侧平举','肩部'),exercise('划船','背部')];
  const plan = T.copyPlan([exercise()]);
  D.saveDay('training', date, rows.concat(plan));
  D.saveDay('training', '2026-03-02', plan);
  D.saveDay('meals',date,[food]);
  const training = Report.trainingReport(D.month('training',date));
  const meals = Report.mealsReport(D.month('meals', date));
  const cells = Report.cells(date, training, meals).filter((x) => x.day);
  assert.deepEqual(cells[0].badge, { label:'胸', tone:'chest', part:'胸部' });
  assert.equal(cells[0].ate,true);
  assert.deepEqual(training.daily[0].tags.map((x) => x.label), ['肩','胸','腿','背']);
  assert.equal(cells[1].planned,true);
  assert.equal(cells[1].trained,false);
  assert.equal(cells[1].badge.label,'胸');
  assert.deepEqual(Report.cells(date, null, meals).find((x) => x.day).badge,null);
});

test('同动作按日取最大重量，同重取次数较多的组，区分计时、部位与未完成计划', () => {
  const row = workout();
  D.saveDay('training', before, [exercise('杠铃卧推','胸部','42.5')]);
  D.saveDay('training', date, [
    row,exercise('杠铃卧推','胸部','45','9'),exercise('杠铃卧推','肩部','90'),
    exercise('杠铃卧推','胸部','','35','秒'), exercise('俯卧撑','胸部','','12'),
  ]);
  D.saveDay('training', '2026-03-02', [exercise('杠铃卧推','胸部','100')]);
  const list = P.collect(date);
  const bench = list.find((x) => x.key === T.keyOf(row));
  assert.equal(bench.primary,'weight');
  const { chart, points } = P.series(bench,'weight','');
  assert.deepEqual([chart.first.value, chart.last.value, chart.delta,chart.change],[42.5,45,2.5,'+2.5']);
  assert.equal(points[1].detail,'9 次 · 2 组');
  assert.equal(P.series(bench,'weight',date).chart.count,1);
  assert.equal(P.series(bench,'weight','2026-04-01').chart,null);
  const group = list.find((x) => x.key === '胸部');
  assert.deepEqual(group.metrics.map((m) => m.key),['volume','totalReps','sets']);
  assert.deepEqual(group.metrics.map((m) => P.series(group,m.key,date).chart.last.value),[765,29,4]);
  assert.equal(list.find((r) => r.unit === '秒').primary,'reps');
  assert.equal(list.find((r) => r.name === '俯卧撑').primary,'reps');
});

test('趋势正确标示上升、下降、持平、空白、零负重和日期跨度', () => {
  const row = { days:[20,20,15,null,0].map((weight,i) => ({ date:'2026-02-0' + (i+1), sets:1, weight })) };
  const { chart, points } = P.series(row,'weight','');
  assert.deepEqual(points.map((x) => x.change),['起点','持平','-5','-15']);
  assert.deepEqual(points.map((x) => x.x),[0,25,50,100]);
  assert.equal(chart.change,'-20');
  assert.equal(chart.steps[0].angle,0);
  assert.equal(P.series(row,'weight','2026-02-04').chart.first.x,50);
  assert.ok(P.series(row,'weight','2026-02-04').chart.top > 0);
  assert.equal(P.endOfPeriod(before,date),before);
  assert.equal(P.endOfPeriod('2026-03-28',date),date);
  assert.equal(P.rangeStart('2024-08-31',2),'2024-03-01');
  assert.equal(P.rangeStart('2024-03-01',1),'2023-12-03');
});

test('多年曲线控制点数但不遗失极值、首尾和逐日详情', () => {
  const days = Array.from({ length:1500 },(_,i) => ({
    date:F.toDateStr(F.addDays(new Date(2017,0,1),i)), sets:3, weight:i === 877 ? 150 : i === 879 ? 1 : 60,
  }));
  const { chart, points } = P.series({ days },'weight','');
  assert.equal(chart.count,1500);
  assert.ok(chart.steps.length <= 114);
  for (const i of [0,877,879,1499]) assert.ok(chart.steps.some((s) => s.date === points[i].date));
  assert.ok(chart.steps.every((s) => s.y >= 0 && s.y <= 100 && s.x >= 0 && s.x <= 100));
  assert.deepEqual([chart.high,chart.low],[150,1]);
});

test('趋势选择器可查名称、切到部位、翻页和切时间范围，缺少历史有空态', () => {
  assert.equal(instance('progress',{date}).data.loaded,true);
  for (let i = 1; i <= 24; i++) D.saveDay('training','2026-02-' + F.pad2(i),[exercise(),exercise('哑铃推肩','肩部')]);
  const p = instance('progress',{date,all:'1'});
  assert.equal(p.data.points.length,12);
  p.more();
  assert.equal(p.data.points.length,24);
  p.toggle(); p.search(event({},'推肩'));
  assert.deepEqual(p.data.list.map((x) => x.name),['哑铃推肩']);
  p.select(event({index:p.data.list[0].index}));
  p.period(event({index:0}));
  assert.equal(p.data.chart,null);
  p.period(event({index:3}));
  p.metric(event({key:'sets'}));
  assert.equal(p.data.chart.last.value,1);
  p.select(event({index:p.data.groups[0].index}));
  assert.equal(p.data.group,true);
  let onFocus;
  p.getOpenerEventChannel = () => ({ on:(_,fn) => { onFocus = fn; } });
  p.onLoad({ date });
  onFocus('unknown','新动作');
  assert.equal(p.data.unmatched,true);
  assert.equal(p.data.chart,null);
  p.choose(0);
  assert.equal(p.data.unmatched,false);
});

test('前一天跨月只推荐同餐；常吃合并同名份量，输入仍能选具体份量，重开不丢', () => {
  const save = (d, rows) => D.saveDay('meals', d, rows);
  save('2025-12-31',[{...food, id:'a'},{...food,id:'b',food:'南瓜籽'}]);
  save('2026-02-20',[{...food,id:'c'}]);
  save(before,[{...food,id:'d',grams:'100',carb:'20'}, {...food,id:'e',food:'酸奶'}, {...food,id:'f',slot:'晚餐',food:'鱼肉'}]);
  save(date,[{...food,id:'g',food:'酸奶'}]);
  save('2026-03-02',[{...food,id:'future',food:'未来'}]);
  const p = instance('meal-edit',{date});
  p.shelf(event({id:'previous'}));
  assert.deepEqual(p.data.suggestions.map((x) => x.food).sort(),['牛奶燕麦','酸奶']);
  p.shelf(event({id:'frequent'}));
  assert.deepEqual(p.data.suggestions.map((x) => [x.frequency,x.grams]),[[3,'200'],[2,'200']]);
  p.input(event({field:'food'},'燕麦'));
  assert.deepEqual(p.data.suggestions.map((x) => x.grams),['100','200']);
  p.use(event({index:0}));
  assert.equal(p.data.carb,'20');
  p.input(event({field:'grams'},'50'));
  assert.equal(p.data.carb,'10');
  D.clearHistoryCache();
  const next = instance('meal-edit',{date});
  next.shelf(event({id:'frequent'}));
  assert.equal(next.data.suggestions[0].frequency,3);
  next.selectSlot(event({slot:'晚餐'}));
  next.shelf(event({id:'previous'}));
  assert.deepEqual(next.data.suggestions.map((x) => x.food),['鱼肉']);
  next.input(event({field:'food'},'未来'));
  assert.equal(next.data.matchCount,0);
});

test('常吃列表可继续加载，查找不再读盘，初次使用无模拟样本', () => {
  assert.deepEqual(instance('meal-edit',{date}).data.suggestions,[]);
  D.saveDay('meals',before, Array.from({length:26},(_,i) => ({...food,id:'g'+i,food:'配菜'+i})));
  const p = instance('meal-edit',{date});
  wx.getStorageSync = () => { throw new Error('不应读盘'); };
  p.input(event({field:'food'},'配菜'));
  assert.equal(p.data.matchCount,26);
  p.expand(); assert.equal(p.data.suggestions.length,12);
  p.more(); assert.equal(p.data.suggestions.length,24);
  p.more(); assert.equal(p.data.suggestions.length,26);
  p.expand(); assert.equal(p.data.suggestions.length,2);
});

test('饮食卡按餐显示热量，缺项不估算，零克与未知分开', () => {
  D.saveDay('meals',date,[food,{...food,id:'z',fat:'0',slot:'晚餐'},{...food,id:'y',protein:'',slot:'午餐'}]);
  const p = instance('meals');
  p.changeDay(date);
  assert.equal(p.data.kcal,'');
  assert.deepEqual(p.data.groups.map((g) => g.kcal),['262','','208','']);
  assert.deepEqual(p.data.groups[1].items[0].macros.map((x) => x.value),['40','—','6']);
  assert.equal(p.data.groups[2].items[0].macros[2].value,'0');
});

test('三份 CSV 导出到新设备再导出逐字相同，同名学生按编号区分，重复导回不写盘', async () => {
  const row = workout();
  D.saveDay('training',date,[row, exercise(),exercise('支撑','核心','','1.25','分钟')]);
  D.saveDay('training',before,[exercise('弯举','手臂','0')]);
  D.saveDay('meals',date,[food, {...food,food:'=1+2,"餐"\n燕麦',id:'two',fat:'0',protein:''}]);
  for (let i = 0; i < 2; i++) {
    await Store.addSession({ studentId:'s'+i, studentName:'王同学', subject:'数学', date, hours:1.25,
      feePerHour:120.5, startTime:i ? '23:30' : '', note:i ? "'-1" : '  +1\r\n"问,答"' });
  }
  const files = async () => [E.csv(E.diary('training')),E.csv(E.diary('meals')),E.csv(E.tutoring(await Store.getSessions()))];
  const output = await files();
  reset();
  const plan = R.preview(output);
  assert.equal(mem.size,0);
  assert.equal(plan.added,8);
  assert.equal(plan.summaries[0].sets,5);
  assert.equal(plan.summaries[2].students,2);
  R.apply(plan);
  assert.deepEqual(await files(),output);
  const students = await Store.getStudents();
  assert.deepEqual(students.map((x) => x.id),['s0','s1']);
  assert.equal(students[0].address,'');
  assert.equal(students[0].feePerHour,120.5);
  assert.equal(D.day('training',date)[0].id,row.id);
  const again = R.preview(output);
  assert.deepEqual([again.added,again.skipped,again.conflicts],[0,8,0]);
  assert.throws(() => R.apply(again),/没有/);
});

test('旧版列按名称识别，重复内容保留次数，已有相同记录不重复追加', () => {
  const csv = oldMeals + [oldMeal,oldMeal].join('\r\n');
  const first = R.preview([csv]);
  assert.equal(first.summaries[0].legacy,true);
  R.apply(first);
  const [a,b] = D.day('meals',date);
  assert.deepEqual([a.protein,a.fat,a.carb,a.grams],['6','5','',undefined]);
  assert.notEqual(a.id,b.id);
  assert.equal(R.preview([csv]).added,0);
  D.saveDay('meals',date,[a]);
  assert.equal(R.preview([csv]).added,1);
  const prev = '日期,餐次,食物,碳水(g),蛋白质(g),脂肪(g),食物重量(g)\n2026-02-28,早餐,牛奶,0,2,3,200';
  R.apply(R.preview([prev]));
  assert.equal(D.day('meals',before)[0].grams,'200');
});

test('旧训练分组和相同动作分开，旧课时可没有开始时间，重复导入不产生新学生', async () => {
  const first = '2026-03-01,胸部,飞鸟,1,7.5,12,次,是';
  const second = '2026-03-01,胸部,飞鸟,2,,,次,否';
  const data = [oldGym+[first,second,first,second].join('\n'), oldClass + lesson + '\n2026-03-01,学生甲,数学,晚上,,,1,200,200,'];
  R.apply(R.preview(data));
  assert.deepEqual(D.day('training',date).map((x) => x.sets.map((s) => s.done)),[[true,false],[true,false]]);
  assert.equal((await Store.getStudents()).length,1);
  assert.equal((await Store.getStudents())[0].feePerHour,200);
  assert.equal((await Store.getSessions())[1].startTime,'');
  assert.equal(R.preview(data).skipped,4);
});

test('同编号冲突保留本机，更换导入预览后能识别旧缓存，原有模板和学生资料不受影响', async () => {
  D.saveDay('meals',date,[{...food,food:'本机修改'}]);
  D.saveTemplate('meals',{...food,id:'',name:'模板'});
  const templates = D.templates('meals');
  const p = instance('meal-edit',{date});
  assert.ok(p.entries.every((x) => x.food !== '南瓜籽'));
  const student = await Store.addStudent({name:'学生甲',subject:'数学',address:'本机地址'});
  const plan = R.preview([file(meal,[before,'早餐','南瓜籽','10','1','9','50','id_y']),oldClass+lesson]);
  assert.deepEqual([plan.added,plan.conflicts],[2,1]);
  R.apply(plan);
  assert.ok(instance('meal-edit',{date}).entries.some((x) => x.food === '南瓜籽'));
  assert.equal(D.day('meals',date)[0].food,'本机修改');
  assert.deepEqual(D.templates('meals'),templates);
  assert.deepEqual(await Store.getStudents(),[student]);
});

test('拒绝重复文件、非法表头、坏引号和超长、非法日期、组序、编号、金额与时间', () => {
  const good = file(meal);
  assert.throws(() => R.preview([good,good]), /文件 2.*重复/);
  const malformed = [
    '日期,课时\n2026-01-01,2', oldMeals, oldMeals.replace('脂肪','蛋白质')+oldMeal,
    oldMeals+'2026-03-01,早餐,"牛奶,,5,6', oldMeals+oldMeal.replace('鸡蛋','"鸡"蛋'),
    oldMeals+oldMeal.replace('鸡蛋','鸡"蛋'), oldMeals+oldMeal.replace('鸡蛋','茶'.repeat(301)),
    oldMeals+oldMeal.replace('03-01','02-29'), oldMeals+oldMeal.replace('早餐','早饭'),
    oldMeals+oldMeal.replace(',,',',-5,'), oldMeals+oldMeal+',',
    file(meal,meal), good.replace('id_one','../a'), good.replace('200','0'),
    oldGym+'2026-03-01,胸部,飞鸟,2,7.5,12,次,是',
    oldGym+'2026-03-01,胸部,飞鸟,1,7.5,12.5,次,是',
    oldGym+'2026-03-01,胸部,飞鸟,1,7.5,12,次,是\n2026-03-01,腿部,深蹲,2,7.5,12,次,是',
    oldClass+lesson.replace('150.63','150.62'),oldClass+lesson.replace('15:15','15:16'),
    oldClass+lesson.replace('14:00','26:00'), oldClass+lesson.replace('1.25','-1.25'),
  ];
  for (const input of malformed) assert.throws(() => CSV.decode(input), /行|记录/,input);
  assert.throws(() => R.preview([good,oldClass+lesson.replace('15:15','15:16')]),/文件 2.*第 2 行/);
  assert.equal(mem.size,0);
});

test('保护公式前缀和原单引号，换行与表情均可无损导回', () => {
  for (const value of ["'原文","'=1","''=1",'+蔬菜','@水果','-123','=SUM(1,2)','粥🥣\n豆腐','酸奶\r\n麦片','"鸡蛋","牛奶"']) {
    const data = file([date,'午餐',value,'1','','0','','id_one']);
    if (/^[=+@-]/.test(value)) assert.ok(data.includes("'" + value));
    assert.equal(CSV.decode(data).records[0].row.food,value);
  }
});

test('用户预览后本机发生变化时拒绝写入；任一月份写入失败时恢复既有数据并删除新键', () => {
  D.saveDay('meals',before,[{...food,id:'other'}]);
  const both = file([before,'晚餐','南瓜籽','12','','','','id_x'],meal);
  const plan = R.preview([both]);
  D.saveDay('meals',before,[{...food,food:'预览后新内容'}]);
  assert.throws(() => R.apply(plan),/本机数据已变化/);
  assert.equal(D.day('meals',date).length,0);
  const next = R.preview([both,oldClass+lesson]);
  const old = structuredClone(mem);
  const write = wx.setStorageSync;
  wx.setStorageSync = (key,v) => {
    if (key === Store.KEYS.SESSIONS) throw Error('quota');
    write(key,v);
  };
  assert.throws(() => R.apply(next),/原数据已保留/);
  assert.deepEqual(mem,old);
});

test('旧课时无法区分同名学生时不猜测；错误的本机存储不被重置', async () => {
  for (let i=0; i<2; i++) await Store.addStudent({name:'学生甲',subject:'数学'});
  assert.throws(() => R.preview([oldClass+lesson]),/同名同科/);
  assert.deepEqual(await Store.getSessions(),[]);
  const key = D.monthKey('meals',date);
  mem.set(key,'invalid');
  assert.throws(() => R.preview([file(meal)]),/异常/);
  assert.equal(mem.get(key),'invalid');
});

test('原生选文件取消、读取失败、超限和手动粘贴，取消确认不入账，连点只记一次', async () => {
  const p = instance('restore');
  p.choose();
  assert.equal(p.data.pasting,true);
  wx.getFileSystemManager = () => ({ readFile: o => o.fail() });
  wx.chooseMessageFile = (o) => o.fail({errMsg:'chooseMessageFile:fail cancel'});
  p.choose();
  assert.equal(p.data.busy,false);
  assert.equal(p.data.error,'');
  const mock = { name:'test.CSV',path:'mock',size:100 };
  await p.loadFiles([{...mock,size:require('../miniprogram/utils/backup').maxBytes+1}]);
  assert.match(p.data.error,/超过/);
  await p.loadFiles([mock]);
  assert.match(p.data.error,/读取失败/);
  assert.equal(mem.size,0);
  p.paste(); p.input(event({},file(meal))); p.inspect();
  assert.equal(p.data.added,1);
  let modal;
  wx.showModal = (o) => { modal = o; };
  p.confirm();
  modal.success({confirm:false}); modal.complete();
  assert.equal(mem.size,0);
  p.confirm(); p.confirm();
  modal.success({confirm:true}); modal.complete();
  p.confirm();
  assert.equal(p.data.done,true);
  assert.equal(D.day('meals',date).length,1);
});

test('月内快捷变化和曲线一致，首日多组取最重，未填重量与未勾选计划都不能充当零', () => {
  D.saveDay('training','2026-02-01',[exercise('卧推','胸部','35'),exercise('卧推','胸部','42.5')]);
  D.saveDay('training','2026-02-10',[exercise('卧推','胸部','50')]);
  D.saveDay('training','2026-02-23',[exercise('卧推','胸部','40')]);
  D.saveDay('training','2026-02-24',[exercise('卧推','胸部',''),...T.copyPlan([exercise('卧推','胸部','65')])]);
  const summary = Report.trainingReport(D.month('training',before));
  const result = summary.exercises[0];
  const chart = P.series(P.collect(before)[0],'weight','').chart;
  assert.deepEqual(result.change,{first:42.5,last:40,delta:-2.5,label:'-2.5 kg'});
  assert.equal(result.change.delta, chart.delta);
  assert.equal(result.result,'50 kg × 8 次');
});

test('月均热量和目标线只在三项数据完整时统计，明确为 0 的日期可参与', () => {
  const N = require('../miniprogram/utils/nutrition');
  N.saveGoals({carb:'200',protein:'100',fat:'60'});
  D.saveDay('meals',date,[food]);
  D.saveDay('meals','2026-03-02',[{...food,protein:''}]);
  D.saveDay('meals','2026-03-03',[{...food,carb:'0',fat:'0',protein:'0'}]);
  const p = instance('insights');
  p.refresh(date,'meals');
  p.selectMetric(event({index:3}));
  assert.equal(p.data.averageKcal,'131');
  assert.equal(p.data.unit,'千卡');
  assert.equal(p.data.chart.goal,'1740');
  assert.equal(p.data.chart.bars[0].value,262);
  assert.equal(p.data.chart.bars[1].known,false);
  assert.equal(p.data.chart.bars[2].value,0);
  p.pick(event({date:'2026-03-03'}));
  assert.equal(p.data.dayIndex,2);
  p.refresh('2026-04-01','meals');
  assert.equal(p.data.averageKcal,'');
  assert.equal(p.data.chart,null);
});

test('重量趋势只认当天最重的已完成组，较轻的末组、次数与未练组不会抬高或拉低曲线', () => {
  const row = exercise('史密斯推肩','肩部','40','10');
  row.sets.push(
    { id:'heavy', weight:'45', reps:'4', done:true },
    { id:'last', weight:'42.5', reps:'15', done:true },
    { id:'plan', weight:'55', reps:'1', done:false },
  );
  D.saveDay('training',before,[exercise('史密斯推肩','肩部','37.5','12')]);
  D.saveDay('training',date,[row,exercise('史密斯推肩','肩部','35','20')]);
  const trend = P.series(P.collect(date)[0], 'weight','');
  assert.deepEqual(trend.points.map((x) => x.value),[37.5,45]);
  assert.equal(trend.chart.delta,7.5);
  assert.equal(trend.chart.last.detail,'4 次 · 4 组');
});

test('计时动作有负重也能看最重组，时长不会参与重量乘次数计算', () => {
  const carry = (w,s) => exercise('农夫行走','全身',w,s,'秒');
  D.saveDay('training','2026-02-17',[carry('15','40')]);
  D.saveDay('training',before,[carry('25','20'),carry('20','30')]);
  const row = P.collect(before)[0];
  assert.equal(row.primary,'weight');
  assert.equal(P.series(row,'weight','').chart.last.detail,'20 秒 · 2 组');
  assert.equal(P.series(row,'reps','').chart.last.value,30);
  assert.equal(P.series(row,'volume','').chart,null);
  assert.equal(Report.trainingReport(D.month('training',before)).exercises[0].change.delta,10);
});
