# -*- coding: utf-8 -*-
"""为内置食材与菜谱生成统一的插画封面（Pillow + Segoe UI Emoji）。
用法（Windows，需 Pillow 10+）：py -3.12 tools/gen-recipe-images.py
输出：miniprogram/images/foods/<id>.jpg 与 miniprogram/images/recipes/<id>.jpg（JPEG，手机微信 <image> 稳定显示）
"""
import json
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "tools", "recipe-data")
OUT = os.path.join(ROOT, "miniprogram", "images")
FONT = "C:/Windows/Fonts/seguiemj.ttf"
SIZE = 200
BRAND_SIZE = 150
BRANDS = {"mcdonalds", "kfc", "burgerking", "pizzahut", "dominos"}

# (顶部色, 底部色, 盘底色, 强调色)
PALETTES = {
    "vegetable": ("#F2FBF1", "#D6EFD9", "#FFFFFF", "#3E9B58"),
    "fruit": ("#FFF5EA", "#FFE1C9", "#FFFFFF", "#E6813A"),
    "meat": ("#FFF1EE", "#FAD8D3", "#FFFFFF", "#C9584C"),
    "seafood": ("#EDF6FE", "#D3E7FA", "#FFFFFF", "#3E7FC2"),
    "eggdairy": ("#FFFAE9", "#FFEEC0", "#FFFFFF", "#C99520"),
    "legume": ("#F8F5E6", "#EAE2C4", "#FFFFFF", "#8D7B3A"),
    "staple": ("#FFF6E4", "#FFE8C5", "#FFFFFF", "#C28734"),
    "nuts": ("#F9F2E7", "#EBDEC9", "#FFFFFF", "#9A7A4E"),
    "homestyle": ("#FFF2E7", "#FFDCC2", "#FFFFFF", "#D26A3A"),
    "fatloss": ("#EFFAEF", "#D5F0DB", "#FFFFFF", "#3D9960"),
    "breakfast": ("#FFF8E0", "#FFE9AE", "#FFFFFF", "#C7911C"),
    "jiangxi": ("#FFF2EC", "#FFDCCF", "#FFFFFF", "#C8553A"),
    "mcdonalds": ("#FFF4EC", "#FFE0CC", "#FFFFFF", "#D05A2C"),
    "kfc": ("#FFF1EF", "#FFD9D4", "#FFFFFF", "#C63C32"),
    "burgerking": ("#FFF5E6", "#FFE2BA", "#FFFFFF", "#C6761E"),
    "pizzahut": ("#FFF0EC", "#FFD8CF", "#FFFFFF", "#C24A3B"),
    "dominos": ("#EEF4FF", "#D8E6FF", "#FFFFFF", "#2E62C9"),
}


def hex_rgb(value):
    value = value.lstrip("#")
    return tuple(int(value[i:i + 2], 16) for i in (0, 2, 4))


def gradient(top, bottom, size):
    img = Image.new("RGB", (size, size), top)
    px = img.load()
    tr, tg, tb = top
    br, bg, bb = bottom
    for y in range(size):
        t = (y / (size - 1)) ** 1.15
        r = round(tr + (br - tr) * t)
        g = round(tg + (bg - tg) * t)
        b = round(tb + (bb - tb) * t)
        for x in range(size):
            px[x, y] = (r, g, b)
    return img


