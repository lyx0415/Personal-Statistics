const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { reset, mem, instance, event, toasts } = require('./mini-mock');
const D = require('../miniprogram/utils/diary');
const F = require('../miniprogram/utils/format');
const M = require('../miniprogram/utils/meals');
const N = require('../miniprogram/utils/nutrition');
const T = require('../miniprogram/utils/training');
const L = require('../miniprogram/utils/exercise-library');
const R = require('../miniprogram/utils/restore');
const B = require('../miniprogram/utils/backup');
const E = require('../miniprogram/utils/export');
const S = require('../miniprogram/utils/store');

const date = '2024-02-29';
const meal = { id:'food_one', slot:'早餐', food:'=面包, "牛奶"\n🍞', carb:'40.50', protein:'0', fat:'' };
const movement = (index = 0, sets = 3) => {
  const x = T.makeExercise(T.exercises[index], sets);
  Object.assign(x.sets[0], { weight:'37.50', reps:'8', done:true });
  return x;
};
beforeEach(reset);

function touch(x, y = 175, id = 1, time = 10) {
  return { timeStamp:time, target:{dataset:{}}, touches:[{ clientX:x, clientY:y, identifier:id }] };
}
function end(page, x, y = 175, id = 1, time = 160) {
  page.swipeEnd({ timeStamp:time, touches:[], changedTouches: touch(x, y, id).touches });
}
function swipe(page, step) {
  page.swipeStart(touch(160));
  page.swipeMove(touch(160 + step * 25));
  end(page, 160 + step * 90);
}

test('训练、饮食、月历左滑前一天，右滑后一天，跨年、闰日与连续滑动方向正确', () => {
  for (const name of ['training', 'meals', 'insights']) {
    const page = instance(name);
    page.onShow();
    page.changeDay('2024-03-01');
    swipe(page, -1);
    assert.equal(page.data.date, date);
    assert.match(page.data.motion, /slide-left/);
    const first = page.data.motion;
    swipe(page, -1);
    assert.notEqual(page.data.motion, first);
    assert.equal(page.data.date, '2024-02-28');
    swipe(page, 1);
    assert.equal(page.data.date, date);
    assert.match(page.data.motion, /slide-right/);
    page.changeDay('2025-01-01');
    swipe(page, -1);
    assert.equal(page.data.date, '2024-12-31');
    if (name === 'insights') assert.equal(page.data.ym, '2024-12');
    else assert.equal(page.data.days.filter((x) => x.date === page.data.date).length, 1);
  }
  assert.equal(mem.size, 0);
});

test('纵向滚动、斜滑、输入框、短滑、多指、触摸取消、迟到的事件都不会意外切日', () => {
  const page = instance('training');
  page.changeDay(date);
  page.swipeStart(touch(180)); end(page, 144);
  page.swipeStart(touch(180)); end(page, 110, 110);
  page.swipeStart(touch(180)); page.swipeMove(touch(178, 205)); end(page, 81);
  page.swipeStart({ ...touch(180), target:{dataset:{field:'weight'}} }); end(page, 50);
  page.swipeStart(touch(180)); page.swipeMove({ touches:[{},{}] }); end(page, 55);
  page.swipeStart(touch(180)); page.swipeCancel(); end(page, 95);
  page.swipeStart(touch(180)); end(page, 65, 175, 2);
  page.swipeStart(touch(180)); end(page, 65, 175, 1, 1200);
  assert.equal(page.data.date, date);
  page.swipeStart(touch(180)); page.changeDay('2024-03-01'); end(page, 65);
  assert.equal(page.data.date, '2024-03-01');
  assert.equal(mem.size, 0);
});

