# 食谱库数据采集规范（供数据采集子任务使用）

目标：为微信小程序「日常记录」的「食谱」栏目采集**可直接使用**的 JSON 数据。
所有输出目录：`C:/Users/lyx/Desktop/test/WORK/.recipe-data/`。只写下面指定的 JSON 文件，不要修改项目其他文件。

## 一、食材 JSON 规范

文件结构（所有食材文件统一用 `{"items": [...]}`，每个条目必须带 `category` 字段；分类 id 见规范清单）：

```json
{
  "items": [
    {
      "id": "tomato",
      "name": "番茄",
      "category": "vegetable",
      "alias": "西红柿、洋柿子",
      "emoji": "🍅",
      "basis": "生",
      "kcal": 18,
      "carb": 3.9,
      "protein": 0.9,
      "fat": 0.2,
      "fiber": 1.2,
      "micros": [
        { "name": "维生素C", "amount": "14 mg", "note": "约为成人每日参考摄入量的 14%" },
        { "name": "钾", "amount": "179 mg", "note": "有助于维持正常血压" },
        { "name": "番茄红素", "amount": "约 2.6 mg", "note": "脂溶性抗氧化物，加热后更易吸收" }
      ],
      "desc": "40–70 字简洁介绍：口感、营养特点、适合怎么吃。",
      "tip": "20–40 字选购、烹饪或搭配提示。",
      "sources": ["中国食物成分表（第6版）", "USDA FoodData Central: Tomatoes, red, ripe, raw"]
    }
  ]
}
```

字段要求：

- `id`：小写英文/数字/连字符 slug，**必须使用规范清单里给定的 id**。
- `name`：常用中文名（2–6 字），可带常见别名在 `alias` 中，用顿号分隔。
- `emoji`：单个能代表该食材的 emoji（从规范清单取，不要改）。
- `basis`：`生` / `熟` / `干`（见清单，每项已标注；未标注的一律为「生」）。
- `kcal`：每 100 g 可食部热量（千卡，整数）。
- `carb` `protein` `fat` `fiber`：每 100 g 可食部克数，保留 1 位小数（0 可写 0）。数值要与 `kcal` 基本自洽（碳水、蛋白质各 4 kcal/g，脂肪 9 kcal/g；膳食纤维、水分、有机酸等会造成 ≤30% 偏差，属正常）。
- `micros`：3–6 条**该食材最有代表性的**维生素、矿物质或其他重要营养素（如番茄红素、花青素、Omega-3、叶酸、钾、铁、钙、维生素 C、维生素 A/β-胡萝卜素、维生素 E、B 族、锌、硒、碘等）。`amount` 写明数值和单位（每 100 g），`note` 用 15–25 字说明作用或特点。数字要合理，不编造。
- `desc`：40–70 字，通俗、信息密度高，不写「富含营养」这类空话。
- `tip`：20–40 字实用建议。
- `sources`：至少 2 个独立来源（如 中国食物成分表第6版 / 中国居民膳食指南 / USDA FoodData Central / 台湾食品成分数据库 / 丁香医生 / 薄荷健康 等），可附英文数据库条目名。若来源数值有差异，以中国食物成分表/USDA 为主，取常见值或中位值。

## 二、食谱 JSON 规范

文件结构（所有食谱文件统一用 `{"items": [...]}`，每个条目必须带 `category` 字段；分类 id：`homestyle` 家常菜、`fatloss` 减脂餐、`staple` 主食饭面、`breakfast` 早餐）：

```json
{
  "items": [
    {
      "id": "tomato-egg",
      "name": "番茄炒蛋",
      "category": "homestyle",
      "emoji": "🍅",
      "tags": ["快手", "下饭", "高蛋白"],
      "servings": 2,
      "time": "15 分钟",
      "difficulty": "简单",
      "intro": "30–50 字：风味特点 + 成功关键。",
      "nutrition": { "kcal": 320, "protein": 18, "carb": 12, "fat": 22 },
      "ingredients": [
        { "name": "番茄", "amount": "300 g", "foodId": "tomato" },
        { "name": "鸡蛋", "amount": "3 个（约 150 g）", "foodId": "egg" },
        { "name": "食用油", "amount": "15 g" },
        { "name": "盐", "amount": "2 g" },
        { "name": "白糖", "amount": "3 g" }
      ],
      "steps": [
        "番茄洗净切滚刀块；鸡蛋加 1 g 盐打散备用。",
        "中火空锅预热 30 秒，倒 10 g 油，转中大火倒入蛋液，8 秒后轻推，炒至刚凝固（约 40 秒）盛出。",
        "锅内补 5 g 油，中火下番茄翻炒 1 分钟至出汁，加白糖 3 g、盐 1 g 炒匀。",
        "倒回鸡蛋，大火快速翻炒 15 秒，让蛋块裹上汤汁即关火装盘。"
      ],
      "tips": ["番茄选熟透的更出汁；鸡蛋刚凝固就盛出，回锅后不老。"]
    }
  ]
}
```

