const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { instance, event, mem, reset } = require('./mini-mock');
const G = require('../miniprogram/utils/guide-index');
const Plans = require('../miniprogram/utils/guide-plans');
const Lessons = require('../miniprogram/utils/lessons/index');
const D = require('../miniprogram/utils/diary');
const T = require('../miniprogram/utils/training');
const B = require('../miniprogram/utils/backup');
const R = require('../miniprogram/utils/restore');

const date = '2024-02-29';
const previous = '2024-02-28';
beforeEach(reset);

function connect() {
  const opened = [], back = [];
  wx.navigateTo = (o) => { opened.push(o); o.complete(); };
  wx.navigateBack = (o={}) => back.push(o.delta || 1);
  return {
    opened,back,
    next(name) {
      const o=opened.at(-1);
      const parsed=new URL(o.url,'https://example.invalid');
      assert.equal(parsed.pathname,'/pages/'+name+'/'+name);
      const p=instance(name,Object.fromEntries(parsed.searchParams.entries()));
      p.getOpenerEventChannel=()=>({emit:(ev,arg)=>o.events[ev](arg)});
      return p;
    },
  };
}

test('每项教学唯一对应库中同名、同部位、同单位的动作，三个步骤完整，浏览不改存储', () => {
  const ids=G.guides.map((row)=>row.id);
  assert.equal(ids.length,123);
  assert.equal(new Set(ids).size,ids.length);
  assert.deepEqual(Object.keys(Lessons).sort(),ids.sort());
  assert.deepEqual([1,2,3].map((stage)=>G.search(stage,0,'').length),[78,30,15]);
  for (const row of G.guides) {
    assert.ok(T.exercises.includes(row.exercise));
    assert.equal(G.guideId(row.exercise),row.id);
    assert.equal(G.guideId({...row.exercise,unit:'不适用'}),'');
    assert.equal(G.guideId({...row.exercise,part:'不同部位'}),'');
    assert.ok(row.parts.every((area)=>G.areas.includes(area)));
    const lesson=Lessons[row.id];
    assert.equal(lesson.length,5);
    assert.ok(lesson.every((line)=>line.trim().length>8 && !/https?:|douyin/.test(line)),row.id);
    const page=instance('guide',{id:row.id});
    assert.equal(page.data.name,row.name);
    assert.equal(page.data.steps.length,3);
    assert.ok(page.data.correction);
    assert.equal(page.data.action,'');
    assert.doesNotMatch(JSON.stringify(page.data),/https?:/);
  }
  assert.equal(instance('guide',{id:'constructor',date:'2024-02-31'}).data.id,'');
  assert.equal(mem.size,0);
});

test('九类精选各 3 到 5 项，搜索覆盖全量，动作别名、多词与阶段筛选互相组合', () => {
  const all=G.selection(0);
  assert.equal(all.length,40);
  assert.equal(new Set(all.map((row)=>row.id)).size,40);
  for (const [i,area] of G.areas.entries()) {
    if (!i) continue;
    const featured=G.selection(i);
    assert.ok(featured.length>=3 && featured.length<=5);
    assert.ok(featured.every((row)=>row.parts.includes(area)));
  }
  const p=instance('guides',{date});
  assert.equal(p.data.list[0].name,'杠铃卧推');
  p.choose(event({field:'area',index:1}));
  assert.equal(p.data.count,5);
  p.toggleAll(); assert.equal(p.data.count,G.search(0,1,'').length);
  assert.ok(p.data.count>5);
  p.choose(event({field:'stage',index:3}));
  assert.ok(p.data.list.every((r)=>r.stage===3));
  p.reset();
  for (const [word,id] of Object.entries({
    夹胸:'crossover', 固定划船:'machineRow', 上斜哑铃:'incline', 反向山羊挺身:'reverseHyper',
    高位下拉做哑铃反向山羊挺身:'reverseHyper', 单腿哑铃抬腿:'dbMarch',
    '绳索 面拉':'facePull', 'RDL 哑铃':'dbRdl', 弓步蹲哑铃推肩:'lungePress',
    '龙门架y举':'cableY', 交替跳跃弓步蹲:'jumpLunge', 坐姿内收肌:'adduction',
    坐姿髋外展:'abduction', 小腿单腿垫脚:'singleCalf', 肩胛骨上回旋:'wallSlide',
    弹力带三头伸直后伸:'elbow', 桡偏能力:'radial', 'tyw':'tyw', '肩内旋':'internal',
    前锯肌:'wallPush', 冈上肌激活:'scaption', 二头放松:'bicepsStretch', 三头激活:'bandPush',
    单腿支撑旋转:'airplane', 青蛙趴:'frog',
  })) {
    p.input(event({},word));
    assert.ok(p.data.list.some((row)=>row.id===id),word);
  }
  p.input(event({},'根本没有这项练习'));
  assert.equal(p.data.count,0);
  p.clear();p.toggleAll();
  for(let i=0;i<12;i++) p.onReachBottom();
  assert.deepEqual(p.data.list.map(x=>x.id),G.guides.map(x=>x.id));
  p.onPageScroll({scrollTop:600});assert.equal(p.data.showTop,true);
  p.onPageScroll({scrollTop:50});assert.equal(p.data.showTop,false);
  assert.equal(mem.size,0);
});

