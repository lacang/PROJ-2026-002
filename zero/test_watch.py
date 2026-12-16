"""使用临时文件代替背光和电池节点，验证 runtime.h 原有的常亮状态机。"""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run

with TemporaryDirectory() as tmp:
    root=Path(tmp)
    source=Path('runtime.h').read_text()
    before=['/sys/class/backlight/backlight/brightness','/sys/class/power_supply/bq27220-0/capacity']
    for path,filename in zip(before,['screen','battery']):
        assert source.count(path)==1
        source=source.replace(path,str(root/filename))
    assert '/sys/' not in source
    stub="""#define _GNU_SOURCE
#include <time.h>
#include <stdio.h>
#include <unistd.h>
#include <fcntl.h>
#include <poll.h>
#include <string.h>
#include <assert.h>
#define W 320
#define H 170
static unsigned rgb[H][W];
static int lab;
"""
    checks="""
static void set(const char *file,int n){
    FILE *f=fopen(file,"w");
    assert(f&&fprintf(f,"%d\\n",n)>0);
    fclose(f);
}
int main(void){
    set(BACKLIGHT,67);set(BATTERY,98);
    assert(maintain()==1&&watch&&backlight==67);
    set(BACKLIGHT,0);
    assert(maintain()==1&&numberFile(BACKLIGHT)==67);
    set(BATTERY,10);
    assert(maintain()==-2&&!watch&&backlight==-1);
    set(BACKLIGHT,0);
    assert(maintain()==-2&&numberFile(BACKLIGHT)==0);
    set(BATTERY,11);
    assert(maintain()==1&&watch&&numberFile(BACKLIGHT)==32);
    endWatch();
    assert(!watch&&numberFile(BACKLIGHT)==0);
    unlink(BACKLIGHT);
    assert(maintain()==-1&&!watch);
    puts("PASS · 亮度恢复、原厂熄屏后重亮、低电量与设备不可用");
    return 0;
}
"""
    test=root/'test.c'
    test.write_text(stub+source.split('static JSValue bridge(')[0]+checks)
    run(['cc',str(test),'-o',str(root/'test')],check=True)
    run([str(root/'test')],check=True)
