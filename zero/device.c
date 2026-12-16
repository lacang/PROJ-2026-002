#define _GNU_SOURCE
// CardputerZero 离线宿主。依据 Linux fbdev/evdev ABI 和 QuickJS-NG API。
// 默认读键盘、写屏幕，--replay 仅向 stdout 写 PPM，不打开设备。
#include <quickjs.h>
#include <linux/input.h>
#include <linux/fb.h>
#include <sys/mman.h>
#include <sys/ioctl.h>
#include <unistd.h>
#include <time.h>
#include <sys/random.h>
#include <poll.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define W 320
#define H 170
static unsigned rgb[H][W];
extern const char script[], script_end[];
extern const unsigned font[];
extern const unsigned char art[];
asm(".pushsection .rodata\n.balign 4\nart:\n.incbin \"build/art.bin\"\n.popsection");
asm(".pushsection .rodata\n.balign 4\nfont:\n.incbin \"build/font.bin\"\n"
    "script:\n.incbin \"build/app.js\"\nscript_end:\n.byte 0\n.popsection");
static int failed;
static void die(const char *message) {
    fprintf(stderr,"%s\n",message);
    exit(1);
}

// 仅命令行回放使用固定序列，交互模式直接取内核随机源。
static int replay,lab;
#include "storage.h"
#include "runtime.h"
static JSValue entropy(JSContext *ctx,JSValueConst self,int argc,JSValueConst *args){
    static uint32_t seed=17;
    uint32_t word;
    if(replay)word=seed=1664525u*seed+1013904223u;
    else if(getrandom(&word,sizeof word,0)!=sizeof word)
        return JS_ThrowInternalError(ctx,"Entropy unavailable");
    return JS_NewUint32(ctx,word);
}
static void blit(int x,int y,int id,int w,int h){
    int reverse=id>=100;
    if(reverse)id-=100;
    if(id<0||id>=92)die("Unknown image");
    const unsigned char *entry=art+8*id;
    uint32_t off;
    uint16_t width,height;
    memcpy(&off,entry,4);
    memcpy(&width,entry+4,2);
    memcpy(&height,entry+6,2);
    if(w!=width||h!=height||x<0||x+w>W||y<0||y+h>H)die("Invalid image size");
    for(int j=0;j<h;j++)for(int i=0;i<w;i++){
        int pos=j*w+i;
        const unsigned char *p=art+off+3*(reverse?w*h-1-pos:pos);
        if(id>=81&&id<=90&&p[0]==16&&p[1]==19&&p[2]==36)continue;
        rgb[y+j][x+i]=(p[0]<<16)|(p[1]<<8)|p[2];
    }
}

static void glyph(unsigned ch,int x,int y,int n,unsigned color){
    int count=font[0],lo=0,hi=count;
    while(lo<hi){
        int m=(lo+hi)/2;
        if(font[m+1]<ch)lo=m+1;
        else hi=m;
    }
    if(lo==count||font[lo+1]!=ch){
        fprintf(stderr,"Missing glyph U+%04x\n",ch);
        failed=1;
        return;
    }
    const unsigned char *mask=(const unsigned char *)(font+count+1);
    if(n>=17)mask+=count*14*14;
    if(n==23)mask+=count*17*17;
    mask+=lo*n*n;
    for(int j=0;j<n;j++)for(int i=0;i<n;i++){
        unsigned a=*mask++;
        if(!a)continue;
        if((unsigned)(x+i)>=W||(unsigned)(y+j)>=H){failed=1;continue;}
        unsigned *dst=&rgb[y+j][x+i],value=0;
        for(int b=0;b<24;b+=8)
            value|=((((color>>b)&255)*a+((*dst>>b)&255)*(255-a))/255)<<b;
        *dst=value;
    }
}

