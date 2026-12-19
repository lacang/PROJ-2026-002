import {dashboard,hall,ritual,plumCards} from './almanac.js'
import {args,freeze,timed,cities,provinces} from './basis.js'
import {openStudy,studied,study,studyKey} from './study.js'
import {ren,renView,renKey} from './ren.js'
import {coinKey,coinStart,coinView} from './coin.js'
import {nav,turn} from './ui.js'
import {showShare,shareKey,renderShare} from './share.js'
import {liveKey,watch,toolsPage} from './watch.js'
// CardputerZero 键盘状态机与绘图。排盘均取自本仓 liuyao-core。
// boot 后由宿主调用 step(key, epochMs)，五术完成后由 records.js 按当前归档选项保存。
import { solarToSiZhu } from '../liuyao-core/src/calendar.ts'
import { paipan } from '../liuyao-core/src/paipan.ts'
import { meiHuaByNumbers } from '../liuyao-core/src/meihua.ts'
import { paiBazi } from '../liuyao-core/src/bazi.ts'
import { meridianFromClock } from '../liuyao-core/src/meridian.ts'

import {s,ink,dim,paper,panel,gold,jade,lilac,accents,rose,header,foot,text,rect,center,tile,image,go,stamp,pretty,date} from './ui.js'
import {openQi,openZi,chartKey,renderStars} from './stars.js'
import {save,library,recordsKey,renderRecords} from './records.js'
import {openTarot,tarotKey,renderTarot} from './tarot.js'

