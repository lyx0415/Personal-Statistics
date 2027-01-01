// 食谱栏目：食材营养库与菜谱的本地读写、校验、筛选与展示模型。内置数据见 recipe-seed.js。
// 持久化格式与 diary 的月记录分开存放，键为 recipe:foods / recipe:dishes。
const local = require('./local');
const Seed = require('./recipe-seed');

const KEYS = { food: 'recipe:foods', dish: 'recipe:dishes' };
const SEED_STATE_KEY = 'recipe:seed-state';
const SEED_VERSION = Number(Seed.seedVersion) || 32;
const LABELS = { food: '食材', dish: '菜谱' };
const BASIS = ['生', '熟', '干', '份'];
const DIFFICULTIES = ['简单', '中等', '进阶'];
const MAX_MICROS = 8;
const MAX_PANTRY = 30;
const MAX_STEPS = 20;
const MAX_TIPS = 5;

const foodCategories = Seed.foodCategories;
const recipeCategories = Seed.recipeCategories;
const seedIndex = {
  food: new Map(Seed.foods.map((x) => [x.id, x])),
  dish: new Map(Seed.recipes.map((x) => [x.id, x])),
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function seedList(type) { return type === 'food' ? Seed.foods : Seed.recipes; }
function categoryList(type) { return type === 'food' ? foodCategories : recipeCategories; }
function kindOf(type) {
  if (!KEYS[type]) throw new Error('未知食谱数据类型');
  return type;
}
function defaultImage(type, id) {
  const seed = seedIndex[type] && seedIndex[type].get(id);
  return seed && typeof seed.image === 'string' ? seed.image : '';
}

// 2.6 的内置封面是 .webp，部分手机微信 <image> 不显示。3.0 改为 .jpg，并把旧缓存路径平滑迁移。
function imagePath(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/^\/images\/(foods|recipes)\/([a-z0-9-]+)\.webp$/, '/images/$1/$2.jpg');
}

/* ---------- 存取 ---------- */
function seedState() {
  const raw = wx.getStorageSync(SEED_STATE_KEY);
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}
function markSeedApplied(type) {
  try {
    const state = seedState();
    state[type] = SEED_VERSION;
    local.write(SEED_STATE_KEY, state);
  } catch (error) { /* 状态写入失败不阻塞读取，下次再补 */ }
}
function normalizeStored(list) {
  return list.filter((x) => x && typeof x === 'object' && typeof x.id === 'string').map((x) => {
    const image = imagePath(x.image);
    return image === x.image ? x : { ...x, image };
  });
}
// 3.1 新增的内置食材与菜谱（v === SEED_VERSION）在旧版本本机库上追加；
// 旧条目（含用户改过的、删掉的、自建的与已排序的）原样保留，不重复添加。
function load(type) {
  kindOf(type);
  const key = KEYS[type];
  const raw = wx.getStorageSync(key);
  if (raw === '' || raw === null || raw === undefined) {
    // 首次进入把内置库复制到本机，之后所有增删改都直接写本机。
    const seeded = clone(seedList(type));
    local.write(key, seeded);
    markSeedApplied(type);
    return seeded;
  }
  if (!Array.isArray(raw)) throw new Error(LABELS[type] + '库数据格式异常，无法读取');
  const list = normalizeStored(raw);
  const applied = Number(seedState()[type]) || 30;
  if (applied >= SEED_VERSION) return list;
  const ids = new Set(list.map((x) => x.id));
  // applied 30 及更早：补齐 v31 与 v32；applied 31：只追加 v32。已收到过的版本不重复追加，用户删掉的不会补回。
  const minVersion = applied >= 31 ? 32 : 31;
  let next = list;
  let changed = false;
  if (type === 'food') {
    // 3.1.0 的本机快餐条目没有酱料字段：仅补 sauce 元数据，用户改过的名称/数值/排序保持原样。
    const sauces = new Map(seedList('food').filter((x) => x.sauce && x.sauce.name).map((x) => [x.id, x.sauce]));
    next = next.map((x) => {
      if (!x.sauce && sauces.has(x.id)) { changed = true; return { ...x, sauce: clone(sauces.get(x.id)) }; }
      return x;
    });
  }
  const incoming = seedList(type).filter((x) => (Number(x.v) || 0) >= minVersion && !ids.has(x.id)).map(clone);
  if (incoming.length) { next = next.concat(incoming); changed = true; }
  if (changed) local.write(key, next);
  markSeedApplied(type);
  return next;
}
function write(type, list) { local.write(KEYS[type], list); }
function get(type, id) { return load(type).find((x) => x.id === id) || null; }
function count(type) { return load(type).length; }
function defaultCount(type) { kindOf(type); return seedList(type).length; }

