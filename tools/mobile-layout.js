// 使用微信编译后的节点和样式在 Chromium 中检查布局。原生控件只模拟外框，
// 实机键盘、导航、手势、EventChannel 等仍需 wechat-e2e.js / 真机验收。
const { chromium } = require('playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { reset, instance, event } = require('./mini-mock');
const compiler = require('miniprogram-compiler');
const D = require('../miniprogram/utils/diary');
const T = require('../miniprogram/utils/training');
const M = require('../miniprogram/utils/meals');
const N = require('../miniprogram/utils/nutrition');
const F = require('../miniprogram/utils/format');
const Poster = require('../miniprogram/utils/poster-data');
const posters = require('./poster-fixtures').examples();
const Seed = require('../miniprogram/utils/recipe-seed');
const foodCount = (cats) => Seed.foods.filter((f) => cats.includes(f.category)).length;
const dishCount = (cats) => Seed.recipes.filter((r) => cats.includes(r.category)).length;
const posterDraw = fs.readFileSync(require.resolve('../miniprogram/utils/poster-draw'), 'utf8');
const root = path.resolve(__dirname, '../miniprogram');
const captures = process.env.LAYOUT_OUT;
const tabs = [['training', '训练'], ['meals', '饮食'], ['recipes', '食谱'], ['insights', '月历'], ['calendar', '家教'], ['profile', '我的']]
  .map(([key, text]) => ({
    key, text,
    icon: 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'images/tab-' + key + '.png')).toString('base64'),
    active: 'data:image/png;base64,' + fs.readFileSync(path.join(root, 'images/tab-' + key + '-active.png')).toString('base64'),
  }));
const date = '2026-12-14';

