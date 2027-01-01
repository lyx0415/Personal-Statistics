// 把 tools/recipe-data 下经过交叉核验的 JSON 合成为小程序内置数据。
// 用法：node tools/build-recipes.js [--check]
const fs = require('node:fs');
const path = require('node:path');

const dataDir = path.join(__dirname, 'recipe-data');
const outFile = path.join(__dirname, '../miniprogram/utils/recipe-seed.js');
const checkOnly = process.argv.includes('--check');
const SEED_VERSION = 32;
// 3.1.0 已内置的条目为 v31；本次新增的 30 项品牌快餐为 v32（仅追加，不重复旧条目）。
const NEW_V32 = new Set([
  'mcd-cheeseburger', 'mcd-double-cheeseburger', 'mcd-mcchicken', 'mcd-hash-brown', 'mcd-sausage-egg-mcmuffin', 'mcd-oreo-mcflurry',
  'kfc-nuggets', 'kfc-egg-tart', 'kfc-popcorn-chicken', 'kfc-orleans-wings', 'kfc-century-egg-congee', 'kfc-pepsi-medium',
  'bk-whopper-jr', 'bk-double-whopper', 'bk-potato-wedges', 'bk-chicken-strips', 'bk-sundae', 'bk-cone',
  'ph-seafood-pizza', 'ph-pepperoni-pizza', 'ph-clam-chowder', 'ph-potato-wedges', 'ph-tiramisu', 'ph-chicken-rice',
  'dm-potato-bacon-pizza', 'dm-margherita-pizza', 'dm-chicken-strips', 'dm-garlic-bread', 'dm-chocolate-lava-cake', 'dm-sundae',
]);

const foodCategories = [
  { id: 'vegetable', name: '蔬菜', emoji: '🥬' },
  { id: 'fruit', name: '水果', emoji: '🍎' },
  { id: 'meat', name: '肉禽', emoji: '🍗' },
  { id: 'seafood', name: '鱼虾水产', emoji: '🐟' },
  { id: 'eggdairy', name: '蛋奶', emoji: '🥚' },
  { id: 'legume', name: '豆制品', emoji: '🫘' },
  { id: 'staple', name: '主食碳水', emoji: '🍚' },
  { id: 'nuts', name: '坚果油脂', emoji: '🥜' },
  { id: 'mcdonalds', name: '麦当劳', emoji: '🍔' },
  { id: 'kfc', name: '肯德基', emoji: '🍗' },
  { id: 'burgerking', name: '汉堡王', emoji: '🍔' },
  { id: 'pizzahut', name: '必胜客', emoji: '🍕' },
  { id: 'dominos', name: '达美乐', emoji: '🍕' },
];
const brandIds = new Set(['mcdonalds', 'kfc', 'burgerking', 'pizzahut', 'dominos']);
const recipeCategories = [
  { id: 'homestyle', name: '家常菜', emoji: '🥘' },
  { id: 'fatloss', name: '减脂餐', emoji: '🥗' },
  { id: 'staple', name: '主食饭面', emoji: '🍜' },
  { id: 'breakfast', name: '早餐', emoji: '🍳' },
  { id: 'jiangxi', name: '江西特色', emoji: '🌶️' },
];
const foodIds = new Set(foodCategories.map((c) => c.id));
const recipeIds = new Set(recipeCategories.map((c) => c.id));
const problems = [];
const warnings = [];

function read(name) {
  const file = path.join(dataDir, name);
  if (!fs.existsSync(file)) {
    problems.push('缺少数据文件：' + name);
    return [];
  }
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  try {
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.items)) throw new Error('缺少 items 数组');
    return parsed.items;
  } catch (error) {
    problems.push(name + ' 解析失败：' + error.message);
    return [];
  }
}

