"""常驻屏、月面投影、钟面和水墨远山的离线图集。只在构建期栅格化。"""
from PIL import Image,ImageDraw,ImageFont
from math import cos,sin,sqrt,pi,hypot
import numpy as np
S=3
def finish(im):
    return im.resize(tuple(d//S for d in im.size),Image.Resampling.LANCZOS)
def line(d,points,c,w=1):
    d.line([(round(x*S),round(y*S)) for x,y in points],fill=c,width=round(w*S),joint='curve')
def ring(d,x,y,r,c,start=0,end=360,w=.5):
    d.arc(((x-r)*S,(y-r)*S,(x+r)*S,(y+r)*S),start,end,fill=c,width=round(w*S))
def dot(d,x,y,r,c):
    d.ellipse(((x-r)*S,(y-r)*S,(x+r)*S,(y+r)*S),fill=c)
def label(d,x,y,s,n,c,style='Serif'):
    font=ImageFont.truetype('/usr/share/fonts/opentype/noto/Noto'+style+'CJK-Bold.ttc',n*S,index=2)
    d.text((x*S,y*S),s,font=font,anchor='mm',fill=c)
def wash(x,y,light,base=(12,14,17),rx=155,ry=120):
    # 光晕按像素离线生成。整体亮度留给前景的数字和月面。
    j,i=np.mgrid[:170,:320]
    t=np.exp(-(((i-x)/rx)**2+((j-y)/ry)**2)*1.4)
    rgb=np.array(base)+t[:,:,None]*np.array(light)
    return Image.fromarray(np.uint8(rgb)).resize((320*S,170*S))

def moons():
    # 原版近月面等距圆柱纹理，正射投影后沿日照方向计算明暗交界线。
    tex=np.asarray(Image.open('../app/assets/moon-tex.jpg').convert('L'))
    j,i=np.mgrid[:384,:384]
    x=(i-191.5)/174
    y=(j-191.5)/174
    z=np.sqrt(np.maximum(0,1-x*x-y*y))
    u=(.5+np.arctan2(x,z)/(2*pi))*(tex.shape[1]-1)
    v=(.5+np.arcsin(y.clip(-1,1))/pi)*(tex.shape[0]-1)
    albedo=tex[v.astype(int),u.astype(int)].astype(float)
    albedo=(albedo*1.24+15)*(.77+.23*z)
    for phase in range(32):
        a=2*pi*phase/32
        t=((x*sin(a)-z*cos(a))*18+.5).clip(0,1)
        c=albedo*(.1+.9*t)
        rgb=np.stack([c+6,c+6,c+9-8*t],axis=2)
        rgb[z==0]=(16,19,36)
        yield Image.fromarray(np.uint8(rgb.clip(0,255)))
def dial():
    im=wash(81,81,(11,17,20))
    d=ImageDraw.Draw(im)
    for i in range(60):
        a=pi*i/30
        r=63 if i%5==0 else 69
        line(d,[(81+k*cos(a),82+k*sin(a)) for k in (r,72)],'#eed3a2' if i%5==0 else '#667079',2 if i%5==0 else .8)
    for i,word in enumerate('子卯午酉'):
        a=pi*i/2
        label(d,81+48*sin(a),81-48*cos(a),word,12,'#c8b697','Sans')
    return finish(im)
def landscape():
    # 层峦在画面左侧消隐，为六爻留出固定的高对比区域。
    j,i=np.mgrid[:170*S,:320*S]
    x,y=i/S,j/S
    rng=np.random.default_rng(812)
    fog=np.exp(-((x-90)/103)**2-((y-90)/37)**2)
    base=np.array([11.,16.,19.])+fog[:,:,None]*[44,65,64]
    for k in range(5):
        ridge=80+9*k-16*np.sin(x*.045+1.65*k)-8*np.cos(x*.081+k)
        for scale in (16,7,3,1):
            xp=np.arange(0,330,scale)
            ridge+=np.interp(x,xp,rng.normal(0,scale**.65*.52,len(xp)))
        a=(y>ridge)*np.exp(-np.maximum(y-ridge,0)/22)
        tone=np.array([12,23,28])+np.array([6,9,9])*(4-k)
        base+=a[:,:,None]*(tone-base)
    mask=np.clip((213-x)/50,0,1)*np.clip((141-y)/36,0,1)
    base=np.array([11,16,19])+(base-[11,16,19])*mask[:,:,None]
    base+=rng.normal(0,2.4,(*x.shape,1))*mask[:,:,None]
    im=Image.fromarray(np.uint8(base.clip(0,255)))
    d=ImageDraw.Draw(im)
    label(d,41,22,'六爻',26,'#efd1a2')
    for u,v,r in [(80,25,5),(94,19,3),(101,28,2)]:
        line(d,[(u-r,v-2),(u,v),(u+r,v-3)],'#d8b882',.9)
    return finish(im)

def scenery():
    im=wash(43,159,(20,24,43),rx=160,ry=54)
    d=ImageDraw.Draw(im)
    d.rounded_rectangle((8*S,46*S,312*S,97*S),10*S,'#191c21','#292c33',2)
    yield finish(im)
    yield finish(wash(77,84,(24,31,49)))
    # 问事入口的墨环留白、朱印分层栅格化。
    im=wash(233,76,(46,17,6))
    d=ImageDraw.Draw(im)
    for i in range(115):
        r=54+4*sin(i*3.204)+1.8*cos(i*.6)
        ring(d,238,77,r,'#644032' if i%5 else '#a75e40',-92+i%19,130+i%79,.54)
    for j in range(8):
        a=j*pi/4
        for k in range(3):
            r=35+4*k
            for u,v in ([(-7,7)] if j&(1<<k) else [(-7,-1.6),(1.6,7)]):
                line(d,[(238+r*cos(a)-q*sin(a),77+r*sin(a)+q*cos(a)) for q in (u,v)],'#bf9271',1.9)
    d.rounded_rectangle((221*S,58*S,255*S,95*S),5*S,'#c64c34')
    label(d,238,75,'占',24,'#ffecd9')
    yield finish(im)
    font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-ExtraLight.ttf',47*S)
    for num in '0123456789':
        im=Image.new('RGB',(31*S,46*S),'#101324')
        ImageDraw.Draw(im).text((15.5*S,21*S),num,font=font,anchor='mm',fill='#f6f7ff',stroke_width=1,stroke_fill='#f6f7ff')
        yield finish(im)
    atlas=list(moons())
    for im in atlas:yield im.resize((56,56),Image.Resampling.LANCZOS)
    yield landscape()
    for im in atlas:yield im.resize((38,38),Image.Resampling.LANCZOS)
    yield dial()
    yield finish(wash(52,10,(10,30,24)))
    yield finish(wash(270,140,(48,22,10)))