test('切换底栏默认今天；点包含日期的入口只定位一次；编辑返回、明细与历史定位不被重置', () => {
  const today = F.todayStr();
  wx.switchTab = (o) => o.complete();
  const a = instance('training'), b = instance('meals'), c = instance('insights');
  const profile = instance('profile');
  a.onShow(); a.changeDay(date); a.onHide(); a.onShow();
  assert.equal(a.data.date, date);
  a.onHide(); b.onShow(); b.changeDay(date); b.onHide(); a.onShow();
  assert.equal(a.data.date, today);
  a.changeDay(date); a.showMonth(); a.onHide(); c.onShow();
  assert.equal(c.data.date, date);
  c.open(event({ kind:'meals' })); c.onHide(); b.onShow();
  assert.equal(b.data.date, date);
  b.onHide(); profile.onShow(); profile.onHide(); b.onShow();
  assert.equal(b.data.date, today);
  b.onHide(); c.onShow(); assert.equal(c.data.date, today);
  c.changeDay(date); c.onTabItemTap(); assert.equal(c.data.date,today);
  c.onHide(); b.onShow(); b.changeDay(date); b.onTabItemTap();
  assert.equal(b.data.date, today);
  assert.equal(mem.size, 0);
});

test('家教月历左右滑动跨年，切换主栏目后定位本月', () => {
  const c = instance('calendar');
  c.onShow(); c.setData({ year:2024, month:1 });
  swipe(c,-1);
  assert.deepEqual([c.data.year,c.data.month],[2023,12]);
  swipe(c,1); assert.equal(c.data.month,1);
  c.onHide(); instance('meals').onShow(); c.onShow();
  assert.deepEqual([c.data.year,c.data.month],[new Date().getFullYear(),new Date().getMonth()+1]);
});

test('换日前落盘，未写入时保持原日与输入，离开后不能用过期值导出或覆盖', (t) => {
  t.mock.method(console,'error',()=>{});
  D.saveDay('training',date,[movement()]);
  const page = instance('training');
  page.onShow(); page.changeDay(date);
  const dataset = { i:0, j:0, field:'weight', sid:page.data.items[0].sets[0].id };
  page.onSetInput(event(dataset,'59.5'));
  const write = wx.setStorageSync;
  wx.setStorageSync = () => { throw new Error('quota'); };
  swipe(page, 1);
  assert.equal(page.data.date,date);
  assert.equal(page.data.unsaved,true);
  assert.equal(page.data.items[0].sets[0].weight,'59.5');
  page.onHide();
  assert.throws(() => B.exportAll(), /尚未保存/);
  wx.setStorageSync = write;
  B.exportAll();
  page.onShow(); swipe(page,1);
  page.onSetBlur(event(dataset,'62'));
  assert.equal(D.day('training',date)[0].sets[0].weight,'59.5');
  assert.equal(page.data.date,'2024-03-01');
  assert.deepEqual(D.day('training','2024-03-01'),[]);
});

test('所有内置动作、新自建、常练和新建模板走四组默认值；旧自定义、模板、原训练组数保留', () => {
  const old = movement(0,3);
  const oldCopy = structuredClone(old);
  D.saveDay('training','2024-02-28',[old]);
  const memory = T.history(date).byExercise;
  for (const x of T.exercises) {
    assert.equal(T.makeExercise(x).sets.length,4);
    assert.equal(L.toExercise(x,memory,false).sets.length,4);
    assert.equal(L.toExercise(x,memory,true).sets.length,4);
  }
  assert.deepEqual(L.toExercise(old,memory,false).sets.map((s) => s.weight),['37.50','','','']);
  const p = instance('exercise',{date});
  p.custom(); p.pick(event({ field:'part', value:'有氧' }));
  assert.equal(p.data.unit,'分钟');
  assert.equal(p.data.count,'4');
  p.setData({ name:'自建骑行' }); p.saveOnly();
  assert.equal(L.read()[0].count,4);
  const custom = { ...L.read()[0], count:2 };
  assert.equal(L.toExercise(custom,memory,false).sets.length,2);
  assert.equal(L.toExercise(custom,memory,false,6).sets.length,6);
  assert.deepEqual(D.day('training','2024-02-28'),[oldCopy]);
  const home = instance('training'); home.changeDay(date); home.apply([old]);
  assert.equal(home.data.items[0].sets.length,3);
});

