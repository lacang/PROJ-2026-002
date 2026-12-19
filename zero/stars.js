import {args} from './basis.js'
// 时家转盘与紫微斗数掌机视图，直接读内核 qimen / ziwei 的宫位和运限。
// 入口 openQi、openZi，chartKey 只更新会话，renderStars 绘制当前页。
import {paiQiMen} from '../liuyao-core/src/qimen.ts'
import {paiZiwei,ziweiYunXian} from '../liuyao-core/src/ziwei.ts'
import {s,ink,paper,dim,jade,gold,blue,lilac,rose,panel,header,foot,text,tile,center,turn,nav,date,pretty,go,lines} from './ui.js'

const luoshu=[4,9,2,3,5,7,8,1,6]
const branches='寅卯辰巳午未申酉戌亥子丑'
const ring=[12,8,4,0,1,2,3,7,11,15,14,13]
const arrow=' 至 '
export function openQi(at=s.now){
  s.at=at
  s.q=paiQiMen(args(s.at));s.filter=0
  s.focus=s.q.zhiFu.palace-1
  go('qi')
}
export function openZi(birth){
  s.z=paiZiwei(birth)
  s.birth=birth
  s.focus=branches.indexOf(s.z.soulBranch)
  s.target=s.now
  s.flow=null
  go('zi')
}
const stem=x=>x||'--'
function qi(){
  const q=s.q,p=q.palaces[s.focus]
  const filters=['全部','值符','值使','空','马','墓','迫','刑']
  const kind=filters[s.filter]
  const title=q.dun+q.ju+'局  '+q.jieQi+q.yuan
  if(!s.page){
    header(title,s.filter?'筛选 · '+kind:'符 '+q.zhiFu.star+'   使 '+q.zhiShi.door)
    luoshu.forEach((n,i)=>{
      const v=q.palaces[n-1],x=6+103*(i%3),y=29+39*Math.floor(i/3)
      const on=!s.filter?v===p:s.filter===1?n===q.zhiFu.palace:s.filter===2?n===q.zhiShi.palace:
        [...v.marks,...(v.jiMarks||[])].some(m=>m.includes(kind))
      const tone={木:0x182321,水:0x191f26,土:0x25211e,金:0x212227,火:0x291f21}[v.palaceElement]
      tile(x,y,100,37,on?gold:tone||panel)
      text(x+5,y+2,v.palaceName+n,on?ink:dim,14)
      text(x+36,y+2,v.god,on?ink:dim,14)
      text(x+5,y+19,v.star,on?ink:paper,14)
      text(x+36,y+19,v.door,on?ink:gold,14)
      text(x+80,y+2,v.skyStem,on?ink:jade,14)
      text(x+80,y+19,v.earthStem,on?ink:dim,14)
      if(v.jiGanStem)text(x+65,y+2,v.jiGanStem,on?ink:rose,14)
    })
    return foot('1-9 宫   0 局   退格筛选   R 解   Q 码')
  }
  if(s.page===2){
    header('奇门 · 拆补',pretty(s.at))
    center(160,34,Object.values(q.siZhu).join('   '),gold)
    tile(8,60,149,57);tile(163,60,149,57)
    ;[['值符',q.zhiFu.star,q.zhiFu.palace],['值使',q.zhiShi.door,q.zhiShi.palace]].forEach(([k,v,n],i)=>{
      center(82+i*155,65,k+'   '+n+'宫',blue,14)
      center(82+i*155,86,v,paper,23)
    })
    center(160,125,title+'    时空 '+q.timeKongWang.join(''),jade,14)
    return foot('OK 九宫     ESC 返回')
  }
  header(p.palaceName+p.palaceNumber+'宫 · '+p.palaceElement,title)
  ;[[p.star,'九星',gold],[p.door,'八门',blue],[p.god,'八神',jade]].forEach(([v,k,c],i)=>{
    tile(8+i*103,30,98,51)
    center(57+i*103,34,k,dim,14)
    center(57+i*103,54,stem(v),c)
  })
  center(160,87,'天盘 '+stem(p.skyStem)+'    地盘 '+stem(p.earthStem)+'    暗干 '+stem(p.hiddenStems.join('')),paper,14)
  center(160,107,'地神 '+stem(p.diGod)+'    寄干 '+stem(p.jiGanStem)+'    寄标 '+stem(p.jiMarks?.join('')),dim,14)
  center(160,127,p.palaceNumber===5?'中五寄坤二':'标记  '+stem(p.marks.join('  ')),gold,14)
  foot('Z/C 换宫    0 局况    OK 九宫')
}
function ziMap(){
  const z=s.z
  header('紫微 · '+z.gender+'  '+z.fiveElementsClass,pretty(s.at))
  z.palaces.forEach(p=>{
    const i=ring[p.index],x=6+78*(i%4),y=28+30*Math.floor(i/4)
    const on=s.focus===p.index
    tile(x,y,75,28,on?gold:p.isSoulPalace?0x3a2b21:panel)
    text(x+6,y+7,p.name,on?ink:p.isSoulPalace?gold:paper,14)
    text(x+39,y+7,p.ganZhi,on?ink:p.isBodyPalace?jade:dim,14)
  })
  const p=z.palaces[s.focus]
  center(160,62,p.name+'  '+p.decadalRange.join('-')+'岁',gold,14)
  center(160,85,p.majorStars.map(a=>a.name).join(' ')||'空宫',paper)
  foot('Z/C 选宫   OK 星曜   1 命盘   2 运限')
}
function ziOverview(){
  const z=s.z
  header('紫微 · 本命',z.lateZi?'晚子时 · 次日':z.fiveElementsClass)
  center(160,32,z.lunarDate+' '+z.time,gold)
  center(160,58,z.siZhu,paper)
  tile(8,85,149,54);tile(163,85,149,54)
  ;[['命',z.soulBranch,z.soul],['身',z.bodyBranch,z.body]].forEach(([k,b,v],i)=>{
    center(82+i*155,91,k+'宫 '+b,lilac,14)
    center(82+i*155,112,k+'主 '+v,paper)
  })
  foot('OK 十二宫    2 运限    ESC 返回')
}
function palaceRows(p){
  const name=a=>a.name+(a.brightness?' '+a.brightness:'')+(a.mutagen?' 化'+a.mutagen:'')
  const rows=[]
  for(const [label,stars] of [['主星',p.majorStars],['辅星',p.minorStars],['杂曜',p.adjectiveStars]]){
    let line=label+'   '
    for(const a of stars){
      if(lines(line+name(a),284).length>1){rows.push(line);line='       '}
      line+=name(a)+'  '
    }
    rows.push(stars.length?line:label+'   --')
  }
  rows.push('三合   '+p.sanFang.sanhe.join(' ' )+'    对宫 '+p.sanFang.opposite)
  rows.push('大限   '+p.decadalRange.join('-')+'岁   '+p.decadalGanZhi+'   '+p.changsheng12)
  return rows
}
function huaRows(list){
  return list.map(v=>v.mutagen+'    '+v.star+arrow+(v.toBranch?v.toPalaceName+' '+v.toBranch:'--')+(v.isSelf?'  自化':''))
}
function list(rows){
  rows.forEach((str,i)=>{
    if(i%2===0)tile(8,29+i*23,304,22)
    text(16,33+i*23,str,i===0?gold:paper,14)
  })
}
function ziPages(p){
  const pages=[],rows=palaceRows(p)
  while(rows.length)pages.push(['星曜',rows.splice(0,5)])
  pages.push(['宫干飞化',huaRows(p.flyHua)],['大限四化',huaRows(p.decadalHua)])
  const incoming=p.flyIn.map(v=>v.fromPalaceName+' '+v.fromBranch+'   '+v.star+' 化'+v.mutagen+(v.isSelf?'  自化':''))
  while(incoming.length)pages.push(['飞入',incoming.splice(0,5)])
  return pages
}
function zi(){
  if(!s.page)return ziMap()
  if(s.page===-1)return ziOverview()
  const p=s.z.palaces[s.focus],pages=ziPages(p)
  const [name,rows]=pages[s.page-1]
  header(p.name+'  '+p.ganZhi+' · '+name,s.page+' / '+pages.length)
  list(rows)
  foot('Z/C 换宫   OK 下一页   ESC 十二宫')
}
function yun(){
  if(!s.flow){
    if(s.target<s.at){
      header('运限查询',pretty(s.target))
      center(160,64,'查询时间早于出生时间',gold)
      return foot('0 修改查询时间    ESC 十二宫')
    }
    try{s.flow=ziweiYunXian(s.birth,date(s.target))}
    catch{
      header('运限查询',pretty(s.target))
      center(160,64,'此日期暂无运限数据',gold)
      return foot('0 修改查询时间    ESC 十二宫')
    }
  }
  const y=s.flow,scope=[y.decadal,y.yearly,y.monthly][s.page]
  const title=[y.decadal.isChildhood?'童限':'大限','流年','流月 '+y.monthly.monthLabel][s.page]
  header(title+'  '+scope.ganZhi,y.solarDate+'   虚岁 '+y.nominalAge)
  list(['命宫   '+scope.palaceName+' '+scope.palaceGanZhi+(s.page===0&&!scope.isChildhood?'   '+scope.range.join('-')+'岁':''),...huaRows(scope.hua)])
  foot('Z/C 运限   0 改期   Q 扫码   ESC')
}
export function chartKey(k){
  if(s.view==='yun'){
    if(k==='0'){s.after='yun';go('clock')}
    if(nav(k)||k==='O')s.page=turn(s.page,k,3)
    if(k==='E')go('zi')
    return
  }
  if(s.view==='qi'&&k==='B'&&!s.page){s.filter=(s.filter+1)%8;return}
  if(k==='E'||k==='B'){
    if(s.page)s.page=0
    else go(s.view==='qi'&&s.fromHall?'hall':'home')
    return
  }
  if(s.view==='qi'){
    if(k==='0')s.page=s.page===2?0:2
    if(/^[1-9]$/.test(k)){s.focus=+k-1;s.page=1}
    if(k==='O')s.page=s.page?0:1
    if(nav(k)){s.filter=0;s.focus=turn(s.focus,k,9);if(s.page===2)s.page=0}
    return
  }
  if(k==='1')s.page=s.page===-1?0:-1
  if(k==='2')go('yun')
  if(nav(k)){s.focus=turn(s.focus,k,12);s.page=s.page>0?1:0}
  if(k==='O')s.page=(s.page+1)%(ziPages(s.z.palaces[s.focus]).length+1)
}
export function renderStars(){
  if(s.view==='qi')return qi()
  if(s.view==='zi')return zi()
  yun()
}
