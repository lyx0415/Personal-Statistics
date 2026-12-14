"""绘制日常记录小程序的原生 tab 和餐次线性图标。"""
from pathlib import Path
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parents[1] / 'miniprogram' / 'images'
S = 4

def icon(name, color, bg=None):
    img = Image.new('RGBA', (81*S, 81*S))
    draw = ImageDraw.Draw(img)
    def coords(*p):
        return tuple(round(x*S) for x in p)
    def line(*xy):
        draw.line(coords(*xy), fill=color, width=S*5, joint='curve')
        for x, y in [xy[:2], xy[-2:]]:
            draw.ellipse(coords(x-2.4, y-2.4, x+2.4, y+2.4), fill=color)
    def box(x, y, x2, y2, r):
        draw.rounded_rectangle(coords(x, y, x2, y2), radius=S*r, outline=color, width=5*S)
    def arc(x, y, x2, y2, a=0, b=360):
        draw.arc(coords(x,y,x2,y2), a, b, fill=color, width=5*S)
    if bg:
        draw.ellipse(coords(0,0,81,81), fill=bg)
    if name == 'calendar':
        box(12,16,69,68,11)
        line(15,33,66,33)
        line(27,11,27,23)
        line(54,11,54,23)
        line(30,49,38,56,51,43)
    elif name == 'insights':
        box(11,15,70,68,10)
        line(15,30,66,30)
        line(26,10,26,20)
        line(55,10,55,20)
        for x, y in [(25,51),(40,39),(55,45)]:
            line(x,y,x,57)
    elif name == 'training':
        box(14,19,28,62,5)
        box(53,19,67,62,5)
        line(8,33,8,48)
        line(73,33,73,48)
        line(28,40,53,40)
        img = img.rotate(-35, resample=Image.Resampling.BICUBIC)
    elif name == 'profile':
        arc(25,10,56,41)
        arc(12,45,69,89,180,360)
    elif name == 'meals':
        arc(43,12,69,44)
        line(56,42,56,67)
        line(13,14,13,33,23,41,33,33,33,14)
        line(23,14,23,67)
    elif name == '0':
        arc(22,30,59,66,180,360)
        line(15,49,66,49)
        line(26,58,55,58)
        line(40,16,40,21)
        line(19,25,23,29)
        line(62,25,58,29)
    elif name == '1':
        arc(26,26,55,55)
        for i in range(8):
            import math
            x, y = math.cos(i*math.pi/4), math.sin(i*math.pi/4)
            line(40+x*21,40+y*21,40+x*26,40+y*26)
    elif name == '2':
        arc(15,15,65,65,10,262)
        arc(34,2,78,46,70,186)
        line(55,17,55,27)
        line(50,22,60,22)
    else:
        box(18,30,54,61,8)
        arc(45,32,68,54,270,90)
        line(29,16,29,21)
        line(42,16,42,21)
    return img.resize((81,81), Image.Resampling.LANCZOS)

for key in ['training','meals','profile','calendar','insights']:
    for suffix, fg in [('', '#78859a'), ('-active', '#235edc')]:
        icon(key, fg).save(out / f'tab-{key}{suffix}.png')

for index, (fg, bg) in enumerate([
    ('#d77c18', '#fff2d9'), ('#d66129', '#ffede5'), ('#5368d1', '#e9edff'), ('#158469', '#def7ee')
]):
    icon(str(index), fg, bg).save(out / f'meal-{index}.png')
