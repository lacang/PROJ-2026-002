// 仅按 S 或确认删除时写入。HOME 下单文件，依据 POSIX rename 语义原子替换。
// 通过 shelf() 读、shelf(json) 写，回放进程只在内存保存，不碰用户文件。
#include <sys/stat.h>
#include <errno.h>
#include <limits.h>
#include <pwd.h>

#define MAX_STORE 32768
static int store_path(char path[PATH_MAX]){
    const char *home=getenv("HOME");
    if(!home||*home!='/'){
        struct passwd *pw=getpwuid(getuid());
        if(!pw||!pw->pw_dir||*pw->pw_dir!='/')return 0;
        home=pw->pw_dir;
    }
    int n=snprintf(path,PATH_MAX,"%s/.qintian-zero-v1.json",home);
    return n>0&&n<PATH_MAX-16;
}
static int write_store(const char *path,const char *src,size_t size){
    char tmp[PATH_MAX];
    if(snprintf(tmp,sizeof tmp,"%s.XXXXXX",path)>=PATH_MAX)return 0;
    int fd=mkstemp(tmp);
    if(fd<0)return 0;
    int ok=write(fd,src,size)==(ssize_t)size&&fsync(fd)==0;
    if(close(fd)<0)ok=0;
    if(ok&&rename(tmp,path)==0)return 1;
    unlink(tmp);
    return 0;
}
static JSValue shelf(JSContext *ctx,JSValueConst self,int argc,JSValueConst *args){
    static char fake[MAX_STORE+1]="[]";
    char path[PATH_MAX];
    if(!replay&&!lab&&!store_path(path))return JS_NULL;
    if(argc){
        size_t len;
        const char *json=JS_ToCStringLen(ctx,&len,args[0]);
        if(!json)return JS_EXCEPTION;
        int ok=len<=MAX_STORE;
        if(ok&&(replay||lab))memcpy(fake,json,len+1);
        else if(ok)ok=write_store(path,json,len);
        JS_FreeCString(ctx,json);
        return JS_NewBool(ctx,ok);
    }
    if(replay||lab)return JS_NewString(ctx,fake);
    int fd=open(path,O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
    if(fd<0)return errno==ENOENT?JS_NewString(ctx,"[]"):JS_NULL;
    struct stat st;
    char json[MAX_STORE+1];
    int ok=fstat(fd,&st)==0&&S_ISREG(st.st_mode)&&st.st_uid==getuid()&&
        st.st_size>0&&st.st_size<=MAX_STORE&&read(fd,json,sizeof json)==st.st_size;
    close(fd);
    if(!ok)return JS_NULL;
    return JS_NewStringLen(ctx,json,st.st_size);
}
