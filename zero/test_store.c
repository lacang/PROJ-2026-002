// 在临时 HOME 下验证真文件路径、权限、原子替换与异常读取。独立测试不会操作用户文件。
#include <quickjs.h>
#include <fcntl.h>
#include <string.h>
#include <unistd.h>
#include <stdlib.h>
#include <stdio.h>
#undef NDEBUG
#include <assert.h>
static int replay=0,lab=0;
#include "storage.h"
int main(void){
    char home[]="/tmp/qintian-store-XXXXXX",path[PATH_MAX];
    assert(mkdtemp(home));
    assert(!setenv("HOME",home,1));
    assert(store_path(path));
    JSRuntime *rt=JS_NewRuntime();
    JSContext *ctx=JS_NewContext(rt);
    JSValue root=JS_GetGlobalObject(ctx);
    JS_SetPropertyStr(ctx,root,"shelf",JS_NewCFunction(ctx,shelf,"shelf",1));
    const char *test="shelf()==='[]' && shelf('[1]') && shelf()==='[1]' && "
                     "shelf('[2]') && !shelf('x'.repeat(32769)) && shelf()==='[2]'";
    JSValue ok=JS_Eval(ctx,test,strlen(test),"test",JS_EVAL_TYPE_GLOBAL);
    assert(JS_IsBool(ok)&&JS_ToBool(ctx,ok));
    struct stat st;
    assert(!stat(path,&st)&&(st.st_mode&0777)==0600);
    assert(!unlink(path)&&!symlink("/dev/null",path));
    assert(JS_IsNull(shelf(ctx,root,0,NULL)));
    assert(!unlink(path)&&!rmdir(home));
    JS_FreeValue(ctx,ok);JS_FreeValue(ctx,root);
    JS_FreeContext(ctx);JS_FreeRuntime(rt);
    puts("PASS · 私有文件、原子替换、大小限制、拒读符号链接");
    return 0;
}