function fixtures() {
  reset();
  F.todayStr = () => date;
  const meal = (id, food, slot, grams, carb, protein, fat) => ({ id, food, slot, grams, carb, protein, fat });
  const breakfast = meal('a', '牛奶燕麦', M.slots[0], '250', '37', '13', '7');
  const eggs = meal('b', '水煮鸡蛋', M.slots[0], '100', '1.5', '13', '9.5');
  const lunch = meal('c', '糙米饭、煎鸡胸、时蔬', M.slots[1], '', '68', '40', '12.5');
  const exercise = (name, part, weight, reps) => {
    const x = T.makeExercise({ name, part, weight, reps, unit: '次' }, 3);
    x.sets.forEach((s) => { s.done = true; });
    return x;
  };
  for (let n = 1; n < 14; n++) {
    const day = '2026-12-' + F.pad2(n);
    if (n % 4) {
      D.saveDay('training', day, [exercise('杠铃卧推', '胸部', String(30 + n), '10'),
        exercise('哑铃推肩', '肩部', '12', '12')].slice(0, n % 2 + 1));
    }
    if (n % 5) D.saveDay('meals', day, [breakfast, eggs, lunch].slice(0, n % 3 + 1));
  }
  N.saveGoals({ carb: '220', protein: '120', fat: '60' });
  D.saveDay('meals', date, [breakfast, eggs, lunch]);
  D.saveTemplate('meals', { name: '早餐燕麦杯', ...meal('', '酸奶燕麦杯', M.slots[0], '220', '31', '11', '8') });
  const t = instance('training'); t.changeDay(date); t.repeatLast();
  t.toggleSet(event({ i:0, j:0 }));
  t.onSetFocus(event({ i:0, j:1, field:'weight' }));
  const m = instance('meals'); m.changeDay(date);
  const g = instance('goals');
  const history = instance('history', { kind:'meals' }); history.search(event({}, '燕麦 早餐'));
  const plain = instance('training'); plain.changeDay('2026-12-15');
  const rest = instance('training'); rest.changeDay(date);
  rest.setData({ restSeconds: 90, restLeft: '1:20' });
  const previous = instance('meal-edit', {date}); previous.shelf(event({id:'previous'}));
  const editor = instance('meal-edit', { date }); editor.input(event({ field:'food' }, '燕麦'));
  const library = instance('exercise',{ date }); library.toggle(event({ index:0 }));
  const custom = instance('exercise',{ date }); custom.custom();
  const selected = instance('exercise', { date });
  selected.toggle(event({ index:0 })); selected.toggle(event({ index:1 })); selected.review();
  const filled = instance('meal-edit', { date });
  filled.input(event({ field:'food' }, '燕麦'));
  filled.use(event({ index:1 })); filled.input(event({ field:'grams' }, '120'));
  for (let n = 1; n < 14; n++) {
    const date = '2026-12-' + F.pad2(n);
    const rotation = [[], [['杠铃卧推','胸部']], [['高位下拉','背部']], [['深蹲','腿部']], [['哑铃推肩','肩部']]];
    const session = rotation[n % 5].map(([name,part]) => exercise(name,part,String(45 + n), '8'));
    if (n === 6) session.push(exercise('哑铃推肩','肩部','20','12'),exercise('弯举','手臂','10','12'));
    D.saveDay('training',date,session);
  }
  D.saveDay('training', '2026-12-16', [T.makeExercise(T.exercises[0], 3)]);
  for (const [i,weight] of [37.5,40,40,42.5,45,42.5,47.5,50].entries()) {
    const d = F.toDateStr(F.addDays(F.parseDateStr('2026-10-12'),i*7));
    D.saveDay('training',d,[exercise('杠铃卧推','胸部',String(weight),'10')]);
  }
  const progress = instance('progress',{date});
  const chooser = instance('progress',{date}); chooser.toggle();
  const monthly = instance('insights'); monthly.refresh(date);
  const diet = instance('insights'); diet.refresh(date,'meals'); diet.selectMetric(event({index:3}));
  const empty = instance('insights'); empty.refresh('2026-03-31');
  const backup = instance('restore');
  const csv = require('../miniprogram/utils/backup').exportAll();
  D.saveTemplate('meals',{...breakfast,id:'',name:'新建早餐'});
  backup.preview([csv]);
  const preview = instance('restore');
  preview.preview([csv]);
  preview.confirm();
  const restore = instance('restore');
  const importing = instance('restore');
  const E = require('../miniprogram/utils/export');
  importing.preview([
    E.csv([E.headers.training,['2026-10-01','腿部','深蹲',1,'40','8','次','是','id_squat']]),
    E.csv([E.headers.meals,['2026-10-01','早餐','牛奶燕麦','37','13','7','250','id_food']]),
    E.csv([E.headers.tutoring,['2026-10-01','学生 A','数学','上午','09:00','10:00','1','100','100','','id_course','id_student']]),
  ]);
  const wide = instance('meals');
  D.saveDay('meals','2026-12-15',[{...breakfast, food:'长名称'.repeat(100), carb:'99999.99'}]);
  wide.changeDay('2026-12-15');
  N.saveGoals({carb:'99999.99'});
  for (let i=15; i<=22; i++) D.saveDay('meals','2026-12-'+i,[{...breakfast,carb:'99999.99'}, {...lunch,carb:'999.01'}]);
  const longChart = instance('insights'); longChart.refresh('2026-12-16','meals');
  const poster = instance('poster', { date:posters.full.date });
  poster.setData({ image:'__poster__', working:false, hasTraining:true, hasMeals:true,
    hasWeight:true, message:'', empty:false });
  const posterEmpty = instance('poster',{ date:'2024-02-29' });
  const guides = instance('guides', { date });
  const program = instance('guides', { date });
  program.switchTab(event({ index:1 }));
  const lower = instance('guides', { date });
  lower.switchTab(event({ index:1 }));
  lower.chooseDay(event({ index:3 }));
  const guide = instance('guide', { id:'bench', plan:'push', date });
  const guideLong = instance('guide', { id:'reverseHyper', plan:'lower', date:'2024-02-29' });
  const recipes = instance('recipes'); recipes.onShow(); recipes.chooseCat(event({ id:'vegetable' }));
  const recipesFruit = instance('recipes'); recipesFruit.onShow(); recipesFruit.chooseCat(event({ id:'fruit' }));
  const recipesDish = instance('recipes', { tab:'dish' }); recipesDish.onShow(); recipesDish.chooseCat(event({ id:'fatloss' }));
  const recipesBrand = instance('recipes'); recipesBrand.onShow(); recipesBrand.chooseCat(event({ id:'mcdonalds' }));
  const recipesEmpty = instance('recipes'); recipesEmpty.onShow(); recipesEmpty.input(event({}, '没有这个食材'));
  const foodTomato = instance('food', { id:'tomato' }); foodTomato.onShow();
  const foodBurger = instance('food', { id:'mcd-big-mac' }); foodBurger.onShow();
  const foodBurgerNoSauce = instance('food', { id:'mcd-big-mac' }); foodBurgerNoSauce.onShow(); foodBurgerNoSauce.toggleSauce();
  const foodMissing = instance('food', { id:'ghost' }); foodMissing.onShow();
  const recipeEgg = instance('recipe', { id:'tomato-egg' }); recipeEgg.onShow();
  const recipeMapo = instance('recipe', { id:'mapo-tofu' }); recipeMapo.onShow();
  const recipeJiangxi = instance('recipe', { id:'nanchang-mixed-rice-noodles' }); recipeJiangxi.onShow();
  const foodEditTomato = instance('food-edit', { id:'tomato' });
  const foodEditNew = instance('food-edit');
  const recipeEditEgg = instance('recipe-edit', { id:'tomato-egg' });
  const recipeEditNew = instance('recipe-edit');
  const calendar = instance('calendar');
  calendar.buildCells([{ date:'2026-12-14', amount:120, hours:2 }, { date:'2026-12-17', amount:200, hours:3 }], 2026, 12);
  calendar.setData({ noStudent:false, todayLessons:[] });
  return { calendar, poster, 'poster-empty':posterEmpty, guides, 'guides-program':program, 'guides-lower':lower,
    guide, 'guide-long':guideLong, recipes, 'recipes-fruit':recipesFruit, 'recipes-dish':recipesDish, 'recipes-empty':recipesEmpty,
    'food-tomato':foodTomato, 'food-burger':foodBurger, 'food-burger-nosauce':foodBurgerNoSauce, 'food-missing':foodMissing, 'recipe-egg':recipeEgg, 'recipe-mapo':recipeMapo, 'recipe-jiangxi':recipeJiangxi,
    'recipes-brand':recipesBrand,
    'food-edit-tomato':foodEditTomato, 'food-edit-new':foodEditNew, 'recipe-edit-egg':recipeEditEgg, 'recipe-edit-new':recipeEditNew,
    restore, 'restore-preview':importing, 'restore-backup':backup, 'restore-done':preview,
    'insights-long':longChart, progress, 'progress-choose':chooser, profile:instance('profile'), 'training-preview':{ data:{ sharePreview:true } },
    training:t, meals:m, goals:g, history, 'meal-edit':editor, 'meal-edit-previous':previous, exercise:library, 'exercise-selected':selected,
    'training-empty':plain, 'training-rest':rest, 'meal-edit-filled':filled,
    'exercise-custom':custom, insights:monthly, 'insights-meals':diet, 'insights-empty':empty, 'meals-long':wide };
}

