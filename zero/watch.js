// 仅展示设备当前北京时间，独立于手动排盘。8 进入，Z/C 切页，退出恢复背光。
// 月日和四柱取自 calendar，时辰取 meridian。背景和数字取 art.py 的本机图集。
import {sprite,timeMark,overlay} from './almanac.js'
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
  sprite(170)
  for(const [length,angle,w,color] of [[35,(d.hour%12+d.minute/60)*Math.PI/6,5,gold],[57,d.minute*Math.PI/30,3,paper],[64,(Math.floor(s.tick/1000)%60)*Math.PI/30,1,rose]]){
    // Distance to a round-ended line segment gives subpixel coverage.
    const dx=Math.sin(angle),dy=-Math.cos(angle),r=w/2+.5
    const x0=Math.floor(Math.min(-6*dx,length*dx)-r),x1=Math.ceil(Math.max(-6*dx,length*dx)+r)
    const y0=Math.floor(Math.min(-6*dy,length*dy)-r),y1=Math.ceil(Math.max(-6*dy,length*dy)+r)
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
      const along=Math.min(length,Math.max(-6,dx*x+dy*y))
      const alpha=Math.round(63*Math.min(1,r-Math.hypot(x-dx*along,y-dy*along)))
      if(alpha>0)rect(81+x,82+y,1,1,color+((64+alpha)<<24))
    }
  }
  tile(76,77,11,11,gold)
  tile(79,80,5,5,0x14151a)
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
  if(s.page===0){
    sprite(91)
    text(19,13,day+'    星期'+weekday,dim,14)
    if(power>0)text(264,13,power+'%',jade,14)
    digits(time,36)
    center(160,132,a.lunarText+'    '+a.timeGanZhi+'时',gold)
  }else if(s.page===1){
    dial(d)
    timeMark(167,18,time)
    center(234,78,'星期'+weekday+'   '+day.slice(5),gold,14)
    center(234,102,a.lunarText,paper)
    center(234,129,meridianFromClock(d.hour,d.minute).meridian,jade,14)
  }else{
    sprite(172)
    timeMark(9,4,time)
    text(175,16,day+'   星期'+weekday,dim,14)
    ;[a.yearGanZhi,a.monthGanZhi,a.dayGanZhi,a.timeGanZhi].forEach((v,i)=>{
      const x=44+i*77
      if(i)rect(x-39,62,1,50,0x393637)
      center(x,61,'年月日时'[i]+'柱',dim,14)
      center(x,85,v,i===2?gold:paper,23)
    })
    center(160,132,a.lunarText+'    日空 '+a.xunKong.join(''),gold,14)
  }
  overlay(light,true)
}
export function toolsPage(){
  const left=host('debugLeft')
  header('设备与快捷键','v0.4.1')
  ;['1 六爻     2 八字     3 梅花报数','4 奇门     5 紫微     6 塔罗','7 藏盘     8 时钟     9 问事设置'].forEach((v,i)=>text(15,30+20*i,v,i===2?gold:paper,14))
  tile(8,93,304,49,left?0x44231e:0x1b2323)
  center(160,97,left?'D 关闭调试   '+left+' 秒':'D 开启无线调试 · 10 分钟',left?rose:paper)
  center(160,122,'允许本机同账号 SSH 看屏和操作',dim,14)
  foot('M 显隐钟屏菜单   OK 历法   ESC 返回')
}