test('四天清单保留指定顺序、组次与下肢参考重量，热身单列，未指定负重留空', () => {
  const expected=[
    ['crossover','bench','incline','dip','curl'],
    ['pullUp','machineRow','seatedRow','pulldown','pushdown'],
    ['press','rearFly','facePull','cableY','reverseHyper'],
    ['dbMarch','lungePress','dbRdl','jumpLunge','adduction','abduction','reverseHyper','singleCalf'],
  ];
  for(const [i, plan] of Plans.plans.entries()) {
    const result=Plans.prepare({planKey:plan.key},[],new Map());
    assert.deepEqual(result.items.map(G.guideId),expected[i]);
    assert.ok(plan.warmup.every((id)=>G.get(id).stage!==1));
    const sets=result.items.flatMap(x=>x.sets);
    assert.equal(sets.length,[18,18,20,32][i]);
    assert.ok(sets.every((s)=>!s.done && !s.weight && s.reps===(i===3?'':'12')));
    assert.equal(new Set(sets.map(s=>s.id)).size,sets.length);
    for(const [n,x] of result.items.entries()) assert.equal(x.sets.length, i<2 && n===0?2:4);
  }
  const lower=Plans.describe(Plans.get('lower'));
  assert.deepEqual(lower.work.filter(x=>x.label).map(x=>x.label),['参考 15 kg','参考 5 kg']);
  assert.equal(mem.size,0);
});
test('从训练日查看上一项下一项，添加当前项至原日期，自动带入历史，不重复落盘', () => {
  const old=T.makeExercise(G.get('bench').exercise,2);
  Object.assign(old.sets[0],{weight:'52.5',reps:'10',done:true});
  D.saveDay('training',previous,[old]);
  const nav=connect();
  const t=instance('training');t.onShow();t.changeDay(date);
  t.showGuides();t.onHide();
  const index=nav.next('guides');
  index.switchTab(event({index:1}));
  index.open(event({id:'crossover'}));
  const page=nav.next('guide');
  assert.equal(page.data.label,'2 × 12');
  page.step(event({step:1}));
  assert.equal(page.data.name,'杠铃卧推');
  assert.equal(page.data.label,'4 × 12');
  page.step(event({step:-1})); page.step(event({step:1}));
  assert.deepEqual(D.day('training',date),[]);
  page.select();page.select();
  assert.deepEqual(nav.back,[2]);
  t.onShow();
  assert.equal(t.data.date,date);
  assert.equal(t.data.items.length,1);
  const x=t.data.items[0];
  assert.equal(x.name,'杠铃卧推');
  assert.equal(x.sets.length,4);
  assert.deepEqual([x.sets[0].weight,x.sets[0].reps,x.sets[0].done],['52.5','12',false]);
  assert.equal(x.sets[1].weight,'');
  assert.deepEqual(D.day('training',previous),[old]);
  assert.equal(t.data.hints[0].guide,'bench');
  t.viewGuide(event({i:0}));
  const info=nav.next('guide');
  assert.equal(info.data.action,'');
  assert.equal(info.data.name,x.name);
});
test('整日加入先确认，保留已完成项、跳过重复，备份恢复逐字相同', () => {
  const existing=T.makeExercise(G.get('bench').exercise,1);
  Object.assign(existing.sets[0],{weight:'20',reps:'6',done:true});
  D.saveDay('training',date,[existing]);
  const nav=connect();
  const t=instance('training'); t.changeDay(date);
  t.showGuides();
  const p=nav.next('guides');
  p.switchTab(event({index:1}));
  let prompt;
  wx.showModal=(o)=>{prompt=o;};
  p.addPlan();
  assert.match(prompt.content,/跳过已添加的 1 项/);
  prompt.success({confirm:false});prompt.complete();
  assert.deepEqual(D.day('training',date),[existing]);
  p.addPlan();prompt.success({confirm:true});prompt.complete();
  assert.deepEqual(nav.back,[1]);
  const items=D.day('training',date);
  assert.equal(items.length,5);
  assert.deepEqual(items[0],existing);
  assert.equal(T.summary(items).done,1);
  const backup=B.exportAll();
  reset();
  R.apply(R.preview([backup]));
  assert.deepEqual(D.day('training',date),items);
  assert.equal(B.exportAll(),backup);
});
test('动作库查看详情时不改变已选顺序，可从教学返回并选中，模板内可读', () => {
  const nav=connect();
  const p=instance('exercise',{ date,plan:'1' });
  p.toggle(event({index:1}));
  p.viewGuide(event({index:0}));
  const detail=nav.next('guide');
  assert.equal(detail.data.action,'选中并返回动作库');
  assert.deepEqual(p.data.selected,[1]);
  detail.select();detail.select();
  assert.deepEqual(p.data.selected,[1,0]);
  assert.deepEqual(nav.back,[1]);
  p.viewGuide(event({index:0}));
  assert.equal(nav.next('guide').data.action,'');
  p.review();
  assert.deepEqual(p.data.list.map((r)=>r.name),['上斜哑铃卧推','杠铃卧推']);
  const routine=instance('routine',{reference:date});
  routine.commit([T.makeExercise(G.get('bench').exercise)]);
  routine.viewGuide(event({i:0}));
  assert.equal(nav.next('guide').data.name,'杠铃卧推');
  assert.equal(mem.size,0);
});