test('首个动作未勾选也决定部位，调整顺序后同步改变，所有完成组仍计入月报', () => {
  const a = T.makeExercise(T.exercises[0],3);
  const b = T.makeExercise(T.exercises.find((x)=>x.part==='背部'));
  b.sets.forEach((s)=>{ s.done = true; });
  D.saveDay('training',date,[a,b]);
  const p = instance('insights');
  p.refresh(date);
  const cell = () => p.data.cells.find((x)=>x.id===date);
  assert.equal(cell().badge.label,'胸');
  assert.deepEqual(p.data.workout.tags.map((x)=>x.label),['背']);
  assert.equal(p.data.training.done,4);
  D.saveDay('training',date,[b,a]); p.refresh(date);
  assert.equal(cell().badge.label,'背');
  D.saveDay('training',date,[]); p.refresh(date);
  assert.equal(cell().badge,null);
});

test('饮食每日趋势显示具体小数、0 和缺项，换页/跨月选日，目标线按指标重算', () => {
  for (let i=1; i<=29; i++) D.saveDay('meals','2024-02-'+F.pad2(i),
    [{ ...meal, carb:i===28 ? '' : i===29 ? '0' : '42.25', fat:'5', protein:'60' }]);
  N.saveGoals({carb:'120',protein:'50',fat:'20'});
  const p = instance('insights'); p.refresh(date,'meals');
  assert.equal(p.data.chart.goal,'120');
  assert.equal(p.data.chart.goalLine,100);
  assert.equal(p.data.range.end,29);
  assert.deepEqual(p.data.range.bars.slice(-3).map((x)=>x.value), [42.25,null,0]);
  p.shiftRange(event({step:1})); assert.equal(p.data.date,date);
  p.shiftRange(event({step:-1})); assert.equal(p.data.date,'2024-02-24');
  p.selectMetric(event({index:1}));
  assert.equal(p.data.range.span,7);
  assert.equal(p.data.chart.goal,'50');
  assert.ok(p.data.chart.goalLine<100);
  p.pick(event({date})); p.selectMetric(event({index:3}));
  assert.equal(p.data.chart.goal,'860');
  assert.equal(p.data.range.bars.at(-1).value,285);
  swipe(p,1);
  assert.equal(p.data.section,'meals');
  assert.equal(p.data.metric,3);
  assert.equal(p.data.chart,null);
  assert.equal(p.data.range,null);
  swipe(p,-1); assert.equal(p.data.range.end,29);
});

async function fixture() {
  const old = movement();
  const extra = movement(2,1);
  old.sets[1] = { ...old.sets[1], weight:'0', reps:'7', done:false };
  old.sets[2].note = '保留旧条目的扩展字段';
  D.saveDay('training','2023-12-31',[old, extra]);
  D.saveDay('training',date,[movement(1,5)]);
  D.saveDay('training','2026-01-01',[]);
  D.saveDay('meals','2023-12-31',[meal]);
  D.saveDay('meals',date,[{ ...meal, grams:'42.50', fat:'4' },{ ...meal, id:'two', food:'+鸡蛋🥚', slot:'晚餐' }]);
  for (const name of ['上肢 A','上肢 B']) D.saveTemplate('training',{ name, items:T.copyPlan([old]) });
  D.saveTemplate('meals',{ ...meal, id:'', name:'早饭' });
  L.save({ name:'自建运动', unit:'秒', part:'其他', count:'2', weight:'0', reps:'75' });
  D.savePreferences('training','rest',{ seconds:90 });
  N.saveGoals({carb:'200', protein:'',fat:'60'});
  const student = await S.addStudent({ name:'学生 A', subject:'地理', grade:'高一', address:'一栋,3楼', note:'"备注"\r\n第二行', classTime:'周一 18:00' });
  await S.addStudent({ name:'学生 A', subject:'地理', grade:'高二', address:'二栋', note:'还没有课时' });
  await S.addSession({ studentId:student.id, studentName:student.name, date, hours:1.5, feePerHour:88.5, note:'=1+2' });
  await S.setSettings({ currency:'CNY', extra:{ list:['甲','乙'] } });
}

