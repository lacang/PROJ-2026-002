"""宝泉局式乾隆通宝。取本项目钱文作浅浮雕参考，重建外郭、穿口和金属表面。"""
from PIL import Image,ImageFilter
import numpy as np

def faces():
    y,x=(np.mgrid[:512,:512]-255.5)/252
    r=np.hypot(x,y)
    q=np.maximum(abs(x),abs(y))
    for i,side in enumerate(('z','b')):
        im=Image.open('../app/assets/coin/coin-'+side+'.jpg').convert('L')
        # 参考图字面的外径小于背面，按穿口对齐。
        if not i:im=im.crop((28,28,484,484)).resize((512,512))
        rng=np.random.default_rng(1760+i)
        high=np.asarray(im,dtype=float)-np.array(im.filter(ImageFilter.GaussianBlur(12)))
        relief=np.clip((high+9)/58,0,1)*((r<.81)&(q>.272))
        height=relief*.8+np.clip((r-.812)*72,0,1)+np.clip((.269-q)*78,0,1)
        height-=np.clip((r-.958)*26,0,1)+np.clip((.199-q)*26,0,1)
        def blur(a,b):
            return np.array(Image.fromarray(np.uint8(a.clip(0,1)*255)).filter(ImageFilter.GaussianBlur(b)))/255
        dy,dx=np.gradient(blur(height,2))
        patina=blur(rng.random(r.shape),6)
        light=.44+.30*height+3*dx+5*dy+(patina-.5)*4+rng.normal(0,.084,r.shape)
        metal=np.array([24,13,9])+light[:,:,None]*[213,162,91]
        metal+=np.maximum(0,light-1)[:,:,None]*[0,65,163]
        metal+=np.clip((.49-patina)*55,0,1)[:,:,None]*(1-height[:,:,None])*[-38,9,32]
        yield Image.fromarray(np.uint8(metal.clip(0,255))).resize((128,128),Image.Resampling.LANCZOS)