async function render(page, name, tree, styleCode, tabs) {
  await page.setContent(`<!doctype html><html lang="zh-CN"><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    body { margin:0; line-height:1.4; }
    wx-page,wx-picker,wx-scroll-view,wx-view { display:block; }
    wx-input,wx-textarea { display:flex; align-items:center; overflow:hidden; }
    .trio wx-input,.set-cell wx-input,.portion-row wx-input { justify-content:center; }
    .goal-row wx-input { justify-content:flex-end; }
    wx-textarea { align-items:start; } wx-scroll-view { overflow:auto; }
    wx-switch { display:block; width:46px;height:26px;border-radius:20px;background:#ddd; }
    wx-switch::after { display:block;content:"";border-radius:50%;margin:2px;width:22px;height:22px;background:white; }
    .placeholder { color:#808ca1; }
    </style></head><body></body></html>`);
  await page.evaluate(({ tree, name, styleCode, tabs }) => {
    const css = new Function('global',styleCode)({});
    css('app.wxss')('');
    css('components/app-tabbar/app-tabbar.wxss')('');
    css('pages/' + name + '/' + name + '.wxss')('');
    window.touches = [];
    function node(item) {
      if (typeof item !== 'object') return document.createTextNode(String(item));
      const tag = item.tag;
      const el = document.createElement(tag === 'wx-image' ? 'img' : tag);
      const a = item.attr || {};
      el.className = a.class || '';
      if (a['data-field']) el.dataset.field = a['data-field'];
      if (a.selected) el.setAttribute('selected', a.selected);
      for (const attr of Object.keys(a).filter((key) => key.startsWith('bindtouch'))) {
        el.addEventListener(attr.slice(4), (e) => {
          const points = (list) => Array.from(list, ({clientX,clientY,identifier}) => ({clientX,clientY,identifier}));
          window.touches.push({
            method:a[attr], timeStamp:e.timeStamp, target:{dataset:{...e.target.dataset}},
            touches:points(e.touches), changedTouches:points(e.changedTouches),
          });
        }, {passive:true});
      }
      if (a.style) el.style.cssText = a.style;
      if (a.src) el.src = a.src;
      if (tag === 'wx-input' || tag === 'wx-textarea') {
        el.textContent = a.value || a.placeholder || '';
        if (!a.value) el.classList.add('placeholder');
      }
      for (const child of item.children || []) el.append(node(child));
      return el;
    }
    document.body.append(node(tree));
    // 用组件同样的结构与样式渲染底部导航，替换编译后的自定义组件占位节点。
    for (const holder of document.querySelectorAll('wx-app-tabbar')) {
      const selected = holder.getAttribute('selected') || 'training';
      const bar = document.createElement('div');
      bar.className = 'tabbar';
      for (const t of tabs) {
        const item = document.createElement('div');
        item.className = 'tab-item' + (t.key === selected ? ' on' : '');
        item.dataset.key = t.key;
        const img = document.createElement('img');
        img.className = 'tab-icon';
        img.src = t.key === selected ? t.active : t.icon;
        const label = document.createElement('span');
        label.className = 'tab-text';
        label.textContent = t.text;
        item.append(img, label);
        bar.append(item);
      }
      holder.replaceWith(bar);
    }
  }, { tree, name, styleCode, tabs });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(Array.from(document.images, (img) => img.decode()));
    await Promise.all(document.getAnimations().map((anim) => anim.finished));
  });
}

