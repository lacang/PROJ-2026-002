import {freeze,defaults,args,timed,cities} from './basis.js'
import {ren} from './ren.js'
// 八项本地藏盘。仅储存必要输入和已抽的 RWS 编号、方向，不序列化整个引擎对象。
// shelf 是宿主提供的私有读写接口。读失败、格式未知或容量已满时拒绝覆盖。
import {s,header,foot,pretty,date,center,text,tile,go,gold,paper,dim,turn,nav} from './ui.js'
import {solarToSiZhu} from '../liuyao-core/src/calendar.ts'
import {paipan} from '../liuyao-core/src/paipan.ts'
import {paiBazi} from '../liuyao-core/src/bazi.ts'
import {meiHuaByNumbers} from '../liuyao-core/src/meihua.ts'
import {BUILTIN_SPREADS} from '../liuyao-core/src/cards/index.ts'
import {openQi,openZi} from './stars.js'

const labels=['','六爻','八字','梅花','奇门','紫微','塔罗','大六壬','小六壬']
const number=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max
function valid(r){
  if(!Array.isArray(r)||![3,4].includes(r.length))return false
  const [mode,when,v,rule]=r
  if(r.length===4&&(!rule||!['00','23'].includes(rule.late)||!number(rule.city,-1,cities.length-1)||
    !number(rule.domain,0,7)||(rule.sex!==undefined&&!['男','女'].includes(rule.sex))||
    !['manual','time','coins'].includes(rule.method)))return false
  if(!number(mode,1,8)||typeof when!=='string'||!/^\d{12}$/.test(when))return false
  if(mode===1)return typeof v==='string'&&/^[6789]{6}$/.test(v)
  if(mode===2||mode===5)return v==='男'||v==='女'
  if(mode===3)return v===null||Array.isArray(v)&&v.length===2&&v.every(n=>number(n,1,64))
  if([4,7,8].includes(mode))return v===null
  return Array.isArray(v)&&number(v[0],0,8)&&v.length===1+BUILTIN_SPREADS[v[0]].count&&
    v.slice(1).every(i=>number(Math.abs(i),1,78)&&typeof i==='number')&&
    new Set(v.slice(1).map(Math.abs)).size===v.length-1
}
function read(){
  const rows=JSON.parse(shelf())
  if(!Array.isArray(rows)||rows.length>24||!rows.every(valid))throw Error('invalid storage')
  return rows
}
function snapshot(){
  switch(s.view){
    case 'chart':return [1,s.at,s.field]
    case 'bazi':return [2,s.at,s.bazi.gender]
    case 'plum':return [3,s.at,s.plum.timeDetail?null:[+s.first,+s.field]]
    case 'da':return [7,s.at,null]
    case 'xiao':return [8,s.at,null]
    case 'qi':return [4,s.at,null]
    case 'zi':case 'yun':return [5,s.at,s.birth.gender]
    case 'tarotFace':case 'tarotSummary':{
      const t=s.table
      if(t.cards.length===t.spread.count)
        return [6,s.at,[s.choice,...t.cards.map(c=>(1+c.id)*(c.reverse?-1:1))]]
    }
  }
}
export function save(auto=false){
  const r=snapshot()
  if(r&&[1,3,4,7,8].includes(r[0]))r.push({...s.rule,method:r[0]===1?s.method:'manual'})
  if(!r||!valid(r)){s.error='完整盘面可按 S 收藏';return}
  try{
    const rows=read()
    if(rows.some(item=>JSON.stringify(item)===JSON.stringify(r))){if(!auto)s.error='本机已有此盘';return}
    if(rows.length===24){s.error='藏盘已满，请先删除一条';return}
    if(!shelf(JSON.stringify([r,...rows])))throw Error('write')
    if(auto)s.archived=true
    else s.error='已存本机   首页按 7 回看'
  }catch{s.error='无法读写藏盘，未保存'}
}
export function library(){
  go('records')
  s.mode=0
  s.index=0
  s.rows=[]
  try{s.rows=read()}catch{s.error='无法读取本机藏盘'}
}
function restore([mode,at,v,rule]){
  const d=date(at)
  solarToSiZhu(d)
  s.at=at
  s.mode=mode
  s.fromHall=false
  if([1,3,4,7,8].includes(mode)){
    freeze(at,rule||defaults())
    s.method=rule?.method||'manual'
    delete s.rule.method
  }
  if(mode===7||mode===8)ren(mode===7)
  if(mode===1){s.pan=paipan({...args(at),gender:s.rule.sex,yaoValues:[...v].map(Number)});go('chart',v)}
  if(mode===2){s.bazi=paiBazi({...d,gender:v});go('bazi')}
  if(mode===3&&!v){s.plum=timed(at);go('plum')}
  if(mode===3&&v){s.plum=meiHuaByNumbers(...v);s.first=String(v[0]);go('plum',String(v[1]))}
  if(mode===4)openQi(at)
  if(mode===5)openZi({...d,gender:v})
  if(mode===6){
    s.choice=v[0]
    s.table={spread:BUILTIN_SPREADS[v[0]],cards:v.slice(1).map(n=>({id:Math.abs(n)-1,reverse:n<0})),index:0}
    go('tarotSummary')
  }
}
export function recordsKey(k){
  if(s.view==='delete'){
    if(k==='E'||k==='B')go('records')
    if(k==='O'){
      go('records')
      try{
        if(JSON.stringify(s.rows)!==JSON.stringify(read()))throw Error('changed')
        const rows=s.rows.filter((_,i)=>i!==s.index)
        if(!shelf(JSON.stringify(rows)))throw Error('write')
        s.rows=rows;s.index=Math.max(0,Math.min(s.index,rows.length-1))
      }catch{s.error='删除失败，请重新进入藏盘'}
    }
    return
  }
  if(k==='E'){go('home');return}
  if(!s.rows.length)return
  if(nav(k))s.index=turn(s.index,k,s.rows.length)
  if(k==='B')go('delete')
  if(k==='O'){
    try{restore(s.rows[s.index])}catch{go('records');s.error='无法还原此盘'}
  }
}
export function renderRecords(){
  const rows=s.rows
  header('本机藏盘',rows.length+' / 24')
  if(s.view==='delete'){
    const [mode,at]=rows[s.index]
    center(160,49,'删除这条'+labels[mode]+'记录？',gold)
    center(160,92,pretty(at))
    return foot('OK 删除     ESC 取消')
  }
  if(!rows.length){
    center(160,57,'尚无可显示的藏盘',gold)
    center(160,98,s.manualOnly?'在完整结果按 S 收藏':'五术自动归档，其他结果按 S 收藏',dim,14)
    return foot('ESC 首页')
  }
  const start=4*Math.floor(s.index/4)
  rows.slice(start,start+4).forEach(([mode,at,v],i)=>{
    const y=30+29*i
    tile(7,y,306,26,i+start===s.index?0x413126:0x1c1e23)
    text(15,y+6,labels[mode],gold,14)
    text(58,y+6,pretty(at),paper,14)
    const extra=mode===3?(v?v.join('/'):'时间卦'):mode===6?(v.length-1)+'张':v||''
    text(227,y+6,extra,dim,14)
  })
  foot('Z/C 选择    OK 打开    退格 删除    ESC')
}
