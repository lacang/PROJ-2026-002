// 使用产品的 framebuffer 写入与按键映射，纯内存检查，不打开真实设备。
// 编译方式见 QA.md。测试两种尺寸、翻转、行尾填充、偏移与 RGB565 / BGR24 / XRGB8888。
#define main device_main
#include "device.c"
#undef main
#undef NDEBUG
#include <assert.h>
static void simulate(int b,int portrait,int flip){
    reverse=flip;
    v.bits_per_pixel=b*8;
    v.xres=portrait?H:W;
    v.yres=portrait?W:H;
    v.xoffset=2;
    v.yoffset=3;
    v.red=(struct fb_bitfield){b==2?11:16,b==2?5:8,0};
    v.green=(struct fb_bitfield){b==2?5:8,b==2?6:8,0};
    v.blue=(struct fb_bitfield){0,b==2?5:8,0};
    v.transp=(struct fb_bitfield){24,b==4?8:0,0};
    f.line_length=(v.xres+8)*b;
    size_t size=(v.yres+5)*f.line_length;
    fb=malloc(size);
    assert(fb);
    memset(fb,0x55,size);
    rgb[0][0]=0xff0000;
    rgb[0][W-1]=0x00ff00;
    rgb[H-1][W-1]=0x0000ff;
    refresh();
    const unsigned expect[]={b==2?0xf800:0xff0000,b==2?0x7e0:0xff00,b==2?31:255};
    for(int i=0;i<3;i++){
        int col=portrait?(i==2):(i!=0);
        int row=portrait?(i==0):(i==2);
        int x=(col^flip)*(v.xres-1)+2,y=(row^flip)*(v.yres-1)+3;
        unsigned actual=0;
        memcpy(&actual,fb+y*f.line_length+x*b,b);
        assert(actual==(expect[i]|(b==4?0xff000000:0)));
    }
    assert(fb[0]==0x55&&fb[size-1]==0x55&&fb[4*f.line_length-1]==0x55);
    free(fb);
}
int main(void){
    for(int b=2;b<=4;b++)for(int p=0;p<2;p++)for(int r=0;r<2;r++)simulate(b,p,r);
    for(int i=0;i<9;i++)assert(key(KEY_1+i)=='1'+i);
    assert(key(KEY_S)=='S'&&key(KEY_0)=='0'&&key(KEY_BACKSPACE)=='B');
    assert(key(KEY_ESC)=='E'&&key(KEY_ENTER)=='O'&&key(KEY_OK)=='O');
    assert(key(KEY_LEFT)=='Z'&&key(KEY_RIGHT)=='C'&&key(KEY_R)=='R');
    assert(key(KEY_SPACE)=='O'&&key(KEY_M)=='M'&&key(KEY_Q)=='Q'&&key(KEY_D)=='D');
    puts("PASS · 12 framebuffer layouts and keyboard map");
    return 0;
}