test('教学加入失败可重试，跨日或过期确认不得覆盖训练', (t) => {
  t.mock.method(console,'error',()=>{});
  const nav=connect();
  const home=instance('training');
  home.changeDay(date);home.showGuides();
  const p=nav.next('guides');
  p.open(event({id:'frog'}));
  const detail=nav.next('guide');
  const write=wx.setStorageSync;
  wx.setStorageSync=()=>{ throw Error('quota'); };
  detail.select();
  assert.equal(mem.size,0);
  assert.equal(nav.back.length,0);
  wx.setStorageSync=write;
  detail.select();
  assert.deepEqual(nav.back,[2]);
  assert.equal(D.day('training',date)[0].unit,'秒');
  home.showGuides();
  const schedule=nav.next('guides');
  schedule.switchTab(event({index:1}));
  let modal;
  wx.showModal=(o)=>{modal=o;};
  schedule.addPlan();
  home.changeDay(previous);
  modal.success({confirm:true});modal.complete();
  assert.deepEqual(D.day('training',previous),[]);
  assert.equal(D.day('training',date).length,1);
  schedule.addPlan();
  assert.equal(nav.back.length,1);
});

test('训练、饮食、统计和家教页无滑动换日期事件或旧提示', () => {
  const base=path.resolve(__dirname,'../miniprogram');
  for (const name of ['training','meals','insights','calendar','day-detail']) {
    const dir=path.join(base,'pages',name);
    for(const ext of ['js','wxml']) {
      assert.doesNotMatch(fs.readFileSync(path.join(dir,name+'.'+ext),'utf8'),/swipe|(?:bind|catch)touch|slide-left|slide-right|左滑|右滑/);
    }
  }
  assert.doesNotMatch(fs.readFileSync(path.join(base,'templates/week.wxml'),'utf8'),/swipe|左滑|右滑/);
});
test('清单单项和整日组次相同，普通添加延用四组和完成值，两类入口不会混淆', () => {
  const x=G.get('crossover').exercise;
  const old=T.makeExercise(x,2);
  Object.assign(old.sets[0],{ weight:'20', reps:'10',done:true });
  D.saveDay('training',previous,[old]);
  const nav=connect();
  const home=instance('training'); home.changeDay(date);home.showGuides();
  const p=nav.next('guides');
  p.switchTab(event({index:1}));
  p.open(event({id:'crossover'}));
  const page=nav.next('guide');
  assert.match(page.data.action,/2 × 12/);
  page.select();
  const item=D.day('training',date)[0];
  assert.equal(item.sets.length,2);
  assert.equal(item.sets[0].weight,'20');
  assert.ok(item.sets.every((s)=>s.reps==='12' && !s.done));
  const direct=Plans.prepare({id:'crossover'},[],home.memory).items[0];
  assert.equal(direct.sets.length,4);
  assert.equal(direct.sets[0].reps,'10');
  assert.equal(Plans.prepare({id:'crossover',planKey:'pull'},[],home.memory),null);
});
test('清单确认期间原日存储被更新时拒绝覆盖', () => {
  const nav=connect();
  const home=instance('training');
  home.changeDay(date);
  home.showGuides();
  const index=nav.next('guides');
  index.switchTab(event({index:1}));
  let prompt;
  wx.showModal=(o)=>{prompt=o;};
  index.addPlan();
  const newer=T.makeExercise(G.get('squat').exercise);
  D.saveDay('training',date,[newer]);
  prompt.success({confirm:true});prompt.complete();
  assert.deepEqual(D.day('training',date),[newer]);
  assert.equal(nav.back.length,0);
});
