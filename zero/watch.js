// 仅展示设备当前北京时间，独立于手动排盘。8 进入，Z/C 切页，退出恢复背光。
// 月日和四柱取自 calendar，时辰取 meridian。背景和数字取 art.py 的本机图集。
import {solarToSiZhu} from '../liuyao-core/src/calendar.ts'
import {meridianFromClock} from '../liuyao-core/src/meridian.ts'
import {s,nav,turn,go,date,pretty,rect,text,center,dim,paper,gold,jade,rose,lilac,tile,header,foot} from './ui.js'

const host=(op)=>typeof device==='function'?Number(device(op,'')):0
let cached,minute
export function liveKey(k){
  if(k==='E'||k==='B'){
    if(s.view==='watch')host('unwatch')
    go('home')
  }else if(s.view==='watch'){
    if(nav(k)||k==='O')s.page=turn(s.page,k,3)
    if(k==='8')s.quiet=!s.quiet
  }else if(k==='D'){
    const was=host('debugLeft')
    if(!host('debug')&&!was)s.error=typeof device==='function'?'调试未能开启':'仅掌机支持无线调试'
  }
}
function digits(time,y){
  let x=30
  for(const ch of time){
    if(ch===':'){
      tile(x+8,y+25,9,9,gold);tile(x+8,y+53,9,9,gold)
      x+=24
    }else{
      paint(x,y,-82-Number(ch),59,86)
      x+=59
    }
  }
}
function dial(d){
  const point=(r,a)=>[Math.round(82+r*Math.sin(a)),Math.round(80-r*Math.cos(a))]
  for(let i=0;i<60;i++){
    const [x,y]=point(68,i*Math.PI/30)
    if(i%5)rect(x-1,y-1,2,2,0x666182)
    else tile(x-4,y-4,8,8,i%15?lilac:gold)
  }
  for(const [length,angle,w,color] of [[35,(d.hour%12+d.minute/60)*Math.PI/6,6,gold],[54,d.minute*Math.PI/30,4,jade]]){
    for(let j=-6;j<length;j++){
      const [x,y]=point(j,angle)
      rect(x-w/2,y-w/2,w,w,color)
    }
  }
  tile(76,74,12,12,paper)
}
export function watch(){
  const light=host('watch')
  const power=host('battery')
  const d=date(s.live), [day,time]=pretty(s.live).split('  ')
  if(minute!==s.live){
    cached=solarToSiZhu(d);minute=s.live
  }
  const a=cached
  const weekday='日一二三四五六'[new Date(Date.UTC(d.year,d.month-1,d.day)).getUTCDay()]
  const bottom=light===-2?'低电量 · 暂停常亮':light===-1?'背光不可用':s.quiet?'':'Z/C 换页    8 隐藏提示    ESC 返回'
  if(s.page===0){
    paint(0,0,-92,320,170)
    text(15,10,day+'   星期'+weekday,paper,14)
    if(power>0)text(260,10,power+'%',jade,14)
    digits(time,31)
    center(160,119,a.lunarText+'   '+a.timeGanZhi+'时',paper)
  }else if(s.page===1){
    dial(d)
    const x=236
    center(x,20,'星期'+weekday+'  '+time,gold)
    center(x,53,day,paper,17)
    center(x,82,a.lunarText,dim,14)
    center(x,114,meridianFromClock(d.hour,d.minute).meridian,jade,14)
  }else{
    center(160,13,day+'   星期'+weekday+'   '+time,paper,17)
    ;[a.yearGanZhi,a.monthGanZhi,a.dayGanZhi,a.timeGanZhi].forEach((v,i)=>{
      const x=9+77*i
      tile(x,44,70,68,i===2?0x463653:0x28293f)
      center(x+35,54,'年月日时'[i],dim,14)
      center(x+35,78,v,i===2?gold:jade,23)
    })
    center(160,124,a.lunarText+'    日空 '+a.xunKong.join(''),gold,14)
  }
  if(bottom)center(160,151,bottom,light<0?rose:dim,14)
}
export function toolsPage(){
  const left=host('debugLeft')
  header('设备与快捷键','v0.3.0')
  text(12,33,'Q   盘面扫码',gold,14);text(163,33,'S   本机收藏',jade,14)
  text(12,56,'8   常亮时钟',lilac,14);text(163,56,'R   恢复现在',paper,14)
  tile(8,82,304,58,left?0x543148:0x292847)
  center(160,89,left?'D 关闭调试   '+left+' 秒':'D 开启无线调试 · 10 分钟',left?rose:paper)
  center(160,116,'允许本机同账号 SSH 看屏和操作',dim,14)
  foot('ESC 首页   调试到期自动关闭')
}