function calendar(){
  const d=date(s.now)
  const a=solarToSiZhu(d)
  if(s.view==='calendar'){
    image(1)
    header('今日历法',pretty(s.now))
    center(160,32,a.lunarText+'   空 '+a.xunKong.join(''),gold)
    ;[a.yearGanZhi,a.monthGanZhi,a.dayGanZhi,a.timeGanZhi].forEach((v,i)=>{
      const x=9+77*i
      tile(x,56,70,57,i===2?0x39291f:panel)
      center(x+35,61,'年月日时'[i]+'柱',dim,14)
      center(x+35,82,v,i===2?gold:paper,23)
    })
    const m=meridianFromClock(d.hour,d.minute)
    center(160,122,m.meridian+'    '+m.range.replace('–',' - '),jade,14)
    return foot('0 设时    R 现在    Q 扫码    ESC')
  }

}
function yao(x,y,w,yang,color){
  if(yang)tile(x,y,w,5,color)
  else {tile(x,y,w/2-3,5,color);tile(x+w/2+3,y,w/2-3,5,color)}
}
function entry(){
  tile(7,29,153,116);tile(167,29,146,116)
  header('六爻 · 自下而上',pretty(s.at))
  for(let i=0;i<6;i++){
    const v=+s.field[i], y=132-19*i
    text(14,y-5,'初二三四五上'[i],v?paper:dim,14)
    if(v){
      yao(43,y,72,v%2,v===6||v===9?gold:jade)
      text(125,y-5,String(v),paper,14)
    }else rect(43,y,72,2,i===s.field.length?gold:panel)
  }
  ;['6 老阴','7 少阳','8 少阴','9 老阳'].forEach((v,i)=>text(199,40+25*i,v,i===0||i===3?gold:paper))
  foot(s.field.length===6?'OK 排盘   退格 修改   ESC 首页':'6-9 录爻   退格 修改   ESC 首页')
}
function chart(){
  const p=s.pan
  if(s.page===2){
    header('六爻 · 起卦',pretty(s.at))
    center(160,42,Object.values(p.siZhu).join('  '),gold)
    center(160,77,'日空 '+p.xunKong.join('')+'    初至上 '+s.field)
    center(160,110,'本卦 '+p.benGua.name+'   '+(p.bianGua?'之 '+p.bianGua.name:'静卦'),jade)
  }else{
    const g=s.page?p.bianGua:p.benGua
    header((s.page?'变':'本')+' · '+g.name+' '+g.gong+'宫',p.siZhu.dayGanZhi+'日  空 '+p.xunKong.join(''))
    ;(s.page?p.bianYaoList:p.yaoList).forEach((v,i)=>{
      const y=129-i*19,c=v.moving?gold:paper
      if(i%2)tile(5,y-1,310,19)
      text(10,y,p.yaoList[i].liuShen,dim)
      text(60,y,v.liuQin,c)
      text(111,y,v.gan+v.zhi+v.wuXing,c)
      yao(182,y+6,62,v.yinYang==='阳',c)
      text(252,y,v.moving?'动':'',gold)
      text(287,y,v.shiYing||'',jade)
    })
  }
  foot('Z/C 翻页   R 详解   Q 码   S 存')
}
function bazi(){
  const b=s.bazi
  if(!s.page){
    header('八字 · '+b.gender,pretty(s.at))
    ;[b.year,b.month,b.day,b.time].forEach((p,i)=>{
      const x=43+i*78
      tile(x-36,29,72,115,i===2?0x372820:panel)
      center(x,32,'年月日时'[i]+'柱',dim,14)
      center(x,50,p.ganTenGod,jade,14)
      center(x,69,p.ganZhi,gold,23)
      center(x,99,p.hidden.map(h=>h.gan).join(''),paper)
      center(x,123,p.naYin,dim,14)
    })
  }else{
    header('大运 · '+b.daYun.direction,'起运 '+b.daYun.startSolar)
    b.daYun.list.slice(0,10).forEach((v,i)=>{
      const x=34+63*(i%5),y=38+53*Math.floor(i/5)
      center(x,y,String(v.startYear),dim,14)
      center(x,y+17,v.ganZhi,gold,23)
    })
  }
  foot('Z/C 大运    Q 扫码   S 存    ESC')
}
function plum(){
  const m=s.plum
  header(m.timeDetail?'梅花 · 时间':'梅花 · 报数',(m.timeDetail?pretty(s.at):s.first+' / '+s.field)+'  '+m.movingPosition+'爻动')
  plumCards(m)
  foot('R 详解   OK 报数   Q 扫码   S 存')

}
function render(){
  if(typeof device==='function')device('view',s.share?'share':s.view)
  if(s.share){image(1);return renderShare()}
  if(s.study){image(1);return study()}
  if(s.view==='watch'){image(1);return watch()}
  if(s.view==='tools'){image(1);return toolsPage()}
  image(1)
  if(['records','delete'].includes(s.view))return renderRecords()
  if(s.view.startsWith('tarot'))return renderTarot()
  if(['qi','zi','yun'].includes(s.view))return renderStars()
  switch(s.view){
    case 'home':return dashboard()
    case 'calendar':return calendar()
    case 'hall':return hall()
    case 'prefs':case 'gate':return ritual()
    case 'coin':return coinView()
    case 'da':case 'xiao':return renView()
    case 'entry':return entry()
    case 'chart':return chart()
    case 'bazi':return bazi()
    case 'plum':return plum()
    case 'clock':
      header(s.after==='yun'?'查询运限 · 北京时间':'设时 · 北京时间','1901 - 2099')
      center(160,44,'依次输入公历年月日时分',dim)
      center(160,74,pretty(s.field.padEnd(12,'_')),gold,23)
      center(160,117,'12 位数字   OK 确认   退格修改',jade,14)
      break
    case 'gender':
      header((s.mode===5?'紫微':'八字')+' · 出生时间','北京时间')
      center(160,47,pretty(s.at),gold,23)
      tile(27,86,128,40);tile(165,86,128,40);center(91,97,'1 男命',jade);center(229,97,'2 女命',lilac)
      return foot('0 修改时间     ESC 首页')
    case 'upper':case 'lower':
      header('梅花 · 报数',s.view==='upper'?'1 / 2':'2 / 2')
      center(160,45,s.view==='upper'?'上卦数':'上卦 '+s.first+'   请输入下卦数')
      center(160,78,s.field||'__',gold,23)
      center(160,118,'范围 1 - 64',dim,14)
      break
  }
  foot('OK 确认    退格 修改    ESC 首页')
}
function archive(){
  if(!s.manualOnly)save(true)
}
function complete(values,method){
  if(method==='time'){freeze();values=timed(s.at).yaoValues}
  s.method=method
  s.pan=paipan({...args(s.at),gender:s.rule.sex,yaoValues:values})
  go('chart',values.join(''));archive()
}
function castArt(i){
  freeze()
  if(i===1){s.mode=3;s.plum=timed(s.at);go('plum')}
  if(i===2){s.mode=4;openQi(s.at)}
  if(i===3||i===4)ren(i===3)
  archive()
}
function prefs(){
  s.prefBack=[s.view,s.page]
  go('prefs')
}
function input(k){
  if(s.share)return shareKey(k)
  if(['home','watch'].includes(s.view)&&(k==='M'||k==='B'||k==='8'&&s.view==='watch')){
    s.menu=!s.menu
    return
  }
  if(k==='Q')return showShare()
  if(s.study)return studyKey(k)
  if(studied()&&k==='7'&&s.view!=='qi')return library()
  if(studied()&&k==='R')return openStudy()
  if(s.view==='coin')return coinKey(k,complete,prefs)
  if(s.view==='prefs'){
    const p=s.pref
    if(k==='E'||k==='B'||k==='O'){go(s.prefBack[0]);s.page=s.prefBack[1]}
    if(k==='1')p.late=p.late==='23'?'00':'23'
    if(k==='2')p.city=p.city<0?0:-1
    if(nav(k))p.city=turn(p.city+1,k,cities.length+1)-1
    if(k==='6'||k==='7'){
      const i=provinces.indexOf(cities[p.city]?.[3])
      const next=turn(i<0&&k==='6'?0:i,k==='6'?'Z':'C',provinces.length)
      p.city=cities.findIndex(c=>c[3]===provinces[next])
    }
    if(k==='3')p.domain=(p.domain+1)%8
    if(k==='4')s.manualOnly=!s.manualOnly
    if(k==='5')p.sex=p.sex==='男'?'女':p.sex==='女'?undefined:'男'
    return
  }
  if(s.view==='hall'||s.view==='gate'){
    if(k==='E'||k==='B'){go(s.view==='hall'?'home':'hall');return}
    if(k==='0'){s.after=s.view;go('clock');return}
    if(k==='R'){s.fixed='';return}
    if(k==='9')return prefs()
    if(s.view==='gate'){
      if(k==='O')return castArt(s.art)
      if(k==='1'&&s.art===1){s.mode=3;freeze();go('upper')}
      return
    }
    if(nav(k))s.page=turn(s.page,k,5)
    if(k==='O'||/^[1-5]$/.test(k)){
      s.fromHall=true
      s.art=k==='O'?s.page:Number(k)-1
      if(!s.art)return coinStart()
      go('gate')
    }
    return
  }
  if(s.view==='tools'&&k==='9')return prefs()
  if(s.view==='tools'&&k==='O'){go('calendar');return}
  if(s.view==='tools'&&/^[1-8]$/.test(k))go('home')
  if(['watch','tools'].includes(s.view))return liveKey(k)
  const digit=/^[0-9]$/.test(k)
  if(['records','delete'].includes(s.view))return recordsKey(k)
  if(k==='S'&&s.view!=='home')return save()
  if(s.view==='da'||s.view==='xiao')return renKey(k)
  if(s.view.startsWith('tarot'))return tarotKey(k)
  if(['qi','zi','yun'].includes(s.view))return chartKey(k)
  if(k==='E'&&s.view==='home'&&s.page){s.page=0;return}
  if(k==='E'&&s.fromHall&&['entry','plum','chart','upper','lower'].includes(s.view)){go('hall');return}
  if(k==='E'){
    if(s.view==='home')return true
    go(s.view==='clock'?s.after:'home')
    return
  }
  if(s.view==='calendar'){
    if(k==='0'){s.after='calendar';go('clock')}
    if(k==='R')s.fixed=''
    if(k==='O')go('home')
    return
  }
  if(s.view==='home'||s.view==='gender'){
    if(k==='0'){s.after=s.view;go('clock');return}
    if(s.view==='gender'){
      if(k==='1'||k==='2'){
        const birth={...date(s.at),gender:k==='1'?'男':'女'}
        if(s.mode===5)return openZi(birth)
        s.bazi=paiBazi(birth)
        go('bazi')
      }
      return
    }
    if(k==='R')s.fixed=''
    if(nav(k)){s.page=turn(s.page,k,5);return}
    if(k==='O'){s.fromHall=false;go('hall');return}
    if(k==='S'){go('calendar');return}
    if(digit){s.mode=+k;s.fromHall=false}
    if(k==='1')return coinStart()
    if(k==='3'){freeze();go('upper')}
    if(k==='7')return library()
    if(k==='8')go('watch')
    if(k==='9'){s.mode=0;go('tools')}
    if(k==='6')return openTarot()
    if(k==='4')return castArt(2)
    if(k==='5'){s.at=s.now;go('gender')}
    if(k==='2'&&date(s.now).year>=1901&&date(s.now).year<=2099){
      s.at=s.now
      go('gender')
    }
    return
  }
  if(s.view==='chart'||s.view==='bazi'){
    if(s.view==='chart'&&k==='B'&&s.method==='manual'){go('entry',s.field.slice(0,-1));return}
    const pages=s.view==='bazi'?[0,1]:s.pan.bianGua?[0,1,2]:[0,2]
    if(['Z','C','O'].includes(k))s.page=pages[(pages.indexOf(s.page)+(k==='Z'?-1:1)+pages.length)%pages.length]
    return
  }
  if(s.view==='plum'){if(k==='O'){freeze();go('upper')};return}
  if(k==='B'){s.field=s.field.slice(0,-1);return}
  if(s.view==='entry'){
    if(digit&&+k>=6&&s.field.length<6)s.field+=k
    if(k==='O'){
      if(s.field.length!==6){s.error='请先录满六爻';return}
      complete([...s.field].map(Number),'manual')
    }
    return
  }
  if(digit&&s.field.length<(s.view==='clock'?12:2))s.field+=k
  if(k!=='O')return
  if(s.view==='clock'){
    const d=date(s.field)
    if(s.field.length!==12||d.year<1901||d.year>2099){s.error='请输入完整日期，年份 1901 - 2099';return}
    try{solarToSiZhu(d)}catch{s.error='日期或时间无效，请修改';return}
    if(s.after==='gender')s.at=s.field
    else if(s.after==='yun'){s.target=s.field;s.flow=null}
    else s.fixed=s.field
    go(s.after)
  }else if(+s.field<1||+s.field>64)s.error='请输入 1 - 64'
  else if(s.view==='upper'){s.first=s.field;go('lower')}
  else {s.plum=meiHuaByNumbers(+s.first,+s.field);go('plum',s.field);archive()}
}
globalThis.step=(k,t)=>{
  s.tick=t
  s.live=stamp(t);s.now=s.fixed||s.live
  if(k)s.error=''
  try{
    if(k&&input(k)===true)return true
    s.live=stamp(t);s.now=s.fixed||s.live
    globalThis.repeatScreen=['home','watch'].includes(s.view)&&!s.share
    globalThis.wantMotion=s.view==='coin'&&!s.share&&!s.abandon&&s.tosses.length<6
    render()
    if(s.archived&&studied()&&!s.share&&!s.study)tile(311,12,5,5,jade)
    if(!s.share&&s.view!=='tools'&&typeof device==='function'&&device('debugLeft','')>0)rect(0,0,5,5,rose)
  }catch(e){
    rect(0,0,320,170,ink)
    center(160,70,'计算失败，请核对输入',gold)
    foot('ESC 返回')
    return String(e)+(e.stack||'')
  }
  return false
}