// 只读计数，不触发首次落盘；用于饮食页入口等只需要显示数量的场景。
function peekCount(type) {
  kindOf(type);
  const raw = wx.getStorageSync(KEYS[type]);
  if (raw === '' || raw === null || raw === undefined) return seedList(type).length;
  if (!Array.isArray(raw)) throw new Error(LABELS[type] + '库数据格式异常，无法读取');
  return raw.filter((x) => x && typeof x === 'object' && typeof x.id === 'string').length;
}

function remove(type, id) {
  const list = load(type);
  const item = list.find((x) => x.id === id);
  if (!item) return null;
  write(type, list.filter((x) => x.id !== id));
  return item;
}

// delta 为 -1 上移、1 下移；越界时返回 null，不写入。
function move(type, id, delta) {
  const list = load(type);
  const i = list.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return null;
  const next = list.slice();
  const [item] = next.splice(i, 1);
  next.splice(j, 0, item);
  write(type, next);
  return j;
}

function resetDefaults(type) {
  const seeded = clone(seedList(type));
  write(type, seeded);
  markSeedApplied(type);
  return seeded;
}

/* ---------- 校验 ---------- */
function fail(message) { throw new Error(message); }
function clean(value, max, label) {
  const s = String(value == null ? '' : value).trim();
  if (s.length > max) fail(label + '不能超过 ' + max + ' 个字');
  return s;
}
function numberField(value, label, { max, required = true, integer = false }) {
  const s = String(value == null ? '' : value).trim();
  if (!s) {
    if (required) fail('请填写' + label);
    return '';
  }
  if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(s)) fail(label + '请填写 0–' + max + ' 的数字');
  const n = Number(s);
  if (n > max || (integer && !Number.isInteger(n))) fail(label + '需为 0–' + max + (integer ? ' 的整数' : ' 之间的数字'));
  return Math.round(n * 100) / 100;
}
function emojiField(value) {
  const s = clean(value, 12, '代表表情');
  if (s && Array.from(s).length > 3) fail('代表表情请只填 1 个');
  return s;
}

function normalizeMicros(list) {
  const rows = Array.isArray(list) ? list : [];
  if (rows.length > MAX_MICROS) fail('微量营养素最多记录 ' + MAX_MICROS + ' 项');
  const out = [];
  rows.forEach((m, i) => {
    const name = clean(m && m.name, 16, '营养素名称');
    const amount = clean(m && m.amount, 20, '营养素含量');
    const note = clean(m && m.note, 40, '营养素说明');
    if (!name && !amount && !note) return;
    if (!name) fail('第 ' + (i + 1) + ' 项营养素缺少名称');
    if (!amount) fail('第 ' + (i + 1) + ' 项营养素缺少每 100 g 含量');
    out.push({ name, amount, note });
  });
  return out;
}

function normalizeFood(form) {
  const name = clean(form.name, 24, '食材名称');
  if (!name) fail('请填写食材名称');
  if (!foodCategories.some((c) => c.id === form.category)) fail('请选择食材分类');
  const basis = BASIS.includes(form.basis) ? form.basis : '生';
  // 普通食材按每 100 g（上限 100 g/100 g），按份记录的快餐与套餐上限放宽。
  const cap = basis === '份' ? 300 : 100;
  return {
    name,
    alias: clean(form.alias, 50, '别名'),
    category: form.category,
    emoji: emojiField(form.emoji) || '🥄',
    basis,
    serving: clean(form.serving, 40, '参考份量'),
    kcal: numberField(form.kcal, '热量', { max: basis === '份' ? 2000 : 1000 }),
    carb: numberField(form.carb, '碳水', { max: cap }),
    protein: numberField(form.protein, '蛋白质', { max: cap }),
    fat: numberField(form.fat, '脂肪', { max: cap }),
    fiber: numberField(form.fiber, '膳食纤维', { max: 100, required: false }),
    micros: normalizeMicros(form.micros),
    desc: clean(form.desc, 200, '简介'),
    tip: clean(form.tip, 100, '小贴士'),
  };
}

