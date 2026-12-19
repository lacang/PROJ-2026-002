// 真实 IIO 链路测试。只读，不访问屏幕、按键、用户藏盘或音频设备。
#define main device_main
#include "device.c"
#undef main
#undef NDEBUG
#include <assert.h>
int main(void){
    JSRuntime *rt=JS_NewRuntime();
    JS_SetMaxStackSize(rt,2048*1024);
    JSContext *ctx=JS_NewContext(rt);
    JSValue root=JS_GetGlobalObject(ctx);
    lab=1;
    assert(openImu());
    JS_SetPropertyStr(ctx,root,"paint",JS_NewCFunction(ctx,paint,"paint",5));
    JS_SetPropertyStr(ctx,root,"disc",JS_NewCFunction(ctx,disc,"disc",7));
    check(ctx,JS_Eval(ctx,script,script_end-script,"app.js",JS_EVAL_TYPE_GLOBAL));
    const char *s="globalThis.shelf=()=> '[]';globalThis.imuReady=true;step('',Date.now());step('O',Date.now());step('1',Date.now())";
    check(ctx,JS_Eval(ctx,s,strlen(s),"test",JS_EVAL_TYPE_GLOBAL));
    JSValue sense=JS_GetPropertyStr(ctx,root,"sense");
    int frames=0,gestures=0;
    for(int i=0;i<160;i++){
        int action=sampleImu(ctx,root,sense);
        assert(action>=0);
        frames+=action==1;
        gestures+=action==2;
        usleep(12000);
    }
    printf("BMI270 160 samples, %d redraws, %d gestures, errors %d\n",frames,gestures,failed);
    closeImu();
    JS_FreeValue(ctx,sense);JS_FreeValue(ctx,root);
    JS_FreeContext(ctx);JS_FreeRuntime(rt);
    return failed||!frames;
}
