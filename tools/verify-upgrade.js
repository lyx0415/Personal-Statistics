// 从仓库历史版本的真实存储模块生成测试数据。需完整 Git 历史，只操作临时目录和内存。
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { instance, mem, reset } = require('./mini-mock');
const Backup = require('../miniprogram/utils/backup');
const Restore = require('../miniprogram/utils/restore');
const D = require('../miniprogram/utils/diary');
const S = require('../miniprogram/utils/store');
const root = path.resolve(__dirname, '..');
const versions = { '2.0.0':'873d39c', '2.1.0':'7e7fafd', '2.2.0':'eeadcf1', '2.2.1':'4e90dfe', '2.3.0':'f2a129c', '2.4.0':'aecbe9d' };
const date = '2024-02-29';

async function verify(version, revision) {
  reset();
  const dir = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'diary-' + version + '-'));
  try {
    const git = (...args) => execFileSync('git', args, { cwd:root, encoding:'utf8' });
    const folder = 'miniprogram/utils/';
    const paths = git('ls-tree', '-r', '--name-only', revision, '--', folder).trim().split('\n');
    for (const src of paths) {
      if (!/^miniprogram\/utils\/[\w-]+\.js$/.test(src)) continue;
      fs.writeFileSync(path.join(dir.path, path.basename(src)), git('show',revision + ':' + src));
    }
    const load = (name) => require(path.join(dir.path, name));
    const old = load('diary'), T = load('training'), M = load('meals'), store = load('store'), E = load('export');
    const exercise = T.makeExercise(T.exercises[0],3);
    Object.assign(exercise.sets[0],{ weight:'30.5', reps:'12', done:true });
    exercise.sets[1].weight = '0';
    const meal = M.normalize({ slot:'早餐', food:'鸡蛋,牛奶', carb:'0', protein:'12.5', fat:'' });
    old.saveDay('training',date,[exercise]);
    old.saveDay('meals',date,[{...meal, id:'meal1'}]);
    old.saveTemplate('training',{ name:'计划甲', items:T.copyPlan([exercise]) });
    old.saveTemplate('meals',{ name:'工作日早餐', ...meal });
    const student = await store.addStudent({ name:'学生甲', subject:'数学', address:'一栋', note:'备注' });
    await store.addStudent({ name:'学生乙', subject:'英语', note:'未上课' });
    await store.addSession({ studentId:student.id, studentName:student.name, date, subject:'数学', hours:1.25, feePerHour:120.5 });
    await store.setSettings({ enabled:false });
    if (old.savePreferences) {
      load('nutrition').saveGoals({ carb:'120', protein:'80', fat:'' });
      old.savePreferences('training','rest',{ seconds:60 });
      const result = load('exercise-library').save({ name:'自建练习', unit:'次', part:'背部', count:'3', weight:'0', reps:'12' });
      assert.ok(result.item);
    }
    // 使用原版代码创建与 2.5 新增内置动作同名的自建项，保留默认组数及编辑能力。
    if (version === '2.4.0') {
      const catalog = require('../miniprogram/utils/exercise-catalog');
      assert.deepEqual(catalog.exercises.slice(0, T.exercises.length), T.exercises);
      const result = load('exercise-library').save({
        name:'单腿提踵', part:'腿部', unit:'次', count:'2', weight:'0', reps:'10',
      });
      assert.ok(result.item);
    }
    const before = structuredClone(mem);
    const files = [E.csv(E.diary('training')), E.csv(E.diary('meals')), E.csv(E.tutoring(await store.getSessions()))];
    for (const name of ['training','meals','insights']) {
      const page = instance(name); page.onShow(); page.changeDay(date);
      assert.equal(page.data.date,date);
      if (name === 'training') {
        assert.equal(page.data.summary.total,3);
        assert.equal(page.data.summary.volume,366);
      }
      if (name === 'meals') assert.equal(page.data.partial,true);
      if (name === 'insights') assert.equal(page.data.cells.find((x) => x.id===date).badge.label,'胸');
      page.onHide();
    }
    await instance('profile').refresh();
    await instance('calendar').refresh();
    assert.deepEqual(mem,before,'打开新版不允许改写旧存储');
    const file = Backup.exportAll();
    if (version === '2.4.0') {
      const L = require('../miniprogram/utils/exercise-library');
      assert.equal(load('backup').exportAll(), file, '2.4 原版完整备份格式不变');
      const hit = L.merge(L.read(), new Map()).filter((x) => x.name === '单腿提踵');
      assert.equal(hit.length, 1);
      assert.equal(hit[0].count, 2);
      assert.equal(L.save({ ...hit[0], count:'5' }, hit[0].id).item.count, 5);
      assert.equal(L.read()[0].id, hit[0].id);
    }
    reset();
    Restore.apply(Restore.preview([file]));
    assert.deepEqual(mem,before,'完整备份恢复旧数据');
    assert.equal(Backup.exportAll(),file);
    if (version === '2.4.0') {
      reset();
      load('restore').apply(load('restore').preview([file]));
      assert.deepEqual(mem,before,'2.4 也能完整读取新版导出的旧数据');
    }
    assert.deepEqual(old.day('training',date),[exercise]);
    assert.equal((await store.getStudents()).length,2);
    reset();
    Restore.apply(Restore.preview(files));
    assert.equal(D.day('training',date)[0].sets.length,3);
    assert.equal(D.day('meals',date)[0].fat,'');
    assert.equal(D.day('meals',date)[0].protein,'12.5');
    assert.equal((await S.getSessions())[0].amount,150.63);
    assert.equal(Restore.preview(files).added,0);
    console.log(version, revision, '原存储只读打开、完整备份双向兼容、原版三类 CSV 去重通过');
  } finally { dir.remove(); }
}

(async () => {
  for (const [version, revision] of Object.entries(versions)) await verify(version, revision);
})().catch((e) => { console.error(e); process.exitCode=1; });