function parseTags(value) {
  const raw = Array.isArray(value) ? value : String(value == null ? '' : value).split(/[,，、\s]+/);
  const tags = [];
  raw.forEach((x) => {
    const t = String(x == null ? '' : x).trim();
    if (t && !tags.includes(t)) tags.push(t);
  });
  if (tags.length > 4) fail('标签最多 4 个');
  tags.forEach((t) => { if (t.length > 8) fail('单个标签不能超过 8 个字'); });
  return tags;
}
function normalizeIngredients(list) {
  const rows = Array.isArray(list) ? list : [];
  const out = [];
  rows.forEach((x, i) => {
    const name = clean(x && x.name, 20, '配料名称');
    const amount = clean(x && x.amount, 24, '配料用量');
    if (!name && !amount) return;
    if (!name) fail('第 ' + (i + 1) + ' 样配料缺少名称');
    if (!amount) fail('第 ' + (i + 1) + ' 样配料缺少用量（克、毫升或个数）');
    const row = { name, amount };
    if (x && typeof x.foodId === 'string' && x.foodId) row.foodId = x.foodId;
    out.push(row);
  });
  if (!out.length) fail('请至少填写 1 样配料');
  if (out.length > MAX_PANTRY) fail('配料最多 ' + MAX_PANTRY + ' 项');
  return out;
}
function normalizeSteps(list) {
  const rows = Array.isArray(list) ? list : String(list == null ? '' : list).split('\n');
  const out = [];
  rows.forEach((s, i) => {
    const t = clean(s, 160, '第 ' + (i + 1) + ' 步');
    if (t) out.push(t);
  });
  if (!out.length) fail('请至少填写 1 个步骤');
  if (out.length > MAX_STEPS) fail('步骤最多 ' + MAX_STEPS + ' 步');
  return out;
}
function normalizeTips(list) {
  const rows = Array.isArray(list) ? list : String(list == null ? '' : list).split('\n');
  const out = [];
  rows.forEach((s) => {
    const t = clean(s, 80, '小贴士');
    if (t) out.push(t);
  });
  if (out.length > MAX_TIPS) fail('小贴士最多 ' + MAX_TIPS + ' 条');
  return out;
}

function normalizeDish(form) {
  const name = clean(form.name, 24, '菜名');
  if (!name) fail('请填写菜名');
  if (!recipeCategories.some((c) => c.id === form.category)) fail('请选择菜谱分类');
  const rawServings = String(form.servings == null ? '' : form.servings).trim();
  const servings = rawServings === '' ? 1 : numberField(rawServings, '份数', { max: 12, integer: true });
  if (servings < 1) fail('份数需为 1–12 的整数');
  const tags = parseTags(form.tags);
  const category = recipeCategories.find((c) => c.id === form.category);
  const n = form.nutrition || {};
  return {
    name,
    category: form.category,
    emoji: emojiField(form.emoji) || '🍽️',
    tags: tags.length ? tags : [category.name],
    servings,
    time: clean(form.time, 12, '耗时') || '未注明',
    difficulty: DIFFICULTIES.includes(form.difficulty) ? form.difficulty : '简单',
    intro: clean(form.intro, 120, '简介'),
    nutrition: {
      kcal: numberField(n.kcal, '每份热量', { max: 3000, required: false }),
      protein: numberField(n.protein, '每份蛋白质', { max: 300, required: false }),
      carb: numberField(n.carb, '每份碳水', { max: 600, required: false }),
      fat: numberField(n.fat, '每份脂肪', { max: 300, required: false }),
    },
    ingredients: normalizeIngredients(form.ingredients),
    steps: normalizeSteps(form.steps),
    tips: normalizeTips(form.tips),
  };
}

/* ---------- 保存 ---------- */
function cleanImage(type, id, form, old) {
  const raw = imagePath(clean(form && form.image, 300, '图片路径'));
  // 留空表示使用内置图；自建条目没有内置图时保持表情图块。
  return raw || defaultImage(type, id) || imagePath(old && old.image);
}