static JSValue paint(JSContext *ctx,JSValueConst self,int argc,JSValueConst *args){
    int x,y,c,n,h;
    if(argc!=5||JS_ToInt32(ctx,&x,args[0])||JS_ToInt32(ctx,&y,args[1])||
       JS_ToInt32(ctx,&c,args[2])||JS_ToInt32(ctx,&n,args[3]))return JS_EXCEPTION;
    if(JS_IsString(args[4])){
        if(n!=14&&n!=17&&n!=23)die("Invalid font size");
        const char *str=JS_ToCString(ctx,args[4]);
        if(!str)return JS_EXCEPTION;
        // The generated atlas only contains BMP characters.
        const unsigned char *p=(const unsigned char *)str;
        while(*p){
            unsigned ch=*p++;
            if(ch>=128){
                int left=ch>=224?2:1;
                ch&=left==2?15:31;
                while(left--&&*p)ch=(ch<<6)|(*p++&63);
            }
            glyph(ch,x,y,n,c);
            x+=ch<128?(n+1)/2:n;
        }
        JS_FreeCString(ctx,str);
    }else{
        if(JS_ToInt32(ctx,&h,args[4]))return JS_EXCEPTION;
        if(c<0){blit(x,y,-1-c,n,h);return JS_UNDEFINED;}
        if(x<0||y<0||n>W-x||h>H-y)die("Invalid rectangle");
        for(int j=0;j<h;j++)for(int i=0;i<n;i++)rgb[y+j][x+i]=c;
    }
    return JS_UNDEFINED;
}