const num = (v, label, id, { min = 0, max = 99999, required = true } = {}) => {
  if (v === '' || v == null) {
    if (required) problems.push(label + ' 缺少数值：' + id);
    return required ? 0 : '';
  }
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) {
    problems.push(label + ' 超出范围：' + id + ' = ' + v);
    return 0;
  }
  return Math.round(n * 100) / 100;
};
const text = (v, label, id, max, required = true) => {
  const s = String(v == null ? '' : v).trim();
  if (required && !s) problems.push(label + ' 为空：' + id);
  else if (s.length > max) problems.push(label + ' 过长：' + id);
  return s;
};
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---------- 食材 ----------
const foods = [];
const seenFood = new Set();
const foodFiles = [
  ['foods-a.json', 0], ['foods-b.json', 0], ['foods-c.json', 0],
  ['foods-d.json', 31], ['foods-e.json', 31],
  ['foods-brands-1.json', 31], ['foods-brands-2.json', 31],
];
for (const [file, baseVersion] of foodFiles) {
  for (const raw of read(file)) {
    const id = String(raw.id || '');
    if (!slug.test(id)) problems.push('食材 id 非法：' + id);
    if (seenFood.has(id)) problems.push('食材 id 重复：' + id);
    seenFood.add(id);
    if (!foodIds.has(raw.category)) problems.push('食材分类未知：' + id + ' / ' + raw.category);
    const brand = brandIds.has(raw.category);
    const basis = ['生', '熟', '干'].includes(raw.basis) ? raw.basis : brand && raw.basis === '份' ? '份' : '生';
    if (brand && raw.basis !== '份') problems.push('快餐食材计量状态应为「份」：' + id);
    if (!brand && raw.basis === '份') problems.push('普通食材不应使用「份」：' + id);
    const kcal = num(raw.kcal, '热量', id, { max: brand ? 2000 : 1000 });
    const carb = num(raw.carb, '碳水', id, { max: 300 });
    const protein = num(raw.protein, '蛋白', id, { max: 300 });
    const fat = num(raw.fat, '脂肪', id, { max: 300 });
    const fiber = num(raw.fiber, '纤维', id, { max: 100, required: false });
    // 4/9 估算只用于发现录入错误；高纤维、水分等会造成一定偏差。
    const calc = carb * 4 + protein * 4 + fat * 9;
    const drift = Math.abs(calc - kcal) / Math.max(kcal, calc, 1);
    if (drift > (brand ? 0.2 : 0.35)) {
      warnings.push('热量与三大营养素偏差 ' + Math.round(drift * 100) + '%：' + id + '（' + kcal + ' vs ' + calc.toFixed(1) + '）');
    }
    const micros = (Array.isArray(raw.micros) ? raw.micros : [])
      .map((m) => ({ name: String(m && m.name || '').trim(), amount: String(m && m.amount || '').trim(), note: String(m && m.note || '').trim() }))
      .filter((m) => m.name || m.amount || m.note);
    const minMicros = brand ? 1 : 3;
    if (micros.length < minMicros || micros.length > 8) problems.push('食材微量营养素数量应为 ' + minMicros + '–8 条：' + id + ' = ' + micros.length);
    if (micros.some((m) => !m.name || !m.amount)) problems.push('食材微量营养素缺少名称或含量：' + id);
    const sources = (Array.isArray(raw.sources) ? raw.sources : []).map((s) => String(s).trim()).filter(Boolean);
    if (sources.length < 2) problems.push('食材来源少于 2 个：' + id);
    const serving = brand ? text(raw.serving, '参考份量', id, 40) : '';
    let sauce;
    if (brand && raw.sauce && typeof raw.sauce === 'object') {
      const src = raw.sauce;
      const sauceName = String(src.name || '').trim();
      if (!sauceName) problems.push('酱料缺少名称：' + id);
      const sk = num(src.kcal, '酱料热量', id, { max: 1000 });
      const sc = num(src.carb, '酱料碳水', id, { max: 100 });
      const sp = num(src.protein, '酱料蛋白', id, { max: 100 });
      const sf = num(src.fat, '酱料脂肪', id, { max: 100 });
      if (sk > kcal || sc > carb || sp > protein || sf > fat) problems.push('酱料营养超过原值：' + id);
      const sCalc = sc * 4 + sp * 4 + sf * 9;
      if (sk && Math.abs(sCalc - sk) / Math.max(sk, sCalc, 1) > 0.35) {
        warnings.push('酱料热量与三大营养素偏差：' + id + '（' + sk + ' vs ' + sCalc.toFixed(1) + '）');
      }
      const sauceSources = (Array.isArray(src.sources) ? src.sources : []).map((x) => String(x).trim()).filter(Boolean);
      if (sauceSources.length < 2) problems.push('酱料来源少于 2 个：' + id);
      const sauceNote = String(src.note || '').trim();
      if (!sauceNote) problems.push('酱料缺少说明：' + id);
      sauce = { name: sauceName, kcal: sk, carb: sc, protein: sp, fat: sf, note: sauceNote, sources: sauceSources };
    }
    const item = {
      id,
      name: text(raw.name, '食材名', id, 24),
      alias: String(raw.alias == null ? '' : raw.alias).trim(),
      category: raw.category,
      emoji: String(raw.emoji || '🥄').trim(),
      basis,
      kcal, carb, protein, fat, fiber,
      micros,
      desc: String(raw.desc || '').trim(),
      tip: String(raw.tip || '').trim(),
      sources,
      image: '/images/foods/' + id + '.jpg',
    };
    if (brand) {
      item.serving = serving;
      if (raw.estimated === true) item.estimated = true;
      if (sauce) item.sauce = sauce;
    }
    const version = NEW_V32.has(id) ? SEED_VERSION : baseVersion;
    if (version) item.v = version;
    foods.push(item);
  }
}

