import {showShare,shareKey,renderShare} from './share.js'
import {liveKey,watch,toolsPage} from './watch.js'
// CardputerZero 键盘状态机与绘图。排盘均取自本仓 liuyao-core。
// boot 后由宿主调用 step(key, epochMs)，仅绘图，不保存个人数据。
import { solarToSiZhu } from '../liuyao-core/src/calendar.ts'
import { paipan } from '../liuyao-core/src/paipan.ts'
import { meiHuaByNumbers } from '../liuyao-core/src/meihua.ts'
import { paiBazi } from '../liuyao-core/src/bazi.ts'
import { meridianFromClock } from '../liuyao-core/src/meridian.ts'

import {s,ink,dim,paper,panel,gold,jade,lilac,accents,rose,header,foot,text,rect,center,tile,image,go,stamp,pretty,date} from './ui.js'
import {openQi,openZi,chartKey,renderStars} from './stars.js'
import {save,library,recordsKey,renderRecords} from './records.js'
import {openTarot,tarotKey,renderTarot} from './tarot.js'

function home(){
  image(0)
  const d=date(s.now)
  const [day,time]=pretty(s.now).split('  ')
  text(10,6,'钦天监',gold)
  text(78,8,day,dim,14)
  text(10,29,time,paper,23)
  text(85,34,s.fixed?'手动':'北京',lilac,14)
  if(d.year<1901||d.year>2099)return foot('0 设置北京时间     ESC 退出')
  const a=solarToSiZhu(d)
  if(s.view==='calendar'){
    image(1)
    header('今日历法',pretty(s.now))
    center(160,32,a.lunarText+'   空 '+a.xunKong.join(''),gold)
    ;[a.yearGanZhi,a.monthGanZhi,a.dayGanZhi,a.timeGanZhi].forEach((v,i)=>{
      const x=9+77*i
      tile(x,56,70,57,i===2?0x493659:panel)
      center(x+35,61,'年月日时'[i]+'柱',dim,14)
      center(x+35,82,v,i===2?gold:paper,23)
    })
    const m=meridianFromClock(d.hour,d.minute)
    center(160,122,m.meridian+'    '+m.range.replace('–',' - '),jade,14)
    return foot('0 设时    R 现在    Q 扫码    ESC')
  }
  text(10,59,a.lunarText,paper,14)
  text(160,59,'空 '+a.xunKong.join(''),gold,14)
  ;['六爻','八字','梅花','奇门','紫微','塔罗'].forEach((label,i)=>{
    const x=7+103*(i%3),y=82+34*Math.floor(i/3)
    text(x+32,y+6,label)
    text(x+80,y+8,String(i+1),accents[i],14)
  })
  center(160,152,'OK 历法  7 藏盘  8 时钟  9 设备  0 设时',dim,14)
}
function yao(x,y,w,yang,color){
  if(yang)rect(x,y,w,5,color)
  else {rect(x,y,w/2-3,5,color);rect(x+w/2+3,y,w/2-3,5,color)}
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
  foot('Z/C 翻页  退格 改爻  Q 扫码  S 存')
}
function bazi(){
  const b=s.bazi
  if(!s.page){
    header('八字 · '+b.gender,pretty(s.at))
    ;[b.year,b.month,b.day,b.time].forEach((p,i)=>{
      const x=43+i*78
      tile(x-36,29,72,115,i===2?0x423456:panel)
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
  header('梅花 · 报数',s.first+' / '+s.field+'    第 '+m.movingPosition+' 爻动')
  ;[m.benGua,m.huGua,m.bianGua].forEach((g,i)=>{
    const x=57+103*i
    tile(x-49,29,97,89,i===0?0x41334a:panel)
    center(x,33,['本卦','互卦','变卦'][i],dim,14)
    center(x,54,g.name,i===0?gold:paper)
    center(x,79,'上 '+g.upper.gua+g.upper.wuXing,jade,14)
    center(x,99,'下 '+g.lower.gua+g.lower.wuXing,jade,14)
  })
  center(160,123,'体 '+m.ti.gua+m.ti.wuXing+'    用 '+m.yong.gua+m.yong.wuXing,gold)
  foot('OK 报数    Q 扫码    S 存    ESC')
}
function render(){
  if(typeof device==='function')device('view',s.share?'share':s.view)
  if(s.share){image(1);return renderShare()}
  if(s.view==='watch'){image(1);return watch()}
  if(s.view==='tools'){image(1);return toolsPage()}
  if(s.view!=='home')image(1)
  if(['records','delete'].includes(s.view))return renderRecords()
  if(s.view.startsWith('tarot'))return renderTarot()
  if(['qi','zi','yun'].includes(s.view))return renderStars()
  switch(s.view){
    case 'home':case 'calendar':return home()
    case 'entry':return entry()
    case 'chart':return chart()
    case 'bazi':return bazi()
    case 'plum':return plum()
    case 'clock':
      header(s.after==='yun'?'查询运限 · 北京时间':'设时 · 北京时间','1901 - 2099')
      center(160,44,'依次输入公历年月日时分',dim)
      center(160,74,pretty(s.field.padEnd(12,'_')),gold,23)
      center(160,117,'12 位数字   23 时换日柱',jade,14)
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
function input(k){
  if(s.share)return shareKey(k)
  if(k==='Q')return showShare()
  if(['watch','tools'].includes(s.view))return liveKey(k)
  const digit=/^[0-9]$/.test(k)
  if(['records','delete'].includes(s.view))return recordsKey(k)
  if(k==='S'&&s.view!=='home')return save()
  if(s.view.startsWith('tarot'))return tarotKey(k)
  if(['qi','zi','yun'].includes(s.view))return chartKey(k)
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
    if(digit)s.mode=+k
    if(k==='3'){s.at=s.now;go('upper')}
    if(k==='7')return library()
    if(k==='8'){s.quiet=false;go('watch')}
    if(k==='9'){s.mode=0;go('tools')}
    if(k==='6')return openTarot()
    if(k==='O'&&date(s.now).year>=1901&&date(s.now).year<=2099)go('calendar')
    if(k==='4')return openQi()
    if(k==='5'){s.at=s.now;go('gender')}
    if((k==='1'||k==='2')&&date(s.now).year>=1901&&date(s.now).year<=2099){
      s.at=s.now
      go(k==='1'?'entry':'gender')
    }
    return
  }
  if(s.view==='chart'||s.view==='bazi'){
    if(s.view==='chart'&&k==='B'){go('entry',s.field.slice(0,-1));return}
    const pages=s.view==='bazi'?[0,1]:s.pan.bianGua?[0,1,2]:[0,2]
    if(['Z','C','O'].includes(k))s.page=pages[(pages.indexOf(s.page)+(k==='Z'?-1:1)+pages.length)%pages.length]
    return
  }
  if(s.view==='plum'){if(k==='O'){s.at=s.now;go('upper')};return}
  if(k==='B'){s.field=s.field.slice(0,-1);return}
  if(s.view==='entry'){
    if(digit&&+k>=6&&s.field.length<6)s.field+=k
    if(k==='O'){
      if(s.field.length!==6){s.error='请先录满六爻';return}
      s.pan=paipan({...date(s.at),yaoValues:[...s.field].map(Number)})
      go('chart',s.field)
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
  else {s.plum=meiHuaByNumbers(+s.first,+s.field);go('plum',s.field)}
}
globalThis.step=(k,t)=>{
  s.live=stamp(t);s.now=s.fixed||s.live
  if(k)s.error=''
  try{
    if(input(k)===true)return true
    s.live=stamp(t);s.now=s.fixed||s.live
    render()
    if(!s.share&&s.view!=='tools'&&typeof device==='function'&&device('debugLeft','')>0)rect(0,0,5,5,rose)
  }catch(e){
    rect(0,0,320,170,ink)
    center(160,70,'计算失败，请核对输入',gold)
    foot('ESC 返回')
    return String(e)
  }
  return false
}