test('一次完整 CSV 恢复 2.x 所有记录、ID、顺序、空值、偏好及从未有课时的学生，再导出逐字一致', async () => {
  await fixture();
  const initial = structuredClone(mem);
  mem.set('other:app',{ token:'不得导出' });
  mem.set('qa-diary-v23:daily:training:2023-12',{ private:'不得导出' });
  const csv = B.exportAll();
  assert.match(csv,/^\uFEFF日常记录完整备份/);
  assert.doesNotMatch(csv,/不得导出/);
  assert.ok(!R.preview([csv]).changed);
  assert.deepEqual(B.decode(csv).size,initial.size);
  reset();
  const plan = R.preview([csv]);
  assert.equal(mem.size,0);
  assert.equal(plan.full,true);
  assert.equal(plan.replacing,false);
  assert.deepEqual(plan.counts, { exercises:3,sets:9,plans:2,library:1,meals:3,recipes:1,
    students:2,sessions:1,goals:true,rest:true,settings:true });
  R.apply(plan);
  assert.deepEqual(mem,initial);
  assert.equal(B.exportAll(),csv);
  assert.equal(N.goals().protein,'');
  assert.equal(L.read()[0].count,2);
  assert.equal(D.day('meals','2023-12-31')[0].grams,undefined);
  assert.equal(T.history('2024-01-01').last.items[0].sets[0].weight,'37.50');
  assert.equal(M.lastMeals('2024-03-01').get('晚餐').items[0].food,'+鸡蛋🥚');
  assert.equal((await S.getStudents())[0].note,'还没有课时');
  let writes = 0; wx.setStorageSync = () => { writes++; }; wx.removeStorageSync = wx.setStorageSync;
  const same = R.preview([csv]);
  assert.equal(same.changed,false);
  R.apply(same);
  assert.equal(writes,0);
});

test('完整文件分段、单元格特殊字符、原始替代字符与 UTF-16 边界上的表情不丢失', async () => {
  const note = '甲'.repeat(4086)+'🚴'.repeat(7000)+'\uFFFD'+'\\ufffd\n@x,=2"\r\n';
  await S.setSettings({ note, saved:['a','b'] });
  const csv = Buffer.from(B.exportAll(),'utf8').toString('utf8');
  assert.ok(csv.includes('p3,'));
  reset();
  R.apply(R.preview([csv.replaceAll('\r\n','\n').slice(1)]));
  assert.equal((await S.getSettings()).note,note);
});

test('截断、段落乱序、版本超前、校验不符、越权数据项和混选文件在预览阶段被拒绝', async () => {
  await fixture();
  const csv = B.exportAll();
  const source = structuredClone(mem);
  const rows = csv.split('\r\n');
  for (const bad of [
    rows.slice(0,-1).join('\r\n'), csv.slice(0,-2), csv.replace('p1,','p2,'),
    [rows[0],rows[2],rows[1],...rows.slice(3)].join('\r\n'),
    csv.replace('完整性校验,v1','完整性校验,v99'), csv.replace('37.50','92.50'),
    csv.replace('training:rest','other:app'), csv.replace('training:2023-12','training:2023-13'),
    csv + '\r\n' + rows[1], csv.replace('meals:goals','__proto__'),
  ]) assert.throws(() => R.preview([bad]));
  assert.throws(() => R.preview([csv,E.csv(E.diary('meals'))]),/单独/);
  assert.throws(() => R.preview([csv,csv]),/单独/);
  assert.deepEqual(mem,source);
});

test('上传或本机异常格式不能覆盖已有数据，设置和模板可独立备份', () => {
  assert.throws(() => B.exportAll(),/暂无/);
  N.saveGoals({ protein:'83' });
  const csv = B.exportAll();
  const key = D.monthKey('training',date);
  mem.set(key,{ [date]:[{...movement(), sets:'未知格式'}] });
  assert.throws(() => R.preview([csv]),/格式异常/);
  assert.throws(() => B.exportAll(),/格式异常/);
  assert.equal(mem.get(key)[date][0].sets,'未知格式');
  reset(); R.apply(R.preview([csv]));
  assert.equal(N.goals().protein,'83');
});