// ---------- 菜谱 ----------
const dishes = [];
const seenDish = new Set();
const recipeFiles = [
  ['recipes-a.json', 0], ['recipes-b.json', 0],
  ['recipes-c.json', 31], ['recipes-d.json', 31],
];
for (const [file, version] of recipeFiles) {
  for (const raw of read(file)) {
    const id = String(raw.id || '');
    if (!slug.test(id)) problems.push('菜谱 id 非法：' + id);
    if (seenDish.has(id)) problems.push('菜谱 id 重复：' + id);
    seenDish.add(id);
    if (!recipeIds.has(raw.category)) problems.push('菜谱分类未知：' + id + ' / ' + raw.category);
    const n = raw.nutrition || {};
    const ingredients = (Array.isArray(raw.ingredients) ? raw.ingredients : []).map((x) => {
      const item = { name: String(x && x.name || '').trim(), amount: String(x && x.amount || '').trim() };
      if (x && x.foodId) item.foodId = String(x.foodId);
      if (!item.name || !item.amount) problems.push('菜谱配料不完整：' + id);
      if (/适量|少许|若干|一点/.test(item.amount)) problems.push('菜谱配料用量不精确：' + id + ' / ' + item.name);
      if (item.foodId && !seenFood.has(item.foodId)) warnings.push('菜谱配料引用了未知食材：' + id + ' / ' + item.foodId);
      return item;
    });
    const steps = (Array.isArray(raw.steps) ? raw.steps : []).map((s) => String(s == null ? '' : s).trim()).filter(Boolean);
    const tips = (Array.isArray(raw.tips) ? raw.tips : []).map((s) => String(s == null ? '' : s).trim()).filter(Boolean);
    if (ingredients.length < 2) problems.push('菜谱配料少于 2 项：' + id);
    if (steps.length < 4 || steps.length > 12) problems.push('菜谱步骤数量应为 4–12 步：' + id + ' = ' + steps.length);
    if (steps.some((s) => /适量|少许|若干|一点/.test(s))) problems.push('菜谱步骤含模糊用量：' + id);
    const servings = Number(raw.servings);
    if (!Number.isInteger(servings) || servings < 1 || servings > 12) problems.push('菜谱份数异常：' + id + ' = ' + raw.servings);
    const tags = (Array.isArray(raw.tags) ? raw.tags : []).map((s) => String(s).trim()).filter(Boolean);
    if (!tags.length || tags.length > 4) problems.push('菜谱标签数量应为 1–4 个：' + id);
    const nutrition = {
      kcal: num(n.kcal, '每份热量', id, { max: 3000, required: false }),
      protein: num(n.protein, '每份蛋白质', id, { max: 300, required: false }),
      carb: num(n.carb, '每份碳水', id, { max: 600, required: false }),
      fat: num(n.fat, '每份脂肪', id, { max: 300, required: false }),
    };
    const nCalc = Number(nutrition.carb) * 4 + Number(nutrition.protein) * 4 + Number(nutrition.fat) * 9;
    if (nutrition.kcal && nCalc && Math.abs(nCalc - nutrition.kcal) / Math.max(nutrition.kcal, nCalc) > 0.25) {
      warnings.push('菜谱营养估算偏差：' + id + '（' + nutrition.kcal + ' vs ' + nCalc.toFixed(1) + '）');
    }
    const item = {
      id,
      name: text(raw.name, '菜名', id, 24),
      category: raw.category,
      emoji: String(raw.emoji || '🍽️').trim(),
      tags,
      servings,
      time: String(raw.time || '').trim(),
      difficulty: ['简单', '中等', '进阶'].includes(raw.difficulty) ? raw.difficulty : '简单',
      intro: String(raw.intro || '').trim(),
      nutrition,
      ingredients,
      steps,
      tips: tips.slice(0, 5),
      image: '/images/recipes/' + id + '.jpg',
    };
    if (version) item.v = version;
    dishes.push(item);
  }
}

if (!checkOnly) {
  const lines = ['// 由 tools/build-recipes.js 根据 tools/recipe-data/*.json 生成，请勿手改。',
    '// 食材营养为每 100 g 可食部（快餐品牌按每份），每条的 sources 记录核对来源；菜谱 nutrition 为每份估算。',
    'module.exports = {',
    '  seedVersion: ' + SEED_VERSION + ',',
    '  foodCategories: ' + JSON.stringify(foodCategories) + ',',
    '  recipeCategories: ' + JSON.stringify(recipeCategories) + ',',
    '  foods: ['];
  foods.forEach((x) => lines.push('    ' + JSON.stringify(x) + ','));
  lines.push('  ],', '  recipes: [');
  dishes.forEach((x) => lines.push('    ' + JSON.stringify(x) + ','));
  lines.push('  ],', '};', '');
  fs.writeFileSync(outFile, lines.join('\n'), 'utf8');
}

console.log('食材', foods.length, '（分类 ' + foodCategories.map((c) => c.name + ' ' + foods.filter((f) => f.category === c.id).length).join(' / ') + '）');
console.log('菜谱', dishes.length, '（分类 ' + recipeCategories.map((c) => c.name + ' ' + dishes.filter((d) => d.category === c.id).length).join(' / ') + '）');
if (warnings.length) console.log('提示 ' + warnings.length + ' 条：\n  ' + warnings.join('\n  '));
if (problems.length) {
  console.error('错误 ' + problems.length + ' 条：\n  ' + problems.join('\n  '));
  process.exit(1);
}
if (!checkOnly) console.log('已写入', path.relative(process.cwd(), outFile), fs.statSync(outFile).size, 'bytes');
