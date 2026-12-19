import {nowText,topics} from './almanac.js'
import {chapters,studied} from './study.js'
import {replayCode} from './basis.js'
// 掌机分享层，读取当前内核结果，冻结按 Q 时的文本。二维码库 qrcode-generator (MIT)。
// WLAN / Tailnet 临时链接由宿主生成，浏览器和无网络场景使用分段 UTF-8 文本码。
import qr from 'qrcode-generator'
import {s,pretty,date,turn,nav,rect,center,text,dim,jade,gold,paper,rose,tile} from './ui.js'
import {formatCopyText} from '../liuyao-core/src/format.ts'
import {solarToSiZhu} from '../liuyao-core/src/calendar.ts'
import {meridianFromClock} from '../liuyao-core/src/meridian.ts'
import {RWS_DECK} from '../liuyao-core/src/cards/index.ts'

const cards=RWS_DECK.cards
const stars=a=>a.map(v=>v.name+v.brightness+(v.mutagen?'化'+v.mutagen:'')).join('、')||'无'
const hua=a=>a.map(v=>v.star+'化'+v.mutagen+'→'+(v.toBranch?v.toPalaceName+v.toBranch:'未定位')+(v.isSelf?'(自化)':'')).join('，')
const title=(name,when=s.at)=>['钦天监 · '+name,pretty(when)+' 北京时间']
const note=(rows,pan)=>[...rows,...(pan.timeWarnings||[])]
function exportZi(){
  const z=s.z
  const rows=[...title('紫微斗数 · '+z.gender),z.lunarDate+' '+z.time+' '+z.fiveElementsClass,
    '四柱 '+z.siZhu+(z.lateZi?'（晚子时归次日）':''),'命宫 '+z.soulBranch+' 命主 '+z.soul+' 身宫 '+z.bodyBranch+' 身主 '+z.body]
  if(s.view==='yun'&&s.flow){
    const f=s.flow
    rows.push('运限 '+pretty(s.target)+' 虚岁'+f.nominalAge)
    for(const [k,v] of [[f.decadal.isChildhood?'童限':'大限',f.decadal],['流年',f.yearly],['流月 '+f.monthly.monthLabel,f.monthly]])
      rows.push(k+' '+v.ganZhi+' 落'+v.palaceName+v.palaceGanZhi,hua(v.hua))
  }
  for(const p of z.palaces){
    rows.push('',p.name+' '+p.ganZhi+(p.isBodyPalace?' 身宫':'')+' 大限 '+p.decadalRange.join('-')+'岁',
      '主星 '+stars(p.majorStars),'辅星 '+stars(p.minorStars),'杂曜 '+stars(p.adjectiveStars),
      '三合 '+p.sanFang.sanhe.join('、')+' 对宫 '+p.sanFang.opposite+' 长生 '+p.changsheng12,
      '宫干飞化 '+hua(p.flyHua),'大限四化 '+hua(p.decadalHua))
    if(p.flyIn.length)rows.push('飞入 '+p.flyIn.map(v=>v.fromPalaceName+v.fromBranch+' '+v.star+'化'+v.mutagen).join('，'))
  }
  return note(rows,z)
}
function exportQi(){
  const q=s.q
  const rows=[...title('时家奇门 · 转盘拆补'),Object.values(q.siZhu).join(' '),
    q.jieQi+q.yuan+' '+q.dun+q.ju+'局 时空 '+q.timeKongWang.join(''),
    '值符 '+q.zhiFu.star+' 落'+q.zhiFu.palace+'宫，值使 '+q.zhiShi.door+' 落'+q.zhiShi.palace+'宫']
  for(const p of q.palaces){
    rows.push('',p.palaceName+p.palaceNumber+'宫 '+p.palaceElement+' '+p.god+' '+p.star+' '+p.door,
      ['天盘'+p.skyStem,p.earthStem&&'地盘'+p.earthStem,p.jiGanStem&&'寄干'+p.jiGanStem,
        p.diGod&&'地神'+p.diGod,p.hiddenStems.length?'暗干'+p.hiddenStems.join(''):'',
        ...p.marks,...(p.jiMarks||[]).map(v=>'寄'+v)].filter(Boolean).join(' '))
  }
  return note(rows,q)
}
function exportTarot(){
  const book=s.view==='tarotBook',t=s.table
  const rows=book?['韦特塔罗 · 图鉴']:title('韦特塔罗 · '+t.spread.name)
  const selected=book?[{id:s.book,reverse:s.bookReverse}]:t.cards
  selected.forEach(({id,reverse},i)=>{
    const c=cards[id],pos=book?null:t.spread.positions[i]
    rows.push('',(pos?(i+1)+'. '+pos.label+'  ':'')+c.name+(reverse?' 逆位':' 正位'))
    if(pos)rows.push(pos.meaning)
    rows.push(c.meaning.keywords.join(' · '),c.meaning[reverse?'reversed':'upright'].join('；'),c.meaning.scene)
  })
  return rows
}
export function exportRows(){
  switch(s.view){
    case 'home':return nowText()
    case 'da':case 'xiao':return [s.renText[0]]
    case 'calendar':case 'watch':{
      const when=s.view==='watch'?s.live:s.now,d=date(when),a=solarToSiZhu(d)
      return [...title('历法',when),a.lunarText,[a.yearGanZhi,a.monthGanZhi,a.dayGanZhi,a.timeGanZhi].join(' '),
        '日空 '+a.xunKong.join('')+' '+meridianFromClock(d.hour,d.minute).meridian]
    }
    // 手录界面未采集性别和问事，不导出内核模板的默认性别。
    case 'chart':return [...title('六爻 · 初至上 '+s.field),topics[s.rule.domain].name,s.rule.sex||'性别未设',...formatCopyText(s.pan).split('\n').filter(v=>!/^([男女]测)/.test(v))]
    case 'bazi':{
      const b=s.bazi
      return note([...title('八字 · '+b.gender),'日主 '+b.dayMaster+b.dayMasterWuXing+' 日空 '+b.xunKong.join(''),
        ...[b.year,b.month,b.day,b.time].map((p,i)=>'年月日时'[i]+'柱 '+p.ganZhi+' '+p.ganTenGod+' 藏干 '+p.hidden.map(a=>a.gan+a.tenGod).join(' ')+' '+p.naYin),
        '胎元 '+b.taiYuan+' 命宫 '+b.mingGong+' 身宫 '+b.shenGong,
        '大运 '+b.daYun.direction+' 起运 '+b.daYun.startSolar,...b.daYun.list.slice(0,10).map(v=>v.startYear+' '+v.ganZhi)],b)
    }
    case 'plum':{
      const m=s.plum
      return [...title(m.timeDetail?'梅花 · 时间起卦':'梅花 · 报数 '+s.first+' / '+s.field),'动爻 '+m.movingPosition,
        ...[m.benGua,m.huGua,m.bianGua].map((g,i)=>'本互变'[i]+'卦 '+g.name+' 上'+g.upper.gua+g.upper.wuXing+' 下'+g.lower.gua+g.lower.wuXing),
        '体 '+m.ti.gua+m.ti.wuXing+' 用 '+m.yong.gua+m.yong.wuXing]
    }
    case 'qi':return exportQi()
    case 'zi':case 'yun':return exportZi()
    case 'tarotBook':case 'tarotFace':case 'tarotSummary':return exportTarot()
    default:return null
  }
}
function bytes(value){
  const out=[]
  for(const ch of value){
    const n=ch.codePointAt(0)
    if(n<128)out.push(n)
    else if(n<2048)out.push(192|(n>>6),128|(n&63))
    else if(n<65536)out.push(224|(n>>12),128|((n>>6)&63),128|(n&63))
    else out.push(240|(n>>18),128|((n>>12)&63),128|((n>>6)&63),128|(n&63))
  }
  return out
}
qr.stringToBytes=bytes
if(typeof TextEncoder==='undefined')globalThis.TextEncoder=class{encode(t){return new Uint8Array(bytes(t))}}
// 7-L 码限 154 字节。含四模块白边，320×170 上每模块至少 3×3 像素。
function split(data){
  const parts=[]
  let buf='',used=0
  for(const ch of data){
    const size=bytes(ch).length
    if(used+size>144){parts.push(buf);buf='';used=0}
    buf+=ch;used+=size
  }
  if(buf)parts.push(buf)
  return parts
}
function source(mode){
  const x=s.share
  x.mode=mode;x.index=0;x.code=null;x.quick=false
  x.link=typeof device==='function'?device(mode,x.full):''
  if(!x.link){
    x.mode='plain'
    x.notice=mode==='plain'?'离线文字':mode==='wifi'?'无 Wi-Fi · 文字':'无专网 · 文字'
  }
}
export function showShare(){
  const rows=exportRows()
  if(!rows){s.error='请在盘面按 Q 分享';return}
  const code=studied()?replayCode():''
  if(studied()){
    if(code)rows.splice(1,0,'复现码 '+code)
    for(const [title,...texts] of chapters())rows.push('','【'+title+'】',...texts)
  }
  const full=rows.join('\n')
  if(/undefined|\[object Object\]|NaN/.test(full))throw Error('Invalid export')
  s.share={full,replay:code,parts:split(full)}
  if(typeof previewCopy==='function')previewCopy(full)
  source(typeof device==='function'?'wifi':'plain')
}
export function shareKey(k){
  const x=s.share
  if(k==='E'||k==='B'){
    if(typeof device==='function')device('plain','')
    if(typeof previewCopy==='function')previewCopy('')
    s.share=null
  }else if(k==='0'&&x.replay){
    const quick=!x.quick
    source('plain')
    x.quick=quick
  }else if(k==='Q')source(x.mode==='plain'?'wifi':'plain')
  else if(k==='R')source(x.mode==='tail'?'wifi':'tail')
  else if(k==='O')source(x.mode)
  else if(nav(k)&&!x.link&&!x.quick)x.index=turn(x.index,k,x.parts.length)
}
export function renderShare(){
  const x=s.share
  const remaining=x.link?Number(device('left','')):0
  if(x.link&&remaining<=0){
    center(160,44,'分享已结束',gold,23)
    center(160,99,'OK 重新生成    ESC 返回',paper,14)
    return
  }
  const payload=x.quick?x.replay:x.link||x.parts[x.index]
  if(x.code!==payload){
    const q=qr(0,x.link?'M':'L')
    q.addData(payload,'Byte');q.make()
    x.q=q;x.code=payload
  }
  const n=x.q.getModuleCount(),unit=Math.floor(170/(n+8)),offset=Math.floor((170-n*unit)/2)
  rect(0,0,170,170,0xffffff)
  for(let y=0;y<n;y++)for(let i=0;i<n;i++)if(x.q.isDark(y,i))
    rect(offset+i*unit,offset+y*unit,unit,unit,0)
  const cx=245
  if(x.quick){
    center(cx,11,'扫码取复现码',gold)
    center(cx,43,'离线 · 单码',jade)
    center(cx,73,'复制至网页版',paper,14)
    center(cx,95,'载入同一盘面',paper,14)
    center(cx,122,'0 返回文字',dim,14)
  }else if(x.link){
    center(cx,10,'扫码复制全文',gold)
    center(cx,41,x.mode==='tail'?'同一 Tailnet':'同一 Wi-Fi',paper,14)
    center(cx,66,remaining+' 秒有效',jade,17)
    center(cx,98,'Q 离线文字',dim,14)
    center(cx,119,x.mode==='tail'?'R 切换 Wi-Fi':'R 切换专网',dim,14)
  }else{
    center(cx,9,'扫码取文字',gold)
    center(cx,37,x.notice,dim,14)
    center(cx,62,(x.index+1)+' / '+x.parts.length,jade,23)
    center(cx,96,'Z/C 上一段下一段',paper,14)
    center(cx,119,typeof device==='function'?'Q 同网   R 专网':'页面下方复制全文',dim,14)
  }
  center(cx,146,x.replay&&!x.quick?'0 复现码  ESC 关':'ESC 关闭',paper,14)
}