def make(emoji, category, accent, seed=0, size=SIZE):
    top, bottom, plate, dot = PALETTES[category]
    k = size / 320.0
    kb = size / 220.0
    img = gradient(hex_rgb(top), hex_rgb(bottom), size).convert("RGBA")

    # 柔和的斜向高光
    glow = Image.new("L", (size, size), 0)
    gd = ImageDraw.Draw(glow)
    gd.ellipse(((-70 + seed % 30) * k, -110 * k, (260 + seed % 40) * k, 190 * k), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(max(6, int(52 * kb))))
    white = Image.new("RGBA", (size, size), (255, 255, 255, 255))
    img = Image.composite(white, img, glow.point(lambda v: int(v * 0.55)))

    # 餐盘圆底：给 emoji 一个统一的承托
    plate_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    pd = ImageDraw.Draw(plate_layer)
    r = int(112 * k)
    cx = size // 2
    cy = size // 2 + max(1, int(2 * kb))
    pd.ellipse((cx - r, cy - r + int(10 * k), cx + r, cy + r + int(10 * k)), fill=(0, 0, 0, 22))
    plate_layer = plate_layer.filter(ImageFilter.GaussianBlur(max(4, int(10 * kb))))
    img = Image.alpha_composite(img, plate_layer)
    pd = ImageDraw.Draw(img)
    pd.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255, 205))
    pd.ellipse((cx - r + int(7 * k), cy - r + int(7 * k), cx + r - int(7 * k), cy + r - int(7 * k)), outline=(255, 255, 255, 255), width=2)

    # 装饰小圆点（同色系，避开中心）
    dots = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    dd = ImageDraw.Draw(dots)
    dr, dg, db = hex_rgb(dot)
    confetti = [(34, 46, 7), (286, 70, 5), (300, 236, 8), (46, 262, 5), (262, 286, 4), (24, 168, 4)]
    for i, (x, y, rr) in enumerate(confetti):
        ox = (seed * 7 + i * 13) % 11 - 5
        oy = (seed * 5 + i * 9) % 11 - 5
        px = (x + ox) * k; py = (y + oy) * k; pr = max(2, rr * k)
        dd.ellipse((px - pr, py - pr, px + pr, py + pr), fill=(dr, dg, db, 34))
    img = Image.alpha_composite(img, dots)

    # 居中绘制 emoji，按实际 bbox 适配盘子大小
    chars = [c for c in emoji]
    if not chars:
        chars = ["🍽"]
    text = chars[0]
    base = int(190 * k)
    target = int(186 * k)
    font = ImageFont.truetype(FONT, base)
    probe = ImageDraw.Draw(Image.new("RGBA", (4, 4)))
    bbox = probe.textbbox((0, 0), text, font=font, embedded_color=True)
    w = max(1, bbox[2] - bbox[0])
    h = max(1, bbox[3] - bbox[1])
    if max(w, h) > target:
        font = ImageFont.truetype(FONT, int(base * target / max(w, h)))
        bbox = probe.textbbox((0, 0), text, font=font, embedded_color=True)
        w = max(1, bbox[2] - bbox[0])
        h = max(1, bbox[3] - bbox[1])
    tx = cx - (bbox[0] + bbox[2]) // 2
    ty = cy - (bbox[1] + bbox[3]) // 2 + max(1, int(2 * kb))
    layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    ld.text((tx + 2, ty + int(6 * k)), text, font=font, fill=(40, 50, 70, 46), embedded_color=True)
    layer = layer.filter(ImageFilter.GaussianBlur(max(2, int(4 * kb))))
    img = Image.alpha_composite(img, layer)
    ld = ImageDraw.Draw(img)
    ld.text((tx, ty), text, font=font, embedded_color=True)
    return img.convert("RGB")


def main():
    categories = {"foods": [], "recipes": []}
    for name, key in (("foods-a.json", "foods"), ("foods-b.json", "foods"), ("foods-c.json", "foods"),
                      ("foods-d.json", "foods"), ("foods-e.json", "foods"),
                      ("foods-brands-1.json", "foods"), ("foods-brands-2.json", "foods"),
                      ("recipes-a.json", "recipes"), ("recipes-b.json", "recipes"),
                      ("recipes-c.json", "recipes"), ("recipes-d.json", "recipes")):
        path = os.path.join(DATA, name)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as fh:
            categories[key].extend(json.load(fh)["items"])
    for key, sub in (("foods", "foods"), ("recipes", "recipes")):
        folder = os.path.join(OUT, sub)
        os.makedirs(folder, exist_ok=True)
        total = 0
        keep = set()
        for i, item in enumerate(categories[key]):
            brand = item.get("category") in BRANDS
            size = BRAND_SIZE if brand else SIZE
            img = make(item.get("emoji") or "🍽", item["category"], "#888888", seed=i, size=size)
            dest = os.path.join(folder, item["id"] + ".jpg")
            keep.add(os.path.basename(dest))
            img.save(dest, "JPEG", quality=76 if brand else 78, optimize=True, subsampling=1)
            total += os.path.getsize(dest)
        removed = 0
        for name in os.listdir(folder):
            if name.endswith(".jpg") and name not in keep:
                os.remove(os.path.join(folder, name))
                removed += 1
        print(sub, len(categories[key]), "张", round(total / 1024, 1), "KB", ("清理 " + str(removed) + " 张旧图") if removed else "")


if __name__ == "__main__":
    main()