function saveFood(id, form) {
  const fields = normalizeFood(form || {});
  const list = load('food');
  const index = id ? list.findIndex((x) => x.id === id) : -1;
  if (id && index === -1) fail('食材不存在或已删除');
  if (index === -1) {
    const item = { id: 'f-' + local.uid(), ...fields, sources: [], image: cleanImage('food', '', form, null) };
    list.unshift(item);
    write('food', list);
    return item;
  }
  const old = list[index];
  const item = { ...old, ...fields, sources: Array.isArray(old.sources) ? old.sources : [],
    image: cleanImage('food', old.id, form, old) };
  list[index] = item;
  write('food', list);
  return item;
}

function saveDish(id, form) {
  const fields = normalizeDish(form || {});
  const list = load('dish');
  const index = id ? list.findIndex((x) => x.id === id) : -1;
  if (id && index === -1) fail('菜谱不存在或已删除');
  if (index === -1) {
    const item = { id: 'd-' + local.uid(), ...fields, image: cleanImage('dish', '', form, null) };
    list.unshift(item);
    write('dish', list);
    return item;
  }
  const old = list[index];
  const item = { ...old, ...fields, image: cleanImage('dish', old.id, form, old) };
  list[index] = item;
  write('dish', list);
  return item;
}

/* ---------- 筛选 ---------- */
function compact(value) { return String(value == null ? '' : value).toLowerCase().replace(/\s+/g, ''); }
function catName(type, id) {
  const hit = categoryList(type).find((c) => c.id === id);
  return hit ? hit.name : '';
}

function filterFoods(list, { category = '', search = '' } = {}) {
  const q = compact(search);
  return list.filter((item) => {
    if (category && item.category !== category) return false;
    if (!q) return true;
    const micros = Array.isArray(item.micros) ? item.micros : [];
    const hay = compact([item.name, item.alias, catName('food', item.category), micros.map((m) => m.name).join(' ')].join(' '));
    return hay.includes(q);
  });
}

function filterDishes(list, { category = '', search = '' } = {}) {
  const q = compact(search);
  return list.filter((item) => {
    if (category && item.category !== category) return false;
    if (!q) return true;
    const ingredients = Array.isArray(item.ingredients) ? item.ingredients : [];
    const hay = compact([item.name, (item.tags || []).join(' '), catName('dish', item.category),
      ingredients.map((x) => x.name).join(' ')].join(' '));
    return hay.includes(q);
  });
}

/* ---------- 展示模型 ---------- */
function fmt(value) {
  if (value === '' || value === null || value === undefined) return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return String(Math.round(n * 100) / 100);
}

function foodCard(item) {
  const micros = Array.isArray(item.micros) ? item.micros : [];
  const first = micros[0];
  return {
    id: item.id,
    name: item.name || '未命名食材',
    emoji: item.emoji || '🥄',
    category: item.category || '',
    catName: catName('food', item.category) || '未分类',
    cover: imagePath(item.image),
    kcalText: fmt(item.kcal),
    carbText: fmt(item.carb),
    proteinText: fmt(item.protein),
    fatText: fmt(item.fat),
    microLine: first && first.name ? first.name + (first.amount ? ' ' + first.amount : '') : '',
    basisText: item.basis === '份' ? '每份' : '每 100 g',
    serving: item.serving || '',
    estimated: item.estimated === true,
    isBuiltin: seedIndex.food.has(item.id),
  };
}

function energyShares(item) {
  const parts = [
    { key: 'carb', kcal: Math.max(0, Number(item.carb) || 0) * 4 },
    { key: 'protein', kcal: Math.max(0, Number(item.protein) || 0) * 4 },
    { key: 'fat', kcal: Math.max(0, Number(item.fat) || 0) * 9 },
  ];
  const total = parts.reduce((sum, p) => sum + p.kcal, 0);
  return parts.map((p) => ({ key: p.key, pct: total > 0 ? Math.round(p.kcal / total * 100) : 0 }));
}

