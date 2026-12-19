// Linux IIO。按设备名寻找 BMI270，不假定编号，不写采样率和量程。
#include <math.h>
static int axisfd[6],imuOpen,imuFailed;
static double scales[2];
static void closeImu(void){
    if(imuOpen)for(int i=0;i<6;i++)close(axisfd[i]);
    imuOpen=0;
}
static int openImu(void){
    if(imuFailed||getenv("QINTIAN_NO_IMU"))return 0;
    char file[192],dir[96],name[32];
    for(int n=0;n<32;n++){
        snprintf(dir,sizeof dir,"/sys/bus/iio/devices/iio:device%d",n);
        snprintf(file,sizeof file,"%s/name",dir);
        FILE *f=fopen(file,"r");
        if(!f)continue;
        int ok=fscanf(f,"%31s",name)==1&&!strcmp(name,"bmi270");
        fclose(f);
        if(!ok)continue;
        for(int i=0;i<6;i++){
            const char *kind=i<3?"accel":"anglvel";
            if(i%3==0){
                snprintf(file,sizeof file,"%s/in_%s_scale",dir,kind);
                f=fopen(file,"r");
                ok=f&&fscanf(f,"%lf",scales+i/3)==1&&scales[i/3]>0&&isfinite(scales[i/3]);
                if(f)fclose(f);
            }
            snprintf(file,sizeof file,"%s/in_%s_%c_raw",dir,kind,"xyz"[i%3]);
            if(!ok||(axisfd[i]=open(file,O_RDONLY|O_CLOEXEC))<0){
                while(i)close(axisfd[--i]);
                return 0;
            }
        }
        return imuOpen=1;
    }
    return 0;
}
static int sampleImu(JSContext *ctx,JSValue root,JSValue sense){
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC,&t);
    JSValue a[7];
    a[0]=JS_NewInt64(ctx,t.tv_sec*1000+t.tv_nsec/1000000);
    for(int i=0;i<6;i++){
        char buf[32],*end;
        ssize_t n=pread(axisfd[i],buf,sizeof buf-1,0);
        buf[n>0?n:0]=0;
        long raw=strtol(buf,&end,10);
        if(end==buf||raw>32767||raw< -32768){
            for(int j=0;j<=i;j++)JS_FreeValue(ctx,a[j]);
            imuFailed=1;closeImu();
            JS_SetPropertyStr(ctx,root,"imuReady",JS_FALSE);
            return -1;
        }
        a[i+1]=JS_NewFloat64(ctx,raw*scales[i/3]*(reverse&&i%3!=2?-1:1));
    }
    JSValue result=JS_Call(ctx,sense,root,7,a);
    for(int i=0;i<7;i++)JS_FreeValue(ctx,a[i]);
    int action=0;
    if(!JS_IsException(result))JS_ToInt32(ctx,&action,result);
    check(ctx,result);
    return action;
}

// 碰撞冲量驱动两组衰减金属泛音。跟随系统音量，音频失败不阻塞摇卦。
static int audio=-1;
static pid_t player=-1;
static double ring[2];
static void startRing(void){
    if(getenv("QINTIAN_MUTE")||access("/usr/bin/aplay",X_OK))return;
    if(player>0&&waitpid(player,NULL,WNOHANG)==0)return;
    int p[2];
    if(pipe2(p,O_CLOEXEC))return;
    player=fork();
    if(!player){
        dup2(p[0],STDIN_FILENO);
        close(p[0]);close(p[1]);
        execl("/usr/bin/aplay","aplay","-q","-t","raw","-f","S16_LE","-r","24000","-c","1","--buffer-time=65000",(char*)NULL);
        _exit(1);
    }
    close(p[0]);
    if(player<0){close(p[1]);return;}
    audio=p[1];
    fcntl(audio,F_SETFL,O_NONBLOCK);
    ring[0]=ring[1]=0;
}
static void soundFrame(double hit){
    if(audio<0)return;
    int16_t pcm[800];
    static int phase;
    ring[0]=fmin(4600,ring[0]+hit*10);
    ring[1]=fmin(2600,ring[1]+hit*6);
    for(int i=0;i<800;i++){
        double t=phase*(2*M_PI/24000);
        pcm[i]=ring[0]*sin(t*1423)+ring[1]*sin(t*3271);
        phase=(phase+1)%24000;
        ring[0]*=.99892;ring[1]*=.9972;
    }
    (void)write(audio,pcm,sizeof pcm);
}