test('完整备份比对覆盖范围，预览后的新增、编辑、删除均终止写入，外部键始终不动', async () => {
  await fixture();
  const csv = B.exportAll();
  reset();
  D.saveDay('training','2021-01-01',[movement()]);
  for (const update of [
    () => N.saveGoals({ protein:'45' }), () => N.saveGoals({ protein:'55' }),
    () => mem.delete('daily:meals:goals'),
  ]) {
    const plan = R.preview([csv]); update();
    const previous = structuredClone(mem);
    assert.throws(() => R.apply(plan), /已变化/);
    assert.deepEqual(mem,previous);
  }
  mem.set('other:app','不相关');
  const plan = R.preview([csv]);
  assert.equal(plan.replacing,true);
  R.apply(plan);
  assert.equal(mem.has('daily:training:2021-01'),false);
  assert.equal(mem.get('other:app'),'不相关');
  assert.equal(B.exportAll(),csv);
});

test('逐项注入空间不足、删除失败、写后抛错和静默写错，恢复前数据逐键回滚', async () => {
  await fixture();
  const csv = B.exportAll();
  reset();
  D.saveDay('meals','2024-07-01',[meal]);
  D.saveDay('training',date,[movement(0,1)]);
  N.saveGoals({carb:'20',protein:'60',fat:'20'});
  const before = structuredClone(mem);
  const remove = wx.removeStorageSync;
  const write = wx.setStorageSync;
  const plan = R.preview([csv]);
  for (let failAt=1; failAt<=plan.after.size+1; failAt++) {
    let calls = 0;
    wx.removeStorageSync = (key) => {
      if (++calls === failAt) throw Error('remove failed');
      remove(key);
    };
    wx.setStorageSync = (key,value) => {
      if (++calls !== failAt) return write(key,value);
      if (failAt % 3 === 0) write(key,value);
      if (failAt % 3 === 1) return write(key,{ corrupted:true });
      throw Error('quota');
    };
    assert.throws(() => R.apply(plan),/原数据已保留/);
    assert.deepEqual(mem,before);
  }
  wx.setStorageSync = write; wx.removeStorageSync = remove;
  R.apply(plan);
  assert.equal(B.exportAll(),csv);
});

test('完整备份移除多余月份、刷新休息计时和历史缓存；取消、确认、撤销、重复点击都有保护', async () => {
  await fixture();
  const csv = B.exportAll();
  reset();
  D.savePreferences('training','rest',{ seconds:30 });
  D.saveDay('training','2022-01-01',[movement()]);
  const training = instance('training');
  training.onShow();
  assert.equal(training.data.restSeconds,30);
  training.onHide();
  const before = structuredClone(mem);
  const p = instance('restore');
  p.preview([csv]);
  assert.equal(p.data.full,true);
  assert.equal(p.data.summaries.length,11);
  assert.equal(p.data.changed,true);
  const modal = wx.showModal;
  wx.showModal = (o) => { o.success({ confirm:false }); o.complete(); };
  p.confirm();
  assert.deepEqual(mem,before);
  wx.showModal = modal;
  p.confirm(); p.confirm();
  assert.equal(p.data.done,true);
  assert.equal(B.exportAll(),csv);
  training.onShow();
  assert.equal(training.data.restSeconds,90);
  assert.equal(training.previous.date,date);
  p.undo(); p.undo();
  assert.deepEqual(mem,before);
  assert.equal(toasts.at(-1),'已撤销本次恢复');
  training.onShow();
  assert.equal(training.data.restSeconds,30);
  assert.equal(training.previous.date,'2022-01-01');
});

