// 韦特塔罗掌机牌桌。数据、洗牌、正逆位与牌阵均基于本仓库 cards 内核。
// 仅在确定牌阵后洗牌，选位后手动翻开，已抽的牌及方向保留至离开本局。
import {RWS_DECK,BUILTIN_SPREADS,shuffle,secureRandomInt} from '../liuyao-core/src/cards/index.ts'
import {s,ink,dim,paper,gold,jade,lilac,rose,header,foot,text,center,tile,image,rect,turn,nav,go,lines} from './ui.js'

const deck=RWS_DECK.cards
const spreads=BUILTIN_SPREADS
const indices=deck.map((_,i)=>i)
const short=['单张日抽','时间流','现状建议','凯尔特','六芒星','双人关系','二择一','周运','十二宫']
if(typeof globalThis.entropy==='function'){
  globalThis.crypto={getRandomValues(buf){
    for(let i=0;i<buf.length;i++)buf[i]=globalThis.entropy()
    return buf
  }}
}
export function openTarot(){
  s.reverse=true
  s.choice=0
  go('tarot')
}
function select(){
  header('韦特塔罗',s.reverse?'R 正逆位   0 图鉴':'R 仅正位   0 图鉴')
  spreads.forEach((spread,i)=>{
    const x=6+103*(i%3),y=29+39*Math.floor(i/3)
    const chosen=i===s.choice
    tile(x,y,100,36,chosen?gold:0x2b2844)
    text(x+7,y+11,String(i+1),chosen?ink:gold,14)
    center(x+59,y+10,short[i],chosen?ink:paper,14)
  })
  const a=spreads[s.choice]
  foot(a.name+'  '+a.count+'张  OK 洗牌')
}
function begin(){
  if(!globalThis.crypto?.getRandomValues){s.error='本机随机源不可用';return}
  s.at=s.now
  const pile=shuffle(indices)
  s.table={spread:spreads[s.choice],pile,cards:[],index:0,cursor:0}
  go('tarotPick')
}
function pick(){
  const t=s.table,pos=t.spread.positions[t.index]
  header(t.spread.name,(t.index+1)+' / '+t.spread.count)
  const top=lines(pos.meaning,280)
  center(160,32,pos.label,gold)
  top.slice(0,2).forEach((v,i)=>center(160,55+i*16,v,dim,14))
  // 以 15 张为一屏，显示当前选择在剩余整叠牌中的相对位置。
  const left=Math.min(Math.max(0,t.cursor-7),t.pile.length-15)
  for(let i=0;i<15;i++){
    const active=left+i===t.cursor,x=12+20*i,y=active?89:98
    tile(x,y,17,29,active?gold:0x504779)
    const c=active?ink:lilac
    rect(x+3,y+3,11,23,c)
    rect(x+4,y+4,9,21,active?gold:0x504779)
    for(let j=-4;j<=4;j++){
      const w=3-Math.floor(0.7*Math.abs(j))
      rect(x+9-w,y+14+j,2*w-1,1,c)
    }
  }
  center(160,131,'第 '+(t.cursor+1)+' / '+t.pile.length+' 张',gold,14)
  foot('Z/C 选位   数字直达   OK 取牌')
}
function take(){
  const t=s.table
  if(s.field&&(+s.field<1||+s.field>t.pile.length)){s.error='请输入 1 至 '+t.pile.length;return}
  const reverse=s.reverse&&secureRandomInt(2)===1
  const [id]=t.pile.splice(t.cursor,1)
  t.cards.push({id,reverse})
  go('tarotBack')
}
function face(){
  const library=s.view==='tarotBook',t=s.table
  const back=s.view==='tarotBack'
  const {id,reverse}=library?{id:s.book,reverse:s.bookReverse}:t.cards[t.index]
  const card=deck[id],m=card.meaning
  const pos=library?card.group:t.spread.positions[t.index].label
  const counter=library?(id+1)+' / 78':(t.index+1)+' / '+t.spread.count
  image(back?2:3+id,8,7,!back&&reverse)
  text(97,9,pos,gold,14)
  text(263,9,counter,dim,14)
  if(back){
    center(201,50,'牌已落位',paper,23)
    tile(131,92,142,34,0x433656)
    center(202,100,'OK  翻开',gold)
    return foot('手动翻牌    ESC 离开本局')
  }
  text(97,33,card.name,paper,23)
  tile(254,32,56,25,reverse?0x543047:0x1c4341)
  center(282,37,reverse?'逆位':'正位',reverse?rose:jade,14)
  const rows=s.page?lines(m.scene,210):m[reverse?'reversed':'upright'].flatMap(v=>lines(v,210))
  if(s.page)text(97,61,'牌面图景',lilac,14)
  rows.slice(0,s.page?4:5).forEach((line,i)=>text(97,(s.page?79:62)+i*17,line,i?dim:paper,14))
  if(library)return foot('Z/C 换牌   R 正逆   OK 图景   ESC')
  const action=t.index+1<t.cards.length?'后张':t.cards.length<t.spread.count?'选牌':'全阵'
  foot('OK '+action+'  Z/C 回看  R 图景  Q 码  ESC')
}
function summary(){
  const t=s.table
  header(t.spread.name,'全阵  '+t.cards.length+' 张')
  const start=4*Math.floor(t.index/4)
  t.cards.slice(start,start+4).forEach(({id,reverse},i)=>{
    const j=start+i,y=30+i*29,active=j===t.index
    tile(7,y,306,26,active?0x4a3952:0x25263d)
    text(14,y+6,String(j+1),active?gold:dim,14)
    text(38,y+6,t.spread.positions[j].label,dim,14)
    text(192,y+6,deck[id].name,paper,14)
    text(273,y+6,reverse?'逆位':'正位',reverse?rose:jade,14)
  })
  foot('Z/C 选牌  OK 细看  Q 扫码  S 存  ESC')
}
export function renderTarot(){
  if(s.view==='tarot')return select()
  if(s.view==='tarotPick')return pick()
  if(s.view==='tarotSummary')return summary()
  if(s.view==='tarotExit'){
    header('结束本局','仅保留在内存中')
    center(160,58,'离开后将清空本次牌阵',paper)
    center(160,103,'OK 离开     ESC 继续',gold)
    return
  }
  face()
}
export function tarotKey(k){
  const t=s.table
  if(s.view==='tarotExit'){
    if(k==='E')s.view=s.oldView
    if(k==='O'){s.table=null;go('tarot')}
    return
  }
  if(k==='E'){
    if(s.view==='tarot')go('home')
    else if(s.view==='tarotBook')go('tarot')
    else if(s.view==='tarotSummary'){s.table=null;go('tarot')}
    else if(s.view==='tarotFace'&&t.cards.length===t.spread.count)go('tarotSummary')
    else {s.oldView=s.view;s.view='tarotExit'}
    return
  }
  if(s.view==='tarot'){
    if(nav(k))s.choice=turn(s.choice,k,spreads.length)
    if(/^[1-9]$/.test(k))s.choice=+k-1
    if(k==='R')s.reverse=!s.reverse
    if(k==='O')begin()
    if(k==='0'){s.book=0;s.bookReverse=false;go('tarotBook')}
    return
  }
  if(s.view==='tarotBook'){
    if(nav(k))s.book=turn(s.book,k,78)
    if(/^[1-5]$/.test(k))s.book=[0,22,36,50,64][+k-1]
    if(k==='O')s.page=1-s.page
    if(k==='R')s.bookReverse=!s.bookReverse
    return
  }
  if(s.view==='tarotPick'){
    if(nav(k)){s.field='';t.cursor=turn(t.cursor,k,t.pile.length)}
    if(k==='B')s.field=s.field.slice(0,-1)
    if(/^[0-9]$/.test(k))s.field=(s.field.length===2?'':s.field)+k
    if(s.field){
      if(+s.field>=1&&+s.field<=t.pile.length)t.cursor=+s.field-1
      else s.error='请输入 1 至 '+t.pile.length
    }else if(k==='B')t.cursor=0
    if(k==='O')take()
    return
  }
  if(s.view==='tarotBack'){if(k==='O')go('tarotFace');return}
  if(nav(k)){t.index=turn(t.index,k,t.cards.length);s.page=0}
  if(s.view==='tarotSummary'){if(k==='O')go('tarotFace');return}
  if(k==='R')s.page=1-s.page
  if(k==='O'){
    if(t.index+1<t.cards.length){t.index++;s.page=0}
    else if(t.cards.length===t.spread.count){t.index=0;go('tarotSummary')}
    else {t.cursor=0;t.index++;go('tarotPick')}
  }
}