字段要求：

- `id`：小写英文 slug（如 `tomato-egg`、`kung-pao-chicken`）。
- `name`：菜名（常用叫法）。
- `emoji`：一个代表菜的 emoji（如 🍅 🥦 🍚 🍗 🥩 🐟 🦐 🍳 🥘 🍲 🍜 🍝 🥗 🥪 🥞 🍠 🥔 🌽 🍄 🥬 🍆 🫑 🌶️ 🥚 🥛）。同一道菜不要跟食材图混淆没关系。
- `tags`：2–3 个标签，从「快手 / 下饭 / 高蛋白 / 低脂 / 减脂 / 高纤维 / 新手友好 / 下饭 / 一锅出 / 汤羹 / 早餐」等里选。
- `servings`：份数（1–4 整数），`nutrition` 按**每份**估算。
- `time`：总耗时（如「15 分钟」「40 分钟」）。
- `difficulty`：`简单` / `中等` / `进阶`。
- `intro`：30–50 字，写清风味和关键点。
- `nutrition`：每份热量（kcal，整数）与三大营养素克数（整数或 1 位小数）。**必须按 `ingredients` 中食材可食部重量、油和调料用量估算**（可用规范清单里的食材数据换算），写明估算逻辑在自检时核对。
- `ingredients`：主料和调料**全部列出**，用量要精确到 `g` / `ml` / `个`（可括注约等于多少克）。食材名后能对应食材库的尽量带 `foodId`（必须来自规范清单）。
- `steps`：**5–9 步**，每步一句话、≤55 字，顺序即操作顺序。**每步必须可执行**：写清放什么、放多少（g/ml/个）、什么火候（小火/中小火/中火/中大火/大火；烤箱/空气炸锅写温度）、多长时间（秒/分钟）。第一步备料，最后一步装盘。不要把多个关键动作糊成一句，也不要写「适量」「少许」。
- `tips`：1–3 条，每条 ≤40 字，写容易翻车的点或替换建议。

## 三、规范食材清单（id · 名称 · 分类 · 基准 · emoji）

### 蔬菜 vegetable（18）
| id | 名称 | basis | emoji |
|---|---|---|---|
| tomato | 番茄（西红柿） | 生 | 🍅 |
| broccoli | 西兰花 | 生 | 🥦 |
| spinach | 菠菜 | 生 | 🥬 |
| cucumber | 黄瓜 | 生 | 🥒 |
| carrot | 胡萝卜 | 生 | 🥕 |
| lettuce | 生菜 | 生 | 🥗 |
| napa-cabbage | 大白菜 | 生 | 🥬 |
| celery | 芹菜 | 生 | 🌿 |
| green-pepper | 青椒 | 生 | 🫑 |
| eggplant | 茄子 | 生 | 🍆 |
| zucchini | 西葫芦 | 生 | 🥒 |
| winter-melon | 冬瓜 | 生 | 🍈 |
| bitter-melon | 苦瓜 | 生 | 🥒 |
| onion | 洋葱 | 生 | 🧅 |
| shiitake | 鲜香菇 | 生 | 🍄 |
| enoki | 金针菇 | 生 | 🍄 |
| bean-sprout | 绿豆芽 | 生 | 🌱 |
| asparagus | 芦笋 | 生 | 🥬 |

### 水果 fruit（13）
| id | 名称 | basis | emoji |
|---|---|---|---|
| apple | 苹果 | 生 | 🍎 |
| banana | 香蕉 | 生 | 🍌 |
| blueberry | 蓝莓 | 生 | 🫐 |
| strawberry | 草莓 | 生 | 🍓 |
| orange | 橙子 | 生 | 🍊 |
| kiwi | 猕猴桃 | 生 | 🥝 |
| watermelon | 西瓜 | 生 | 🍉 |
| grape | 葡萄 | 生 | 🍇 |
| pear | 梨 | 生 | 🍐 |
| avocado | 牛油果 | 生 | 🥑 |
| dragon-fruit | 火龙果 | 生 | 🍈 |
| peach | 桃子 | 生 | 🍑 |
| lemon | 柠檬 | 生 | 🍋 |

### 肉禽 meat（8）
| id | 名称 | basis | emoji |
|---|---|---|---|
| chicken-breast | 鸡胸肉（去皮） | 生 | 🍗 |
| chicken-thigh | 鸡腿肉（去皮） | 生 | 🍗 |
| chicken-wing | 鸡翅 | 生 | 🍗 |
| beef-tenderloin | 牛里脊（瘦） | 生 | 🥩 |
| pork-tenderloin | 猪里脊（瘦） | 生 | 🥩 |
| pork-belly | 猪五花肉 | 生 | 🥓 |
| lamb-lean | 羊肉（瘦） | 生 | 🥩 |
| duck-breast | 鸭胸肉（去皮） | 生 | 🦆 |

