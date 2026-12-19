// 正交投影。把每条视线变换到钱币局部坐标，依次求可见端面、穿孔内壁和圆柱侧面。
// 使用定点几何，保证掌机和浏览器在静止时颜色和轮廓一致。
static JSValue disc(JSContext *ctx,JSValueConst self,int argc,JSValueConst *args){
    int a[7];
    if(argc!=7)return JS_UNDEFINED;
    for(int i=0;i<7;i++)if(JS_ToInt32(ctx,a+i,args[i]))return JS_EXCEPTION;
    int x=a[0],y=a[1],R=a[2],c=abs(a[3]),s=a[3]<0?-a[4]:a[4],C=a[5],S=a[6];
    if(R==-1){
        int shade=160-(c>90?90:c);
        for(int j=-29;j<=29;j++)for(int i=-34;i<=34;i++){
            int v=1156-i*i-j*j*4/3;
            if(v>0&&(unsigned)(y+j)<H&&(unsigned)(x+i)<W){
                unsigned *dst=&rgb[y+j][x+i];
                *dst=over(*dst,0x020408,shade*v/1156);
            }
        }
        return JS_UNDEFINED;
    }
    if(R<1||R>40)return JS_UNDEFINED;
    uint32_t off;
    memcpy(&off,art+8*(173+(a[3]<0)),4);
    for(int j=-R-3;j<=R+3;j++)for(int i=-R-3;i<=R+3;i++){
        if((unsigned)(x+i)>=W||(unsigned)(y+j)>=H)continue;
        int u=(i*C+j*S)/R,v=(j*C-i*S)/R;
        int d=1024*1024-u*u;
        if(d<0)continue;
        int h=v+s*7/100,b=abs(v)-abs(s)*7/100;
        if(b>0&&b*b>(int64_t)d*c*c/1048576)continue;
        int w=c?h*1024/c:4096;
        unsigned col;
        if(abs(w)<=1024&&w*w<=d){
            if(abs(u)<178&&abs(w)<178){
                if(abs(v-s*7/100)*1024<178*c)continue;
                col=0x593722;
            }else{
                const unsigned char *p=art+off+3*(((w+1024)*127/2048)*128+(u+1024)*127/2048);
                int l=160+96*c/1024;
                col=(p[0]*l/256<<16)|(p[1]*l/256<<8)|(p[2]*l/256);
            }
        }else{
            int l=52+(1024-abs(u+310))*105/1024;
            col=(l<<16)|(l*7/10<<8)|(l*4/10);
        }
        unsigned *dst=&rgb[y+j][x+i];
        *dst=over(*dst,col,d<75000?d/300:255);
    }
    return JS_UNDEFINED;
}
