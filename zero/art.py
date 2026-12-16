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
def sky():
    im=canvas(320,170,'#101324')
    d=ImageDraw.Draw(im)
    for y in range(82*S):
        t=y/(82*S)
        c=mix((31,36,82),(142,97,163),t*1.5) if t<.66 else mix((142,97,163),(254,157,119),(t-.66)*3)
        d.line((0,y,320*S,y),c)
    for r in range(70,0,-1):
        ImageDraw.Draw(im,'RGBA').ellipse(((250-r)*S,(43-r)*S,(250+r)*S,(43+r)*S),(255,160,110,round((1-r/70)*10)))
    d=ImageDraw.Draw(im)
    for i in range(56):
        x=140+(i*107)%182;y=(i*i*23+i*7)%58
        oval(d,x,y,.35,'#f6dcc6')
    for x,y,r in [(177,17,3),(205,37,2),(296,17,3),(280,32,1.5),(221,9,1)]:
        sparkle(d,x,y,r,'#fff4db')
    for r in [31,37]:
        d.arc(((250-r)*S,(44-r)*S,(250+r)*S,(44+r)*S),190,350,'#eeb9a5',2)
    oval(d,250,44,23,'#fff0c6','#fff0c6')
    oval(d,223,16,1.5,'#fff0c6','#fff0c6')
    for i,(heights,col) in enumerate([
        ([76,79,64,70,60,68,57,66,45,62,54,65,47,55,41,53,39],'#955d8d'),
        ([78,72,76,64,75,69,73,61,66,52,61,65,71,57,63,54,51],'#524477'),
        ([77,76,69,73,68,77,78,72,64,69,74,65,68,71,59,66,54],'#302e58'),
        ([71,75,77,72,78,80,77,73,78,80,74,77,72,76,69,67,63],'#14172b')]):
        edge=[]
        for x in range(320*S):
            q=x/(20*S);j=int(q)
            y=heights[j]+(q-j)*(heights[j+1]-heights[j])+math.sin(q*8+i)+.4*math.cos(q*23+i)
            edge.append((x,round(y*S)))
        d.polygon(edge+[(320*S,85*S),(0,85*S)],col)
    shade=Image.new('L',im.size)
    for x in range(205*S):
        ImageDraw.Draw(shade).line((x,0,x,85*S),round(213*min(1,(205*S-x)/(100*S))))
    im.paste((15,18,41),(0,0,*im.size),shade)
    d=ImageDraw.Draw(im)
    for i,color in enumerate(['#91e4ce','#ffd09b','#fbadbd','#8dcaff','#c1a5ff','#f6bd79']):
        x=7+103*(i%3);y=82+34*(i//3)
        d.rounded_rectangle((x*S,y*S,(x+99)*S,(y+30)*S),8*S,'#22263f','#373b58',2)
        u,v=x+16,y+15
        if i==0:
            for j in range(3):
                for a,b in ([(-8,8)] if j!=1 else [(-8,-2),(2,8)]):
                    line(d,[(u+a,v-5+j*5),(u+b,v-5+j*5)],color,2.5)
        if i==1:
            for j in range(4):
                h=[6,9,4,7][j]
                line(d,[(u-6+j*4,v-h),(u-6+j*4,v+h)],color,2.5)
        if i==2:
            for j in range(5):
                a=j*math.pi*.4-1.57
                oval(d,u+5.7*math.cos(a),v+5.7*math.sin(a),3.4,color,color)
            oval(d,u,v,2,color,'#22263f')
        if i==3:
            for j in range(9):
                a=u-8+6*(j%3);b=v-8+6*(j//3)
                d.rounded_rectangle((a*S,b*S,(a+4)*S,(b+4)*S),S,color if j!=4 else '#22263f')
        if i==4:
            sparkle(d,u-2,v,9,color);sparkle(d,u+6,v-6,4,color);sparkle(d,u+6,v+6,2,color)
        if i==5:
            line(d,[(u-6,v+6),(u-10,v-6),(u-5,v-8)],color,1.5)
            d.rounded_rectangle(((u-3)*S,(v-8)*S,(u+8)*S,(v+8)*S),2*S,None,color,5)
            sparkle(d,u+2.5,v,4,color)
    return finish(im)
def backdrop():
    im=Image.new('RGB',(320,170))
    for y in range(170):
        for x in range(320):
            t=max(0,1-math.hypot(x/300,y/110))
            im.putpixel((x,y),mix((15,18,34),(54,49,91),t*t))
    return im
def back():
    im=canvas(78,134,'#35315d')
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
    home=sky()
    sprites=[home,backdrop(),back()]
    paths=json.loads(Path('build/cards.json').read_text())
    assert len(set(paths))==78
    for src in paths:
        with Image.open(Path('../app')/src) as pic:
            pic.thumbnail((78,134),Image.Resampling.LANCZOS)
            slot=Image.new('RGB',(78,134),'#141728')
            slot.paste(pic,((78-pic.width)//2,(134-pic.height)//2))
            sprites.append(slot)
    # 十个等宽时钟数字，避免在掌机上栅格化大字号文字。
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',80*S)
    for digit in '0123456789':
        glyph=canvas(59,86,'#101324')
        ImageDraw.Draw(glyph).text((29.5*S,41*S),digit,font=font,fill='#fff7ed',anchor='mm')
        sprites.append(finish(glyph))
    night=Image.new('RGB',(320,170),'#101324')
    night.paste(home.crop((0,0,320,81)).resize((320,146),Image.Resampling.LANCZOS))
    shadow=Image.new('L',night.size)
    for y in range(170):
        ImageDraw.Draw(shadow).line((0,y,319,y),min(255,98+int(y*1.15)))
    night.paste((16,19,36),(0,0,320,170),shadow)
    sprites.append(night)
    with open('build/art.bin','wb') as f:
        off=8*len(sprites)
        for im in sprites:
            f.write(struct.pack('<IHH',off,*im.size))
            off+=3*im.width*im.height
        for im in sprites:f.write(im.tobytes())
    icon=home.crop((202,0,298,82)).resize((96,96),Image.Resampling.LANCZOS)
    icon.save('build/qintian.png')
