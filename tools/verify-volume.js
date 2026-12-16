// Node 内存模拟，独立运行。不在小程序、模拟器或用户账号中造数。
const assert = require('node:assert/strict');
const { instance, reset, mem } = require('./mini-mock');
const D = require('../miniprogram/utils/diary');
const T = require('../miniprogram/utils/training');
const F = require('../miniprogram/utils/format');
const B = require('../miniprogram/utils/backup');
const R = require('../miniprogram/utils/restore');

reset();
const days = 3400;
for (let i=0; i<days; i++) {
  const day = F.toDateStr(F.addDays(new Date(2026,11,1),-i));
  for (const kind of ['meals','training']) {
    const key = D.monthKey(kind,day);
    const month = mem.get(key) || {};
    month[day] = Array.from({ length:6 }, (_,j) => {
      if (kind === 'meals') return { id:'m'+i+'_'+j, slot:'早餐', food:'蘑菇炒鸡蛋🥚', grams:'102.5', carb:'40', fat:'7', protein:'14' };
      const row = T.makeExercise({ ...T.exercises[(j+i)%150], weight:'27.50', reps:'12' },4);
      row.sets[0].done = true;
      row.sets[1].done = true;
      return row;
    });
    mem.set(key,month);
  }
}
const original = wx.getStorageSync;
let reads = 0;
wx.getStorageSync = (key) => { reads++; return original(key); };
for (const name of ['training','meals','insights']) {
  const page = instance(name);
  page.onShow();
  page.changeDay('2026-11-28');
  reads = 0;
  const start = performance.now();
  for (let i=27;i>2;i--) page.changeDay('2026-11-'+F.pad2(i));
  console.log(name, '同月换日 25 次，读取', reads, '次，平均', ((performance.now()-start)/25).toFixed(2),'ms');
  assert.ok(reads<=75,'换日不应反复遍历所有月份');
}
wx.getStorageSync = original;
let size = 0;
for (const value of mem.values()) size += Buffer.byteLength(JSON.stringify(value));
const csv = B.exportAll();
console.log(days, '天，本地序列化',size,'字节，单 CSV', Buffer.byteLength(csv),'字节');
assert.ok(Buffer.byteLength(csv)<=B.maxBytes);
reset();
const plan = R.preview([csv]);
assert.equal(plan.counts.sets,days*24);
assert.equal(plan.counts.meals,days*6);
R.apply(plan);
assert.ok(B.exportAll()===csv);
console.log(plan.counts.sets,'组，',plan.counts.meals,'条饮食，恢复后再次导出逐字一致');
