"""构建掌机 UI 的背景、图标、牌背和 RWS 显示图集。牌序由内核导出，离线读仓库资产。"""
import math
import json
import struct
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

S = 4
def canvas(w,h,color):
    return Image.new('RGB',(w*S,h*S),color)
def finish(im):
    return im.resize((im.width//S,im.height//S),Image.Resampling.LANCZOS)
def line(d,pts,c,w=1):
    d.line([(round(x*S),round(y*S)) for x,y in pts],fill=c,width=round(w*S),joint='curve')
def oval(d,x,y,r,c,fill=None,w=1):
    d.ellipse(((x-r)*S,(y-r)*S,(x+r)*S,(y+r)*S),fill,c,width=round(w*S))
def sparkle(d,x,y,r,c):
    d.polygon([((x+math.cos(k*math.pi/4)*(r if k%2==0 else r*.29))*S,
                (y+math.sin(k*math.pi/4)*(r if k%2==0 else r*.29))*S) for k in range(8)],c)
def mix(a,b,t):
    t=max(0,min(1,t))
    return tuple(round(x*(1-t)+y*t) for x,y in zip(a,b))
def backdrop():
    from scenery import wash
    return wash(78,0,(5,6,9)).resize((320,170))
def back():
    im=canvas(78,134,'#1d252a')
    d=ImageDraw.Draw(im)
    for inset in [2,6]:
        d.rounded_rectangle((inset*S,inset*S,(78-inset)*S,(134-inset)*S),4*S,None,'#ebb986',3)
    for k in range(2):
        pts=[(39+29*math.cos(i*math.pi/4+k*.39),67+42*math.sin(i*math.pi/4+k*.39)) for i in range(9)]
        line(d,pts,'#c89c8e',.75)
    oval(d,39,67,21,'#fbd4a5')
    sparkle(d,39,67,18,'#ffda9d')
    for y in (17,117):sparkle(d,39,y,6,'#ffda9d')
    return finish(im)

def pack():
    home=backdrop()
    sprites=[home,backdrop(),back()]
    paths=json.loads(Path('build/cards.json').read_text())
    assert len(set(paths))==78
    for src in paths:
        with Image.open(Path('../app')/src) as pic:
            pic.thumbnail((78,134),Image.Resampling.LANCZOS)
            slot=Image.new('RGB',(78,134),'#0c0e11')
            slot.paste(pic,((78-pic.width)//2,(134-pic.height)//2))
            sprites.append(slot)
    # 十个等宽时钟数字，避免在掌机上栅格化大字号文字。
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-ExtraLight.ttf',91*S)
    for digit in '0123456789':
        glyph=canvas(59,86,'#101324')
        ImageDraw.Draw(glyph).text((29.5*S,41*S),digit,font=font,fill='#f7f8ff',anchor='mm',stroke_width=1,stroke_fill='#f7f8ff')
        sprites.append(finish(glyph))
    from scenery import wash
    sprites.append(wash(160,70,(17,19,30),rx=187).resize((320,170)))
    from scenery import scenery
    sprites.extend(scenery())
    assert len(sprites)==173
    from bronze import faces
    sprites.extend(faces())
    with open('build/art.bin','wb') as f:
        off=8*len(sprites)
        for im in sprites:
            f.write(struct.pack('<IHH',off,*im.size))
            off+=3*im.width*im.height
        for im in sprites:f.write(im.tobytes())
    icon=sprites[94].crop((174,13,302,141)).resize((96,96),Image.Resampling.LANCZOS)
    icon.save('build/qintian.png')