function foodDetail(item) {
  const card = foodCard(item);
  const micros = (Array.isArray(item.micros) ? item.micros : [])
    .filter((m) => m && (m.name || m.amount || m.note))
    .map((m) => ({ name: m.name || '', amount: m.amount || '', note: m.note || '' }));
  const shares = energyShares(item);
  const basis = item.basis || '生';
  const perServing = basis === '份';
  const kcal = fmt(item.kcal);
  const carb = fmt(item.carb);
  const protein = fmt(item.protein);
  const fat = fmt(item.fat);
  const base = { kcal, carb, protein, fat, shares, hasEnergy: shares.some((x) => x.pct > 0) };
  let sauce = null;
  let noSauce = null;
  if (item.sauce && typeof item.sauce === 'object') {
    const sk = Math.max(0, Number(item.sauce.kcal) || 0);
    const sc = Math.max(0, Number(item.sauce.carb) || 0);
    const sp = Math.max(0, Number(item.sauce.protein) || 0);
    const sf = Math.max(0, Number(item.sauce.fat) || 0);
    if (sk || sc || sp || sf) {
      const round1 = (v) => Math.round(v * 10) / 10;
      const left = {
        kcal: fmt(Math.max(0, (Number(item.kcal) || 0) - sk)),
        carb: fmt(Math.max(0, round1((Number(item.carb) || 0) - sc))),
        protein: fmt(Math.max(0, round1((Number(item.protein) || 0) - sp))),
        fat: fmt(Math.max(0, round1((Number(item.fat) || 0) - sf))),
      };
      const leftShares = energyShares({ carb: left.carb, protein: left.protein, fat: left.fat });
      sauce = {
        name: String(item.sauce.name || '酱料'),
        kcal: fmt(sk), carb: fmt(sc), protein: fmt(sp), fat: fmt(sf),
        note: item.sauce.note || '',
        sources: Array.isArray(item.sauce.sources) ? item.sauce.sources.filter(Boolean) : [],
      };
      noSauce = { ...left, shares: leftShares, hasEnergy: leftShares.some((x) => x.pct > 0) };
    }
  }
  return {
    ...card,
    alias: item.alias || '',
    basis,
    perServing,
    basisLabel: perServing ? '每份' : '每 100 g · ' + basis,
    macroBasis: perServing ? '每份' : '每 100 g 可食部',
    serving: item.serving || '',
    servingLine: perServing ? '参考份量 ' + (item.serving || '1 份') : '',
    estimated: item.estimated === true,
    portionLabel: perServing ? '份数' : '克数',
    portionUnit: perServing ? '份' : 'g',
    defaultPortion: perServing ? '1' : '100',
    kcal,
    carb,
    protein,
    fat,
    fiber: fmt(item.fiber),
    hasFiber: item.fiber !== '' && item.fiber !== null && item.fiber !== undefined,
    hasEnergy: shares.some((s) => s.pct > 0),
    shares,
    base,
    sauce,
    noSauce,
    hasSauce: !!sauce,
    micros,
    desc: item.desc || '',
    tip: item.tip || '',
    sources: Array.isArray(item.sources) ? item.sources : [],
    customImage: !!card.cover && card.cover !== defaultImage('food', item.id),
  };
}

function dishCard(item) {
  const n = item.nutrition || {};
  const tags = Array.isArray(item.tags) ? item.tags : [];
  return {
    id: item.id,
    name: item.name || '未命名菜谱',
    emoji: item.emoji || '🍽️',
    category: item.category || '',
    catName: catName('dish', item.category) || '未分类',
    cover: imagePath(item.image),
    tags,
    time: item.time || '未注明',
    difficulty: item.difficulty || '简单',
    servings: Number(item.servings) || 1,
    intro: item.intro || '',
    kcalText: fmt(n.kcal),
    proteinText: fmt(n.protein),
    carbText: fmt(n.carb),
    fatText: fmt(n.fat),
    isBuiltin: seedIndex.dish.has(item.id),
  };
}

function dishDetail(item) {
  const card = dishCard(item);
  const n = item.nutrition || {};
  const ingredients = (Array.isArray(item.ingredients) ? item.ingredients : []).map((x, i) => ({
    index: i + 1, name: x.name || '', amount: x.amount || '',
  }));
  const steps = (Array.isArray(item.steps) ? item.steps : []).map((text, i) => ({ index: i + 1, text }));
  const tips = Array.isArray(item.tips) ? item.tips.filter(Boolean) : [];
  return {
    ...card,
    intro: item.intro || '',
    hasNutrition: [n.kcal, n.protein, n.carb, n.fat].some((v) => v !== '' && v !== null && v !== undefined),
    nutrition: { kcal: fmt(n.kcal), protein: fmt(n.protein), carb: fmt(n.carb), fat: fmt(n.fat) },
    ingredients,
    steps,
    tips,
    customImage: !!card.cover && card.cover !== defaultImage('dish', item.id),
  };
}