// 由移动浏览器派发触摸，读取编译后 WXML 实际绑定的方法名，逐个交给页面逻辑。
async function checkScrollKeepsDate(session, page, name, width) {
  const target = instance(name);
  target.onShow();
  for (const [dx,dy] of [[-100,0],[100,0],[0,-85]]) {
    const before = target.data.date;
    for (let i=0; i<=5; i++) {
      const point = { x:width / 2 + dx * i/4, y:148 + dy * i/4, id:1 };
      await session.send('Input.dispatchTouchEvent', {
        type:i===0 ? 'touchStart' : i===5 ? 'touchEnd' : 'touchMove',
        touchPoints:i===5 ? [] : [point],
      });
    }
    const events = await page.evaluate(() => window.touches.splice(0));
    assert.ok(!events.some((e) => /swipe/i.test(e.method)), name);
    for (const e of events) target[e.method](e);
    assert.equal(target.data.date,before,name+' 手势 '+dx+','+dy);
  }
}

async function main() {
  if (captures) fs.mkdirSync(captures, { recursive:true });
  const views = fixtures();
  const compile = new Function('global','window',compiler.wxmlToJs(root))({}, {});
  const styleCode = compiler.wxssToJs(root);
  const executablePath = process.env.CHROMIUM || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const browser = await chromium.launch({ executablePath });
  try {
    for (const [width, height] of [[320,460],[375,660],[390,740],[430,810]]) {
      const ctx = await browser.newContext({ viewport:{ width,height }, isMobile:true, hasTouch:true, deviceScaleFactor:2, reducedMotion:'reduce' });
      const page = await ctx.newPage();
      const session = await ctx.newCDPSession(page);
      for (const [id, view] of Object.entries(views)) {
        const named = { recipes:'recipes', 'recipes-fruit':'recipes', 'recipes-dish':'recipes', 'recipes-brand':'recipes', 'recipes-empty':'recipes',
          'food-tomato':'food', 'food-burger':'food', 'food-burger-nosauce':'food', 'food-missing':'food', 'recipe-egg':'recipe', 'recipe-mapo':'recipe', 'recipe-jiangxi':'recipe',
          'food-edit-tomato':'food-edit', 'food-edit-new':'food-edit', 'recipe-edit-egg':'recipe-edit', 'recipe-edit-new':'recipe-edit' }[id];
        const name = named || id.replace(/-(custom|meals|empty|long|filled|selected|rest|preview|choose|previous|backup|done|program|lower)$/, '');
        const tree = compile('pages/' + name + '/' + name + '.wxml')(view.data);
        const preview = name === 'poster' ? await page.evaluate(({draw, data}) => {
          const canvas = document.createElement('canvas');
          new Function('module', draw + ';return module.exports')({}).draw(canvas, data);
          return canvas.toDataURL();
        }, { draw:posterDraw, data:Poster.build(posters.full) }) : '';
        function embed(item) {
          if (item.attr && item.attr.src) {
            const file = item.attr.src;
            if (file === '__poster__') { item.attr.src = preview; return; }
            const type = file.endsWith('.svg') ? 'svg+xml' : file.endsWith('.jpg') ? 'jpeg' : file.endsWith('.webp') ? 'webp' : 'png';
            item.attr.src = 'data:image/' + type + ';base64,' + fs.readFileSync(path.join(root, file)).toString('base64');
          }
          for (const child of item.children || []) embed(child);
        }
        embed(tree);
        await render(page, name, tree, styleCode, tabs);
        const issue = await page.evaluate((CURRENT_ID) => {
          const rect = (el) => el.getBoundingClientRect();
          const errors = [];
          const labels = [...document.querySelectorAll('.focus-plot .bar-label,.focus-plot .goal-label')];
          for (const [i,label] of labels.entries()) {
            const a = rect(label);
            if (label.scrollWidth > label.clientWidth+1 || a.left < 0 || a.right > innerWidth ||
                labels.slice(i+1).some((next) => {
                  const b = rect(next);
                  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
                })) errors.push('标注溢出或重叠 ' + label.innerText);
          }
          if (document.documentElement.scrollWidth > innerWidth + 1) errors.push('页面溢出');
          for (const el of document.querySelectorAll('wx-input,wx-textarea,.tick-box,.cell,.meal-top,.metric,.btn-primary,.btn-ghost,.pill,.set-cell,.food-card,.dish-card,.macro-tile,.order-btn,.add-row,.cover-preview,.kcal-badge')) {
            const { left, width, right, height } = rect(el);
            if (left < -1 || right > innerWidth+1 || width <= 0 || height <= 0) errors.push(el.className);
          }
          for (const el of document.querySelectorAll('.macro-value,.macro-label,.food-kcal,.kcal-badge,.order-btn,.add-row,.mini-btn')) {
            if (el.scrollWidth > el.clientWidth + 1) errors.push('文字溢出 ' + el.className + ' ' + el.innerText);
          }
          const first = document.querySelector('.set-input');
          if (first && rect(first).bottom > innerHeight) errors.push('首组超出首屏 ' + rect(first).bottom);
          for (const el of document.querySelectorAll('.more,.btn-primary,.btn-ghost,.finish-action,.small-links .link,.rest-setup,.week-arrow,.date-title,.poster-link,.toggle,.stage,.area,.choice')) {
            if (el.scrollHeight > el.clientHeight+1 || rect(el).height > innerWidth * .15) errors.push('按钮换行 ' + el.className);
          }
          const dock = document.querySelector('.dock');
          if (dock) {
            const controls = [...document.querySelectorAll('wx-input,wx-textarea,.pick-row,.set-input,.bottom-action,.remove,wx-switch,.poster,.safety,.plan-tip,.lesson')];
            if (controls.some((el) => rect(el).bottom > document.documentElement.scrollHeight - rect(dock).height + 1)) {
              errors.push('滚到底后仍被底栏遮挡');
            }
          }
          if (first && dock && rect(first).bottom > rect(dock).top) errors.push('首组被计时条遮挡');
          const bar = document.querySelector('.tabbar');
          if (bar) {
            const br = rect(bar);
            if (br.left < -1 || br.right > innerWidth + 1) errors.push('底栏超出屏幕');
            if (Math.abs(br.bottom - innerHeight) > 1) errors.push('底栏未贴底 ' + br.bottom + '/' + innerHeight);
            const items = bar.querySelectorAll('.tab-item');
            if (items.length !== 6) errors.push('底栏项数 ' + items.length);
            for (const item of items) {
              const r = rect(item);
              if (r.width < 44 || r.height < 40) errors.push('底栏点击区过小 ' + r.width + 'x' + r.height);
            }
            const rootEl = document.querySelector('.has-tabbar');
            if (rootEl && rootEl.classList.contains('has-tabbar')) {
              const pad = parseFloat(getComputedStyle(rootEl).paddingBottom);
              if (pad < br.height - 1) errors.push('底部留白不足 ' + pad + ' < ' + br.height);
            }
            if (dock && rect(dock).bottom > br.top + 1) errors.push('底栏遮挡底部操作条');
          }
          if (['training','training-empty','meals','meals-long','insights','insights-meals','insights-empty','insights-long','calendar','profile','recipes','recipes-fruit','recipes-dish','recipes-empty'].includes(CURRENT_ID) && !document.querySelector('.tabbar')) {
            errors.push('缺少底部导航');
          }
          return errors;
        }, id);
        if (captures) await page.screenshot({
          path:path.join(captures, width+'-'+id+'.png'),
          fullPage: !(await page.locator('.dock').count()) && !['history','exercise','meals-long','guides'].includes(id),
        });
        assert.deepEqual(issue, [], id + ' @ ' + width + ': ' + issue);
        assert.ok((await page.locator('body').innerText()).trim().length > 8, id);
        if (id === 'poster') {
          assert.equal(await page.locator('.swatch').count(),0);
          assert.equal(await page.locator('.checked').count(),1);
          assert.equal(await page.locator('.toggle').filter({ hasText: '显示食物名称' }).count(),0);
          assert.ok((await page.locator('.poster').boundingBox()).width > width * .9);
          assert.equal(await page.locator('.dock .btn-primary').innerText(),'分享图片');
        }
        if (id === 'poster-empty') assert.equal(await page.locator('.poster,.dock').count(),0);
        if (id === 'guides') assert.equal(await page.locator('.area').count(),10);
        if (id === 'guides-program') assert.equal(await page.locator('.lesson').count(),5);
        if (id === 'guides-lower') assert.equal(await page.locator('.lesson').count(),8);
        if (name === 'guide') {
          assert.equal(await page.locator('.step').count(),3);
          assert.equal(await page.locator('.video').count(),view.data.cover ? 1 : 0);
        }
        if (['training','meals','insights'].includes(id)) assert.equal(await page.locator('.poster-link').count(),1);
        if (id === 'restore-preview') {
          assert.equal((await page.locator('.result').count()), 3);
          assert.ok((await page.locator('.confirm').innerText()).includes('3 条'));
        }
        if (id === 'restore-backup' || id === 'restore-done') {
          assert.equal(await page.locator('.comparison .after').count(),11);
          assert.equal(await page.locator('.warn').count(),1);
          const message = id === 'restore-backup' ? '替换并恢复全部数据' : '撤销本次恢复';
          assert.ok((await page.locator('body').innerText()).includes(message));
        }
        if (id === 'progress') {
          assert.ok((await page.locator('.plot .stroke').count()) >= 8);
          assert.ok((await page.locator('.stroke').first().boundingBox()).width > 5);
          assert.ok((await page.locator('.guide wx-text').first().boundingBox()).height < 25);
          assert.ok((await page.locator('.detail-row').count()) >= 8);
        }
        if (id === 'profile') {
          assert.equal(await page.locator('.share-button').count(),1);
          assert.ok((await page.locator('.share-button').innerText()).includes('不含个人记录'));
          assert.equal(await page.locator('.menu-title').filter({ hasText: '食谱与食材库' }).count(),0);
          assert.equal(await page.locator('.tab-item.on .tab-text').innerText(),'我的');
        }
        if (id === 'recipes') {
          assert.equal(await page.locator('.food-card').count(), foodCount(['vegetable']));
          assert.equal(await page.locator('.food-card .food-img').count(), foodCount(['vegetable']));
          assert.equal(await page.locator('.cat.active').innerText(),'蔬菜');
          assert.equal(await page.locator('.mode-tab.selected').innerText(),'食材营养');
        }
        if (id === 'recipes-fruit') {
          assert.equal(await page.locator('.food-card').count(), foodCount(['fruit']));
          assert.equal(await page.locator('.food-card .food-emoji').count(),0);
          assert.equal(await page.locator('.cat.active').innerText(),'水果');
        }
        if (id === 'recipes-dish') {
          assert.equal(await page.locator('.dish-card').count(), dishCount(['fatloss']));
          assert.equal(await page.locator('.dish-card .dish-img').count(), dishCount(['fatloss']));
          assert.equal(await page.locator('.mode-tab.selected').innerText(),'菜谱做法');
        }
        if (id === 'recipes-brand') {
          assert.equal(await page.locator('.food-card').count(), foodCount(['mcdonalds']));
          assert.equal(await page.locator('.food-card .food-img').count(), foodCount(['mcdonalds']));
          assert.equal(await page.locator('.cat.active').innerText(),'麦当劳');
          assert.ok((await page.locator('.food-basis').count()) >= 1);
        }
        if (id === 'recipes-empty') {
          assert.equal(await page.locator('.nothing').count(),1);
          assert.equal(await page.locator('.food-card').count(),0);
        }
        if (id === 'food-tomato') {
          assert.equal(await page.locator('.hero-card .detail-name').innerText(),'番茄');
          assert.equal(await page.locator('.hero-thumb .hero-img').count(),1);
          assert.equal(await page.locator('.macro-card .macro-tile').count(),3);
          assert.equal(await page.locator('.energy-legend .legend-item').count(),3);
          assert.ok((await page.locator('.micro-row').count()) >= 3);
          assert.equal(await page.locator('.portion-card .portion-log').count(),1);
          assert.equal(await page.locator('.dock .btn-primary').innerText(),'编辑食材');
        }
        if (id === 'food-burger') {
          assert.equal(await page.locator('.hero-card .detail-name').innerText(),'巨无霸');
          assert.ok((await page.locator('.hero-chips').innerText()).includes('每份'));
          assert.ok((await page.locator('.hero-serving').innerText()).includes('参考份量'));
          assert.equal(await page.locator('.portion-card .portion-log').count(),1);
          assert.equal(await page.locator('.sauce-card').count(),1);
          assert.equal(await page.locator('.sauce-switch').count(),1);
          assert.equal(await page.locator('.sauce-detail').count(),0);
          assert.equal(await page.locator('.sauce-on-tag').count(),0);
          assert.equal(await page.locator('.dock .btn-primary').innerText(),'编辑食材');
        }
        if (id === 'food-burger-nosauce') {
          assert.equal(await page.locator('.sauce-card .sauce-detail').count(),1);
          assert.ok((await page.locator('.sauce-detail').innerText()).includes('去酱后'));
          assert.ok((await page.locator('.macro-head').innerText()).includes('已去酱'));
          assert.ok((await page.locator('.sauce-switch.on').count()) === 1);
          assert.equal(await page.locator('.macro-card .macro-tile').count(),3);
          assert.equal(await page.locator('.portion-card .portion-log').count(),1);
        }
        if (id === 'food-missing') assert.equal(await page.locator('.missing').count(),1);
        if (id === 'recipe-egg') {
          assert.equal(await page.locator('.detail-cover .detail-cover-img').count(),1);
          assert.ok((await page.locator('.ing-row').count()) >= 5);
          assert.ok((await page.locator('.step-row').count()) >= 5);
          assert.equal(await page.locator('.macro-tiles .macro-tile').count(),4);
          assert.equal(await page.locator('.log-meal').count(),1);
          assert.equal(await page.locator('.dock .btn-primary').innerText(),'编辑菜谱');
        }
        if (id === 'recipe-mapo') {
          assert.ok((await page.locator('.ing-row').count()) >= 10);
          assert.ok((await page.locator('.step-row').count()) >= 7);
        }
        if (id === 'recipe-jiangxi') {
          assert.equal(await page.locator('.detail-name').innerText(), '南昌拌粉');
          assert.ok((await page.locator('.meta-chip').allInnerTexts()).includes('江西特色'));
          assert.ok((await page.locator('.step-row').count()) >= 5);
          assert.equal(await page.locator('.log-meal').count(), 1);
        }
        if (id === 'food-edit-tomato') {
          assert.equal(await page.locator('.cover-preview .cover-pic').count(),1);
          assert.equal(await page.locator('.dock .btn-primary').innerText(),'保存食材');
          assert.ok((await page.locator('.micro-edit').count()) >= 4);
        }
        if (id === 'food-edit-new') {
          assert.equal(await page.locator('.cover-preview .cover-emoji').count(),1);
          assert.equal(await page.locator('.micro-edit').count(),1);
        }
        if (id === 'recipe-edit-egg') {
          assert.equal(await page.locator('.ing-edit').count(),6);
          assert.equal(await page.locator('.step-edit').count(),6);
          assert.equal(await page.locator('.dock .btn-primary').innerText(),'保存菜谱');
        }
        if (id === 'recipe-edit-new') {
          assert.equal(await page.locator('.ing-edit').count(),1);
          assert.equal(await page.locator('.step-edit').count(),1);
        }
        if (id === 'meals') {
          assert.equal(await page.locator('.recipe-entry').count(),0);
          assert.equal(await page.locator('.tab-item.on .tab-text').innerText(),'饮食');
        }
        if (id === 'recipes') assert.equal(await page.locator('.tab-item.on .tab-text').innerText(),'食谱');
        if (id === 'calendar') {
          assert.equal(await page.locator('.tab-item.on .tab-text').innerText(),'家教');
          assert.equal(await page.locator('.cell').count(),35);
          assert.ok((await page.locator('.cell .cell-income').count()) >= 2);
        }
        if (id === 'training' || id === 'training-empty') assert.equal(await page.locator('.tab-item.on .tab-text').innerText(),'训练');
        if (id === 'insights' || id === 'insights-meals' || id === 'insights-empty' || id === 'insights-long') assert.equal(await page.locator('.tab-item.on .tab-text').innerText(),'月历');
        if (id === 'training-preview' || id === 'poster' || id === 'poster-empty') assert.equal(await page.locator('.tabbar').count(),0);
        if (id === 'training-rest') {
          // 组间休息计时条出现时临时替代底栏，避免两条底部栏上下堆叠。
          assert.equal(await page.locator('.tabbar').count(),0);
          assert.equal(await page.locator('.dock').count(),1);
        }
        if (id === 'training-preview') {
          assert.equal(await page.locator('.share-cover').count(),1);
          assert.equal(await page.locator('.training,.set-input,.week').count(),0);
        }
        if (id === 'training') {
          assert.ok((await page.locator('.suggest-set .option').count()) > 0);
          assert.equal(await page.locator('.more-dot').count(), view.data.items.length);
          const motion = () => page.evaluate(() => ({
            tick: getComputedStyle(document.querySelector('.tick-pop')).animationName,
            bar: getComputedStyle(document.querySelector('.fill')).transitionDuration,
            hint: getComputedStyle(document.querySelector('.suggest-set')).animationName,
          }));
          assert.deepEqual(await motion(), { tick: 'none', bar: '0s', hint: 'none' });
          await page.emulateMedia({ reducedMotion:'no-preference' });
          const normal = await motion();
          assert.equal(normal.tick, 'check-in');
          assert.equal(normal.hint, 'hint-in');
          assert.notEqual(normal.bar, '0s');
          await page.emulateMedia({ reducedMotion:'reduce' });
        }
        if (id === 'insights-meals') {
          assert.equal(await page.locator('.metric').count(),4);
          assert.equal(await page.locator('.column .bar-label').count(),7);
          assert.equal(await page.locator('.column.picked .bar-label').innerText(),'951');
          assert.ok((await page.locator('.threshold .goal-label').innerText()).includes('1900'));
          assert.equal(await page.locator('.overview-chart .bars').count(),31);
          assert.ok((await page.locator('.summary-kcal').innerText()).includes('千卡'));
          assert.ok((await page.locator('.picked-metric').innerText()).includes('951 千卡'));
        }
        if (id === 'insights-long') {
          assert.equal(await page.locator('.column.picked .bar-label').innerText(),'100999');
          assert.ok((await page.locator('.goal-label').innerText()).includes('99999.99'));
        }
        if (id === 'insights') {
          assert.equal(await page.locator('.cell').count(),31);
          assert.equal(await page.locator('.result-row').count(),3);
          assert.ok((await page.locator('.month-change').count()) >= 2);
          assert.equal(await page.locator('.cell.active .badge').count(),1);
          assert.equal(await page.locator('.calendar-grid .dot').count(),0);
          assert.equal(await page.locator('.markers .planned, .markers .extra, .badge.planned').count(),0);
          assert.equal(await page.locator('.markers .badge + .badge').count(),0);
          assert.equal(await page.locator('.legend, .legend-note').count(),0);
          assert.ok((await page.locator('.markers .badge').count()) > 0);
        }
        if (id === 'meal-edit-previous') {
          assert.equal(await page.locator('.suggest-filters > wx-view').count(),4);
          assert.equal(await page.locator('.suggest-filters .chosen').innerText(),'昨天');
        }
        if (id === 'meals') {
          assert.equal(await page.locator('.goal-status').count(),0);
          assert.equal(await page.locator('.goal-target').count(),3);
          assert.equal(await page.locator('.nutri-fill').count(),3);
          assert.ok(!(await page.locator('.macros').innerText()).includes('还差'));
          assert.equal(await page.locator('.amount').count(),9);
          assert.equal(await page.locator('.meal-energy').count(),2);
        }
        if (id === 'meal-edit') assert.equal(await page.locator('.suggest-row').count(),2);
        if (id === 'meal-edit-filled') assert.equal(await page.locator('.macro-inputs wx-input').first().innerText(),'17.76');
        if (['training','meals','insights'].includes(id)) await checkScrollKeepsDate(session,page,name,width);
      }
      console.log(width, 'px', Object.keys(views).length, '个页面状态通过');
      await session.detach();
      await ctx.close();
    }
  } finally { await browser.close(); }
}
main().catch((err) => { console.error(err); process.exitCode = 1; });
