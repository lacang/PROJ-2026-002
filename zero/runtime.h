// 常亮页、临时取盘与 SSH 调试。基于 Linux 接口和 CardputerZero 原厂 backlight。
// 仅交互模式接触系统。调试套接字限定本机同 UID，关闭/退出立即停止服务。
#include <signal.h>
#include <sys/wait.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <stddef.h>
#include <errno.h>

#define BACKLIGHT "/sys/class/backlight/backlight/brightness"
#define BATTERY "/sys/class/power_supply/bq27220-0/capacity"
static int backlight=-1,watch,debugfd=-1,phonefd=-1;
static pid_t sharepid=-1;
static long long shareEnd,debugEnd;
static unsigned frameNo;
static char viewName[32]="home";
static int lastError;
static volatile sig_atomic_t stopRequested;
static void stopSignal(int sig){stopRequested=1;}
static long long seconds(void){
    struct timespec ts;
    clock_gettime(CLOCK_BOOTTIME,&ts);
    return ts.tv_sec;
}
static int numberFile(const char *file){
    FILE *f=fopen(file,"r");
    if(!f)return -1;
    int n;
    int ok=fscanf(f,"%d",&n);
    fclose(f);
    return ok==1?n:-1;
}
static int brightness(int value){
    int fd=open(BACKLIGHT,O_WRONLY|O_CLOEXEC);
    if(fd<0)return 0;
    int ok=dprintf(fd,"%d\n",value)>0;
    close(fd);
    return ok;
}
static void endWatch(void){
    if(backlight>=0)brightness(backlight);
    backlight=-1;
    watch=0;
}
static int maintain(void){
    if(lab){watch=1;return 2;}
    int capacity=numberFile(BATTERY);
    if(capacity>=0&&capacity<=10){endWatch();return -2;}
    int current=numberFile(BACKLIGHT);
    if(current<0||access(BACKLIGHT,W_OK)!=0){endWatch();return -1;}
    if(backlight<0)backlight=current;
    if(current==0&&!brightness(backlight>0?backlight:32)){endWatch();return -1;}
    watch=1;
    return 1;
}
static void endShare(void){
    if(phonefd>=0)close(phonefd);
    phonefd=-1;
    if(sharepid>0){
        kill(sharepid,SIGTERM);
        while(waitpid(sharepid,NULL,0)<0&&errno==EINTR){}
    }
    sharepid=-1;
    shareEnd=0;
}
static int startShare(const char *mode,const char *data,char *url,size_t cap){
    endShare();
    int pair[2];
    size_t n=strlen(data);
    if(!n||n>65536||socketpair(AF_UNIX,SOCK_STREAM|SOCK_CLOEXEC,0,pair))return 0;
    sharepid=fork();
    if(sharepid==0){
        dup2(pair[1],STDIN_FILENO);dup2(pair[1],STDOUT_FILENO);
        close(pair[0]);close(pair[1]);
        execl("/usr/bin/python3","python3","-I","/usr/share/qintian-zero/phone.py",mode,(char *)NULL);
        _exit(127);
    }
    close(pair[1]);phonefd=pair[0];
    if(sharepid<0||dprintf(phonefd,"%zu\n",n)<0||write(phonefd,data,n)!=(ssize_t)n)goto fail;
    struct pollfd fd={phonefd,POLLIN,0};
    if(poll(&fd,1,3500)<=0)goto fail;
    ssize_t got=read(phonefd,url,cap-1);
    if(got<=8||url[got-1]!='\n'||memcmp(url,"http://",7))goto fail;
    url[got-1]=0;
    shareEnd=seconds()+180;
    return 1;
fail:
    endShare();return 0;
}
static void endDebug(void){
    if(debugfd>=0)close(debugfd);
    debugfd=-1;
    debugEnd=0;
}
static int enableDebug(void){
    struct sockaddr_un addr={.sun_family=AF_UNIX};
    int len=snprintf(addr.sun_path+1,sizeof(addr.sun_path)-1,"qintian-zero.%u",getuid());
    debugfd=socket(AF_UNIX,SOCK_SEQPACKET|SOCK_CLOEXEC|SOCK_NONBLOCK,0);
    if(debugfd<0||bind(debugfd,(struct sockaddr*)&addr,offsetof(struct sockaddr_un,sun_path)+1+len)||listen(debugfd,2)){
        endDebug();return 0;
    }
    debugEnd=seconds()+600;
    return 1;
}
static char debugRequest(void){
    int fd=accept4(debugfd,NULL,NULL,SOCK_CLOEXEC);
    if(fd<0)return 0;
    struct ucred cred;
    socklen_t bytes=sizeof(cred);
    char command[32]={0},keycode=0;
    struct timeval tv={.tv_usec=300000};
    setsockopt(fd,SOL_SOCKET,SO_RCVTIMEO,&tv,sizeof(tv));
    setsockopt(fd,SOL_SOCKET,SO_SNDTIMEO,&tv,sizeof(tv));
    if(getsockopt(fd,SOL_SOCKET,SO_PEERCRED,&cred,&bytes)||cred.uid!=getuid())goto finish;
    int n=recv(fd,command,sizeof(command)-1,0);
    if(n<1)goto finish;
    if(!strcmp(command,"status")){
        char info[256];
        int size=snprintf(info,sizeof info,"{\"view\":\"%s\",\"frames\":%u,\"seconds_left\":%lld,\"watch\":%d,\"error\":%d,\"battery\":%d,\"brightness\":%d}\n",viewName,frameNo,debugEnd-seconds(),watch,lastError,numberFile(BATTERY),numberFile(BACKLIGHT));
        send(fd,info,size,0);
    }else if(!strcmp(command,"screen")){
        unsigned char row[W*3];
        for(int j=0;j<H;j++){
            for(int i=0;i<W;i++)for(int c=0;c<3;c++)row[3*i+c]=rgb[j][i]>>(16-8*c);
            if(send(fd,row,sizeof row,0)<0)break;
        }
    }else if(n==5&&!memcmp(command,"key ",4)&&command[4]&&strchr("0123456789ZCOEBRSQM",command[4])){
        keycode=command[4];send(fd,"OK\n",3,0);
    }else send(fd,"INVALID\n",8,0);
finish:
    close(fd);
    return keycode;
}
static void cleanup(void){endShare();endDebug();endWatch();}
static JSValue bridge(JSContext *ctx,JSValueConst self,int argc,JSValueConst *args){
    if(argc<1)return JS_UNDEFINED;
    const char *op=JS_ToCString(ctx,args[0]);
    if(!op)return JS_EXCEPTION;
    JSValue out=JS_NewInt32(ctx,0);
    if(!strcmp(op,"wifi")||!strcmp(op,"tail")){
        const char *data=argc>1?JS_ToCString(ctx,args[1]):NULL;
        char url[128];
        if(data&&startShare(op,data,url,sizeof url))out=JS_NewString(ctx,url);
        if(data)JS_FreeCString(ctx,data);
    }else if(!strcmp(op,"plain"))endShare();
    else if(!strcmp(op,"left")){
        struct pollfd p={phonefd,POLLIN,0};
        if(shareEnd<=seconds()||poll(&p,1,0)>0)endShare();
        if(shareEnd)out=JS_NewInt32(ctx,shareEnd-seconds());
    }else if(!strcmp(op,"watch"))out=JS_NewInt32(ctx,maintain());
    else if(!strcmp(op,"unwatch"))endWatch();
    else if(!strcmp(op,"debug")){
        if(debugfd<0)enableDebug();else endDebug();
        out=JS_NewInt32(ctx,debugfd>=0);
    }else if(!strcmp(op,"debugLeft"))out=JS_NewInt32(ctx,debugfd>=0?debugEnd-seconds():0);
    else if(!strcmp(op,"battery"))out=JS_NewInt32(ctx,numberFile(BATTERY));
    else if(!strcmp(op,"view")&&argc>1){
        const char *name=JS_ToCString(ctx,args[1]);
        if(name){
            if(watch&&strcmp(name,"watch")&&strcmp(name,"home"))endWatch();
            snprintf(viewName,sizeof viewName,"%s",name);
            JS_FreeCString(ctx,name);
        }
    }
    JS_FreeCString(ctx,op);
    return out;
}