/* ---------- 编辑辅助 ---------- */
// 编辑页表单：数字统一转成输入框文本，空项保留空串。
function foodForm(item) {
  const x = item || {};
  const text = (v) => (v === '' || v === null || v === undefined ? '' : String(v));
  const micros = Array.isArray(x.micros) && x.micros.length
    ? x.micros.map((m) => ({ name: m.name || '', amount: m.amount || '', note: m.note || '' }))
    : [{ name: '', amount: '', note: '' }];
  return {
    name: x.name || '', alias: x.alias || '', category: x.category || foodCategories[0].id,
    emoji: x.emoji || '', basis: x.basis || '生', serving: x.serving || '',
    kcal: text(x.kcal), carb: text(x.carb), protein: text(x.protein), fat: text(x.fat), fiber: text(x.fiber),
    micros, desc: x.desc || '', tip: x.tip || '', image: x.image || '',
  };
}

function dishForm(item) {
  const x = item || {};
  const text = (v) => (v === '' || v === null || v === undefined ? '' : String(v));
  const n = x.nutrition || {};
  const ingredients = Array.isArray(x.ingredients) && x.ingredients.length
    ? x.ingredients.map((row) => ({ name: row.name || '', amount: row.amount || '', foodId: row.foodId || '' }))
    : [{ name: '', amount: '', foodId: '' }];
  const steps = Array.isArray(x.steps) && x.steps.length ? x.steps.slice() : [''];
  return {
    name: x.name || '', category: x.category || recipeCategories[0].id, emoji: x.emoji || '',
    tags: Array.isArray(x.tags) ? x.tags.join('、') : '',
    servings: text(x.servings || 1), time: x.time || '', difficulty: x.difficulty || '简单',
    intro: x.intro || '',
    nutrition: { kcal: text(n.kcal), protein: text(n.protein), carb: text(n.carb), fat: text(n.fat) },
    ingredients, steps,
    tips: Array.isArray(x.tips) ? x.tips.join('\n') : '',
    image: x.image || '',
  };
}

/* ---------- 本机图片 ---------- */
function keepImage(tempFilePath) {
  return new Promise((resolve, reject) => {
    if (!tempFilePath) return reject(new Error('未选择图片'));
    if (!wx.saveFile) return reject(new Error('当前微信版本不支持保存图片'));
    wx.saveFile({
      tempFilePath,
      success: (res) => (res && res.savedFilePath ? resolve(res.savedFilePath) : reject(new Error('图片保存失败，请重试'))),
      fail: () => reject(new Error('图片保存失败，请检查存储后重试')),
    });
  });
}

// 只清理通过本机相册保存的图片，内置图片路径以 /images/ 开头永不删除。
function dropImage(path) {
  if (!path || typeof path !== 'string' || path.indexOf('/images/') === 0) return;
  if (!wx.removeSavedFile) return;
  try { wx.removeSavedFile({ filePath: path, fail() {} }); } catch (err) { /* 清理失败不影响主流程 */ }
}

// 按克数（每 100 g 食材）或份数（快餐品牌每份）换算，供食材详情页份量换算、去酱与记入饮食使用。
function scaleValues(values, basis, raw) {
  if (!values) return null;
  const s = String(raw == null ? '' : raw).trim();
  if (!/^\d{1,5}(?:\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  if (!(n > 0)) return null;
  const factor = basis === '份' ? n : n / 100;
  const one = (v) => Math.round((Number(v) || 0) * factor * 10) / 10;
  return {
    kcal: Math.round((Number(values.kcal) || 0) * factor),
    carb: one(values.carb), protein: one(values.protein), fat: one(values.fat),
    factor,
  };
}
function scalePortion(item, raw) {
  return item ? scaleValues(item, item.basis, raw) : null;
}

module.exports = {
  KEYS, SEED_STATE_KEY, SEED_VERSION, BASIS, DIFFICULTIES, MAX_MICROS, MAX_PANTRY, MAX_STEPS, MAX_TIPS,
  foodCategories, recipeCategories,
  load, peekCount, get, count, defaultCount, saveFood, saveDish, remove, move, resetDefaults, defaultImage,
  filterFoods, filterDishes, foodCard, foodDetail, dishCard, dishDetail,
  foodForm, dishForm, energyShares, catName, fmt, parseTags, imagePath, scalePortion, scaleValues,
  keepImage, dropImage,
};