test('「我的」只生成一个完整文件，清理分享临时文件，选择聊天文件或粘贴可恢复', async () => {
  await fixture();
  const original = structuredClone(mem);
  const files = [], removed = [], shared = [];
  wx.env = { USER_DATA_PATH:'test' };
  wx.getFileSystemManager = () => ({
    writeFile(o) { files.push(o); o.success(); },
    unlink(o) { removed.push(o.filePath); },
  });
  wx.shareFileMessage = (o) => { shared.push(o.fileName); o.complete(); };
  wx.showActionSheet = (o) => o.success({tapIndex:0});
  const profile = instance('profile');
  profile.backup();
  assert.equal(shared.length,1);
  assert.equal(files.length,1);
  assert.match(shared[0],/完整备份_.*\.csv$/);
  assert.deepEqual(removed,[files[0].filePath]);
  assert.equal(files[0].data,B.exportAll());
  profile.toggleDetails();
  assert.equal(profile.data.details,true);
  reset();
  const p = instance('restore');
  wx.getFileSystemManager = () => ({ readFile:o => o.success({data:files[0].data}) });
  await p.loadFiles([{ path:'temp', name:shared[0], size:Buffer.byteLength(files[0].data) }]);
  assert.equal(p.data.full,true);
  p.confirm();
  assert.deepEqual(mem,original);
  p.paste(); p.input(event({},files[0].data)); p.inspect();
  assert.equal(p.data.changed,false);
  assert.equal(p.data.error,'');
});

test('家教课时滑动跨日同步表单，编辑和有草稿时不会意外改动日期', async () => {
  const p = instance('day-detail',{date});
  swipe(p,1);
  assert.equal(p.data.date,'2024-03-01');
  assert.equal(p.data.form.date,'2024-03-01');
  p.onFieldInput(event({field:'note'},'本次有草稿'));
  swipe(p,-1);
  assert.equal(p.data.date,'2024-03-01');
  assert.match(toasts.at(-1),/填写课时/);
  p.onDatePick(event({},date));
  assert.equal(p.data.form.note,'本次有草稿');
  assert.equal(p.data.date,date);
  p.resetForm();
  p.setData({isEdit:true}); swipe(p,-1);
  assert.equal(p.data.date,date);
  await p.refresh();
  assert.ok(p.data.dayTitle.includes(date));
});

test('同月滑动复用上月前的摘要，不污染上次输入顺序，跨月改动立即反映', () => {
  const older = '2024-01-30';
  const a = movement(), b = movement();
  a.sets[0].weight='40'; b.sets[0].weight='45';
  D.saveDay('training',older,[a]);
  D.saveDay('training','2024-02-15',[b]);
  D.saveDay('meals',older,[meal]);
  D.saveDay('meals','2024-02-11',[{...meal,id:'two',slot:'晚餐'}]);
  const training = instance('training'), meals = instance('meals');
  const original=wx.getStorageSync, keys=[];
  wx.getStorageSync = (k) => { keys.push(k); return original(k); };
  training.changeDay(date); meals.changeDay(date);
  const key = T.keyOf(a);
  assert.deepEqual(training.inputs.get(key).weight.map((x)=>x.value),['45','40']);
  keys.length=0;
  for (const day of ['2024-02-18','2024-02-14','2024-02-10']) {
    training.changeDay(day); meals.changeDay(day);
    assert.equal(meals.previous.get('早餐').date,older);
  }
  assert.equal(keys.some((x)=>x.endsWith('2024-01')),false);
  assert.deepEqual(training.inputs.get(key).weight.map((x)=>x.value),['40']);
  assert.equal(meals.previous.has('晚餐'),false);
  D.saveDay('meals',older,[]);
  a.sets[0].weight='50';
  D.saveDay('training',older,[a]);
  swipe(training,1); swipe(meals,1);
  assert.equal(training.memory.get(key).item.sets[0].weight,'50');
  assert.equal(meals.previous.size,0);
  D.clearHistoryCache();
  training.changeDay(date);
  assert.deepEqual(training.inputs.get(key).weight.map((x)=>x.value),['45','50']);
});