static struct fb_var_screeninfo v;
static struct fb_fix_screeninfo f;
static unsigned char *fb;
static int reverse;
static void screen(void){
    const char *path=getenv("LV_LINUX_FBDEV_DEVICE");
    int fd=open(path?path:"/dev/fb0",O_RDWR|O_CLOEXEC);
    if(fd<0||ioctl(fd,FBIOGET_VSCREENINFO,&v)||ioctl(fd,FBIOGET_FSCREENINFO,&f))
        die("Cannot access framebuffer");
    unsigned b=v.bits_per_pixel/8;
    if(!((v.xres==W&&v.yres==H)||(v.xres==H&&v.yres==W))||
       (v.bits_per_pixel!=16&&v.bits_per_pixel!=24&&v.bits_per_pixel!=32)||
       f.visual!=FB_VISUAL_TRUECOLOR||f.type!=FB_TYPE_PACKED_PIXELS||
       (v.xoffset+v.xres)*b>f.line_length||(v.yoffset+v.yres)*f.line_length>f.smem_len)
        die("Unsupported framebuffer");
    fb=mmap(NULL,f.smem_len,PROT_READ|PROT_WRITE,MAP_SHARED,fd,0);
    if(fb==MAP_FAILED)die("Cannot map framebuffer");
    close(fd);
    reverse=getenv("QINTIAN_FLIP")!=NULL;
}
static unsigned channel(unsigned x,struct fb_bitfield field){
    if(!field.length||field.length>8||field.offset>=32)return 0;
    return ((x&255)>>(8-field.length))<<field.offset;
}
static void refresh(void){
    int b=v.bits_per_pixel/8;
    for(int y=0;y<H;y++)for(int x=0;x<W;x++){
        unsigned p=rgb[y][x];
        unsigned value=channel(p>>16,v.red)|channel(p>>8,v.green)|
                       channel(p,v.blue)|channel(255,v.transp);
        unsigned u=v.xres==W?x:y, r=v.xres==W?y:W-1-x;
        if(reverse){u=v.xres-1-u;r=v.yres-1-r;}
        memcpy(fb+(v.yoffset+r)*f.line_length+(v.xoffset+u)*b,&value,b);
    }
}
static int keyboard(void){
    const char *paths[]={getenv("APPLAUNCH_LINUX_KEYBOARD_DEVICE"),
        getenv("LV_LINUX_KEYBOARD_DEVICE"),"/dev/input/by-path/platform-3f804000.i2c-event"};
    for(int i=0;i<35;i++){
        char event[48];
        snprintf(event,sizeof(event),"/dev/input/event%d",i-3);
        const char *path=i<3?paths[i]:event;
        if(!path)continue;
        int fd=open(path,O_RDONLY|O_NONBLOCK|O_CLOEXEC);
        if(fd<0)continue;
        unsigned char bits[KEY_MAX/8+1]={0};
        #define HAS(k) (bits[(k)/8]&(1<<((k)%8)))
        if(ioctl(fd,EVIOCGBIT(EV_KEY,sizeof(bits)),bits)>=0&&HAS(KEY_ESC)&&
           HAS(KEY_1)&&(HAS(KEY_ENTER)||HAS(KEY_OK)||HAS(KEY_KPENTER)))return fd;
        close(fd);
    }
    die("No keyboard");
    return -1;
}
static char key(int code){
    if(code>=KEY_1&&code<=KEY_9)return '1'+code-KEY_1;
    switch(code){
        case KEY_0:return '0';
        case KEY_ESC:return 'E';
        case KEY_ENTER:case KEY_KPENTER:case KEY_OK:return 'O';
        case KEY_BACKSPACE:return 'B';
        case KEY_UP:case KEY_LEFT:case KEY_Z:return 'Z';
        case KEY_DOWN:case KEY_RIGHT:case KEY_C:return 'C';
        case KEY_Q:return 'Q';case KEY_D:return 'D';
        case KEY_S:return 'S';
        case KEY_R:return 'R';
        default:return 0;
    }
}
static void check(JSContext *ctx,JSValue value){
    if(JS_IsException(value)){
        JSValue e=JS_GetException(ctx);
        die(JS_ToCString(ctx,e));
    }
    if(JS_IsString(value)){
        if(replay)die(JS_ToCString(ctx,value));
        fprintf(stderr,"Cannot compute this input\n");
    }
    JS_FreeValue(ctx,value);
}
int main(int argc,char **argv){
    replay=argc==3&&!strcmp(argv[1],"--replay");
    lab=argc==2&&!strcmp(argv[1],"--lab");
    if(argc!=1&&!replay&&!lab)die("Usage: qintian [--replay KEYS | --lab]");
    signal(SIGPIPE,SIG_IGN);
    signal(SIGTERM,stopSignal);signal(SIGINT,stopSignal);signal(SIGHUP,stopSignal);
    atexit(cleanup);
    JSRuntime *rt=JS_NewRuntime();
    JS_SetMaxStackSize(rt,2048*1024);
    JSContext *ctx=JS_NewContext(rt);
    JSValue root=JS_GetGlobalObject(ctx);
    JS_SetPropertyStr(ctx,root,"shelf",JS_NewCFunction(ctx,shelf,"shelf",1));
    JS_SetPropertyStr(ctx,root,"entropy",JS_NewCFunction(ctx,entropy,"entropy",0));
    JS_SetPropertyStr(ctx,root,"paint",JS_NewCFunction(ctx,paint,"paint",5));
    check(ctx,JS_Eval(ctx,script,script_end-script,"app.js",JS_EVAL_TYPE_GLOBAL));
    JSValue step=JS_GetPropertyStr(ctx,root,"step");
    struct pollfd kb={-1,POLLIN,0};
    if(!replay){
        JS_SetPropertyStr(ctx,root,"device",JS_NewCFunction(ctx,bridge,"device",2));
        if(lab){if(!enableDebug())die("Debug session busy");}
        else {kb.fd=keyboard();screen();}
    }
    char k[2]={0};
    const char *keys=replay?argv[2]:"";
    for(;;){
        time_t t=replay?1793001600:time(NULL);
        JSValue args[]={JS_NewString(ctx,k),JS_NewInt64(ctx,t*1000)};
        JSValue result=JS_Call(ctx,step,root,2,args);
        JS_FreeValue(ctx,args[0]);JS_FreeValue(ctx,args[1]);
        int done=JS_IsBool(result)&&JS_ToBool(ctx,result);
        lastError=JS_IsString(result);
        check(ctx,result);
        if(done)break;
        if(replay){
            if(*keys){k[0]=*keys++;continue;}
            printf("P6\n320 170\n255\n");
            for(int y=0;y<H;y++)for(int x=0;x<W;x++)
                for(int b=16;b>=0;b-=8)putchar(rgb[y][x]>>b);
            break;
        }
        frameNo++;
        if(!lab)refresh();
        k[0]=0;
        while(!stopRequested&&!k[0]){
            struct pollfd fds[]={kb,{debugfd,POLLIN,0}};
            int ready=poll(fds,2,500);
            if(ready<0&&errno==EINTR)continue;
            if(ready<0||fds[0].revents&(POLLERR|POLLHUP|POLLNVAL))die("Keyboard unavailable");
            if(debugfd>=0&&seconds()>=debugEnd){endDebug();break;}
            if(fds[1].revents&POLLIN)k[0]=debugRequest();
            struct input_event e;
            if(!k[0]&&(fds[0].revents&POLLIN)&&read(kb.fd,&e,sizeof(e))==sizeof(e)
                &&e.type==EV_KEY&&e.value==1)k[0]=key(e.code);
            if(time(NULL)/60!=t/60)break;
            if((watch||phonefd>=0||!strcmp(viewName,"tools"))&&time(NULL)!=t)break;
        }
        if(stopRequested||(lab&&debugfd<0))break;
    }
    JS_FreeValue(ctx,step);JS_FreeValue(ctx,root);
    JS_FreeContext(ctx);JS_FreeRuntime(rt);
    return failed;
}