### 鱼虾水产 seafood（7）
| id | 名称 | basis | emoji |
|---|---|---|---|
| salmon | 三文鱼 | 生 | 🐟 |
| cod | 鳕鱼 | 生 | 🐟 |
| sea-bass | 鲈鱼 | 生 | 🐟 |
| shrimp | 基围虾（虾仁） | 生 | 🦐 |
| tuna-canned | 金枪鱼（水浸罐头） | 熟 | 🐟 |
| hairtail | 带鱼 | 生 | 🐟 |
| squid | 鱿鱼 | 生 | 🦑 |

### 蛋奶 eggdairy（7）
| id | 名称 | basis | emoji |
|---|---|---|---|
| egg | 鸡蛋 | 生 | 🥚 |
| egg-white | 鸡蛋清 | 生 | 🥚 |
| milk | 全脂牛奶 | 生 | 🥛 |
| skim-milk | 脱脂牛奶 | 生 | 🥛 |
| yogurt | 无糖酸奶 | 生 | 🥛 |
| greek-yogurt | 希腊酸奶（无糖） | 生 | 🥛 |
| cheddar | 切达奶酪 | 生 | 🧀 |

### 豆制品 legume（7）
| id | 名称 | basis | emoji |
|---|---|---|---|
| firm-tofu | 北豆腐（老豆腐） | 生 | 🧊 |
| silken-tofu | 嫩豆腐（南豆腐） | 生 | 🧊 |
| soy-milk | 无糖豆浆 | 熟 | 🥛 |
| tofu-sheet | 千张（豆腐皮） | 生 | 🥬 |
| dried-tofu-stick | 腐竹（干） | 干 | 🌾 |
| edamame | 毛豆（鲜） | 生 | 🫛 |
| soybean | 黄豆（干） | 干 | 🫘 |

### 主食碳水 staple（14）
| id | 名称 | basis | emoji |
|---|---|---|---|
| white-rice | 米饭（蒸熟） | 熟 | 🍚 |
| brown-rice | 糙米饭（蒸熟） | 熟 | 🍚 |
| oats | 燕麦片（生） | 干 | 🌾 |
| whole-wheat-bread | 全麦面包 | 熟 | 🍞 |
| steamed-bun | 馒头 | 熟 | 🥟 |
| sweet-potato | 红薯（蒸熟） | 熟 | 🍠 |
| potato | 土豆（蒸熟） | 熟 | 🥔 |
| corn | 玉米（煮） | 熟 | 🌽 |
| purple-potato | 紫薯（蒸熟） | 熟 | 🍠 |
| pasta | 意大利面（煮熟） | 熟 | 🍝 |
| buckwheat-noodle | 荞麦面（干） | 干 | 🍜 |
| millet | 小米（干） | 干 | 🌾 |
| quinoa | 藜麦（干） | 干 | 🌾 |
| yam | 山药（蒸熟） | 熟 | 🥔 |

### 坚果油脂 nuts（9）
| id | 名称 | basis | emoji |
|---|---|---|---|
| walnut | 核桃仁 | 生 | 🌰 |
| almond | 巴旦木（杏仁） | 生 | 🌰 |
| peanut | 花生仁（炒） | 熟 | 🥜 |
| cashew | 腰果 | 生 | 🌰 |
| pistachio | 开心果（仁） | 熟 | 🌰 |
| chia | 奇亚籽 | 干 | 🌱 |
| black-sesame | 黑芝麻 | 熟 | 🌱 |
| olive-oil | 橄榄油 | 生 | 🫒 |
| peanut-oil | 花生油 | 生 | 🥜 |

> 说明：清单之外的常见食材（如 食用油/盐/糖/生抽/料酒/蒜/姜/葱/淀粉/番茄酱/老干妈/辣椒 等）不需要建食材条目，但可以在食谱 `ingredients` 里直接写名称和克数。

## 四、验收自检（写完必须做）

1. 用 `py -3.12 -c "import json;json.load(open(r'...',encoding='utf-8'))"` 或 Node 确认 JSON 可解析、UTF-8 无 BOM。
2. 核对条目数量、id 与清单完全一致、无重复。
3. 核对 `kcal` 与 `4*carb + 4*protein + 9*fat` 的偏差合理；食谱 `nutrition` 与配料用量量级一致。
4. 所有 `steps` 不含「适量」「少许」「若干」。
5. 完成后在最终回复里给出：文件路径、条目数、来源列表、发现的存疑条目（如有）。
