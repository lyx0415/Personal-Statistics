# -*- coding: utf-8 -*-
"""生成「食谱」底部栏目图标：81x81 PNG，灰 / 蓝两套，与现有 tab 图标风格一致。
用法：py -3.12 tools/gen-tab-icons.py
"""
import os
from PIL import Image, ImageDraw

SIZE = 81
GRAY = (137, 135, 129, 255)
BLUE = (42, 120, 214, 255)
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "miniprogram", "images")


def draw_bowl(d, c):
    # 碗体：下半椭圆 + 碗沿
    d.pieslice([17, 28, 64, 72], start=0, end=180, fill=c)
    d.rectangle([17, 50, 64, 55], fill=c)
    d.rounded_rectangle([14, 46, 67, 53], radius=3.5, fill=c)
    # 碗底座
    d.rounded_rectangle([31, 68, 50, 73], radius=2.5, fill=c)
    # 热气三道
    d.rounded_rectangle([26, 19, 31, 38], radius=2.5, fill=c)
    d.rounded_rectangle([38, 15, 43, 38], radius=2.5, fill=c)
    d.rounded_rectangle([50, 19, 55, 38], radius=2.5, fill=c)
    # 碗内留白弧线，增加层次
    d.arc([24, 58, 57, 86], start=200, end=340, fill=(255, 255, 255, 255), width=3)


def build(color, path):
    img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw_bowl(ImageDraw.Draw(img), color)
    img.save(path, "PNG", optimize=True)


if __name__ == "__main__":
    build(GRAY, os.path.join(OUT, "tab-recipes.png"))
    build(BLUE, os.path.join(OUT, "tab-recipes-active.png"))
    for name in ("tab-recipes.png", "tab-recipes-active.png"):
        print(name, os.path.getsize(os.path.join(OUT, name)), "bytes")