test('开发版脚本拒绝缺失的凭据，隔离临时项目、清理副本且只调用一次上传接口', async () => {
  const { credentials, upload } = require('./upload-wechat');
  const fs = require('node:fs'), path = require('node:path');
  assert.throws(()=>credentials({}),/WECHAT_APPID.*WECHAT_PRIVATE_KEY_PATH/);
  assert.throws(()=>credentials({ WECHAT_APPID:'touristappid' }),/WECHAT_APPID/);
  let dir, calls = 0;
  const options={ appid:'local_test', privateKeyPath:'test_only' };
  const ci = {
    Project: class {
      constructor(o) {
        dir=o.projectPath;
        assert.equal(o.type,'miniProgram');
        assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'project.config.json'),'utf8')).appid,options.appid);
        assert.equal(fs.existsSync(path.join(dir,'project.private.config.json')),false);
        assert.equal(fs.existsSync(path.join(dir,'utils/backup.js')),true);
        assert.equal(fs.existsSync(path.join(dir,'tools')),false);
      }
    },
    async upload(input) {
      calls++;
      assert.equal(input.version,'2.4.0');
      assert.equal(input.setting.useProjectConfig,true);
      return { subPackageInfo:[] };
    },
  };
  await upload(ci,options);
  assert.equal(calls,1);
  assert.equal(fs.existsSync(dir),false);
  assert.equal(require('../miniprogram/project.config.json').appid,'touristappid');
});

function mockFiles() {
  const files = new Map();
  const fs = {
    accessSync(p) { if (!files.has(p)) throw Error('missing'); },
    writeFileSync(p,data) { files.set(p,data); },
    readFileSync(p) { this.accessSync(p); return files.get(p); },
    unlinkSync(p) { this.accessSync(p); files.delete(p); },
    renameSync(from,to) { this.accessSync(from); files.set(to,files.get(from)); files.delete(from); },
  };
  wx.env = { USER_DATA_PATH:'user' };
  wx.getFileSystemManager = () => fs;
  return {files,fs};
}

test('完整替换前先暂存并核对本机副本，正常恢复和成功回滚后没有残留文件', async () => {
  await fixture();
  const csv = B.exportAll();
  reset();
  D.saveDay('meals','2019-02-04',[meal]);
  const before = structuredClone(mem);
  const {files,fs} = mockFiles();
  const p = R.preview([csv]);
  const write = fs.writeFileSync;
  fs.writeFileSync = (path) => files.set(path,'truncated');
  assert.throws(()=>R.apply(p),/副本/);
  assert.deepEqual(mem,before);
  assert.equal(files.size,0);
  fs.writeFileSync=write;
  const store = wx.setStorageSync;
  wx.setStorageSync = (k,v) => {
    assert.equal(files.size,1);
    if (k===S.KEYS.STUDENTS) throw new Error('space');
    store(k,v);
  };
  assert.throws(()=>R.apply(p),/原数据已保留/);
  assert.deepEqual(mem,before);
  assert.equal(files.size,0);
  wx.setStorageSync=store;
  R.apply(p);
  assert.equal(files.size,0);
  assert.equal(B.exportAll(),csv);
});

test('进程中断或回滚失败后仍可预览原副本，确认后恢复并清理，不自动覆盖', async () => {
  await fixture(); const csv=B.exportAll();
  reset();
  D.saveDay('meals','2019-01-01',[meal]);
  D.saveDay('training','2019-01-01',[movement()]);
  const original=structuredClone(mem);
  const {files}=mockFiles();
  const store=wx.setStorageSync;
  wx.setStorageSync=()=>{ throw Error('interrupted'); };
  assert.throws(()=>R.apply(R.preview([csv])),/部分写入/);
  assert.equal(files.size,1);
  assert.notDeepEqual(mem,original);
  wx.setStorageSync=store;
  const p=instance('restore');
  assert.equal(p.data.hasRecovery,true);
  const partial=structuredClone(mem);
  p.recover();
  assert.equal(p.data.recovering,true);
  assert.equal(p.data.full,true);
  assert.deepEqual(mem,partial);
  p.confirm();
  assert.equal(p.data.done,true);
  assert.deepEqual(mem,original);
  assert.equal(files.size,0);
});
