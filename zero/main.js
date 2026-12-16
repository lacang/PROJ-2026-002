// CardputerZero 键盘状态机与绘图。排盘均取自本仓 liuyao-core。
// boot 后由宿主调用 step(key, epochMs)，仅绘图，不保存个人数据。
import { solarToSiZhu } from '../liuyao-core/src/calendar.ts'
import { paipan } from '../liuyao-core/src/paipan.ts'
import { meiHuaByNumbers } from '../liuyao-core/src/meihua.ts'
import { paiBazi } from '../liuyao-core/src/bazi.ts'
import { meridianFromClock } from '../liuyao-core/src/meridian.ts'

const ink=0x0b1c24, panel=0x142e37, jade=0x74e3c4, gold=0xffc56d, paper=0xfff5dc, dim=0xaac5c8
const s={view:'home', now:'', fixed:'', field:'', page:0, error:''}
const text=(x,y,str,color=paper,size=17)=>paint(x,y,color,size,String(str))
const rect=(x,y,w,h,color)=>paint(x,y,color,w,h)
const stamp=t=>new Date(t+28800000).toISOString().replace(/\D/g,'').slice(0,12)
const pretty=d=>d.slice(0,4)+'-'+d.slice(4,6)+'-'+d.slice(6,8)+'  '+d.slice(8,10)+':'+d.slice(10)
const date=d=>({year:+d.slice(0,4),month:+d.slice(4,6),day:+d.slice(6,8),hour:+d.slice(8,10),minute:+d.slice(10)})
const go=(view,field='')=>Object.assign(s,{view,field,page:0,error:''})
function header(title,tag){
  rect(0,0,320,27,panel)
  rect(9,6,4,15,gold)
  text(21,5,title,paper)
  text(312-width(tag,14),6,tag,jade,14)
}
function width(str,n){
  return [...str].reduce((a,c)=>a+(c.charCodeAt(0)<128?Math.ceil(n/2):n),0)
}
function center(x,y,str,color=paper,size=17){
  text(x-Math.floor(width(str,size)/2),y,str,color,size)
}
function foot(str){
  rect(0,148,320,22,panel)
  center(160,152,s.error||str,s.error?gold:dim,14)
}
function yao(x,y,w,yang,color){
  if(yang)rect(x,y,w,5,color)
  else {rect(x,y,w/2-3,5,color);rect(x+w/2+3,y,w/2-3,5,color)}
}
function home(){
  header('钦天监',s.fixed?'手动 · 北京时间':'今日 · 北京时间')
  text(10,35,pretty(s.now),gold,17)
  const d=date(s.now)
  if(d.year<1901||d.year>2099){
    center(160,88,'请按 0 设置北京时间',gold)
    return foot('0 校时     ESC 退出')
  }
  const a=solarToSiZhu(d)
  text(177,36,meridianFromClock(d.hour,d.minute).meridian,jade,14)
  text(10,59,a.lunarText,dim,14)
  text(232,59,'空 '+a.xunKong.join(''),gold,14)
  ;[a.yearGanZhi,a.monthGanZhi,a.dayGanZhi,a.timeGanZhi].forEach((v,i)=>{
    const x=10+i*77
    text(x,85,'年月日时'[i],dim,14)
    text(x+17,78,v,i===2?gold:paper,23)
  })
  ;['1 六爻','2 八字','3 梅花'].forEach((v,i)=>{
    rect(10+i*103,111,94,30,panel)
    center(57+i*103,117,v,jade)
  })
  foot('0 设时    R 现在    ESC 退出')
}
function entry(){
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
      text(10,y,p.yaoList[i].liuShen,dim)
      text(60,y,v.liuQin,c)
      text(111,y,v.gan+v.zhi+v.wuXing,c)
      yao(182,y+6,62,v.yinYang==='阳',c)
      text(252,y,v.moving?'动':'',gold)
      text(287,y,v.shiYing||'',jade)
    })
  }
  foot('Z/C 翻页   退格 改爻   ESC 首页')
}
function bazi(){
  const b=s.bazi
  if(!s.page){
    header('八字 · '+b.gender,pretty(s.at))
    ;[b.year,b.month,b.day,b.time].forEach((p,i)=>{
      const x=43+i*78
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
  foot('Z/C 四柱与大运    ESC 首页')
}
function plum(){
  const m=s.plum
  header('梅花 · 报数',s.first+' / '+s.field+'    第 '+m.movingPosition+' 爻动')
  ;[m.benGua,m.huGua,m.bianGua].forEach((g,i)=>{
    const x=57+103*i
    center(x,33,['本卦','互卦','变卦'][i],dim,14)
    center(x,54,g.name,i===0?gold:paper)
    center(x,79,'上 '+g.upper.gua+g.upper.wuXing,jade,14)
    center(x,99,'下 '+g.lower.gua+g.lower.wuXing,jade,14)
  })
  center(160,123,'体 '+m.ti.gua+m.ti.wuXing+'    用 '+m.yong.gua+m.yong.wuXing,gold)
  foot('OK 重新报数    ESC 首页')
}
function render(){
  rect(0,0,320,170,ink)
  switch(s.view){
    case 'home':return home()
    case 'entry':return entry()
    case 'chart':return chart()
    case 'bazi':return bazi()
    case 'plum':return plum()
    case 'clock':
      header('设时 · 北京时间','1901 - 2099')
      center(160,44,'依次输入公历年月日时分',dim)
      center(160,74,pretty(s.field.padEnd(12,'_')),gold,23)
      center(160,117,'12 位数字   23 时换日柱',jade,14)
      break
    case 'gender':
      header('八字 · 确认出生时间','北京时间')
      center(160,47,pretty(s.at),gold,23)
      center(160,92,'1 男命      2 女命')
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
  const digit=/^[0-9]$/.test(k)
  if(k==='E'){if(s.view==='home')return true;go('home');return}
  if(s.view==='home'||s.view==='gender'){
    if(k==='0'){s.after=s.view;go('clock');return}
    if(s.view==='gender'){
      if(k==='1'||k==='2'){
        s.bazi=paiBazi({...date(s.at),gender:k==='1'?'男':'女'})
        go('bazi')
      }
      return
    }
    if(k==='R')s.fixed=''
    if(k==='3')go('upper')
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
  if(s.view==='plum'){if(k==='O')go('upper');return}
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
    else s.fixed=s.field
    go(s.after)
  }else if(+s.field<1||+s.field>64)s.error='请输入 1 - 64'
  else if(s.view==='upper'){s.first=s.field;go('lower')}
  else {s.plum=meiHuaByNumbers(+s.first,+s.field);go('plum',s.field)}
}
globalThis.step=(k,t)=>{
  s.now=s.fixed||stamp(t)
  if(k)s.error=''
  try{
    if(input(k))return true
    s.now=s.fixed||stamp(t)
    render()
  }catch(e){
    rect(0,0,320,170,ink)
    center(160,70,'计算失败，请核对输入',gold)
    foot('ESC 返回')
    return String(e)
  }
  return false
}
