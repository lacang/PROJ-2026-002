import {detector,lean,tray,flight} from './motion.js'
import {castCoins} from '../liuyao-core/src/input.ts'
import {s,go,tile,text,center,rect,dim,gold,paper,jade} from './ui.js'
import {sprite} from './almanac.js'
import {freeze} from './basis.js'

let coins,read,release,armed=false,last=0
function reset(){
  read=detector();armed=false;release=null;last=0
}
export function coinStart(){
  s.mode=1;s.tosses=[];s.abandon=false;s.method='coins'
  coins=tray();reset()
  go('coin')
}
// 原生宿主只在六爻页轮询，向 JS 传物理单位，返回 1 刷帧、2 投出。
globalThis.sense=(t,...data)=>{
  if(s.view!=='coin'||s.share||s.abandon||s.tosses.length>=6)return 0
  const sample=read(t,...data)
  if(!sample)return 0
  if(sample.release){release=sample.release;return 2}
  armed=sample.armed
  lean(coins,sample)
  if(t-last<31)return 0
  last=t
  coinView()
  return 1
}
const pos='初二三四五上'
const names=['老阴','少阳','少阴','老阳']
const value=v=>6+v[0]+v[1]+v[2]
function drawCoins(){
  const fixed=n=>Math.round(n*1024)
  if(typeof disc!=='function')return
  for(const p of coins)disc(Math.round(p.x),Math.round(p.y)+6,-1,Math.round(p.z),0,0,0)
  for(const p of [...coins].sort((a,b)=>a.z-b.z)){
    disc(Math.round(p.x),Math.round(p.y-p.z*.52),Math.round(29+p.z*.075),
      fixed(Math.cos(p.angle)),fixed(Math.sin(p.angle)),fixed(Math.cos(p.yaw)),fixed(Math.sin(p.yaw)))
  }
}
export function coinView(rolling=false){
  const n=s.tosses.length,latest=n?value(s.tosses[n-1]):0
  sprite(137)
  text(120,16,'乾隆通宝',gold,14)
  drawCoins()
  if(rolling||armed)center(105,118,rolling?'掷 钱 · '+pos[n]+' 爻':'收 手 落 爻',gold,14)
  else if(n){
    const result=s.tosses[n-1].map(x=>x?'背':'字').join(' ')
    text(13,117,result,dim,14)
    text(88,115,pos[n-1]+'爻  '+names[latest-6]+(latest===6||latest===9?'动':'静'),jade)
  }else center(105,118,'汉文为字  ·  满文为背',dim,14)
  for(let i=0;i<6;i++){
    const y=115-20*i,v=s.tosses[i],active=i===n
    text(214,y,pos[i],active?gold:dim,14)
    if(v){
      const a=value(v),c=a===6||a===9?gold:paper
      if(a%2)tile(235,y+4,55,7,c)
      else {tile(235,y+4,24,7,c);tile(266,y+4,24,7,c)}
      text(300,y,String(a),a===6||a===9?gold:dim,14)
    }else{
      rect(235,y+7,55,1,active?0x896e47:0x303c40)
      if(active)tile(233,y+5,5,5,gold)
    }
  }
  rect(14,141,292,1,0x2b3538)
  if(s.abandon)return center(160,149,'确定弃卦？   OK 放弃    ESC 继续',gold,14)
  const action=globalThis.imuReady?'摇动或 OK':'OK'
  if(!n&&!rolling){
    text(13,149,action+' 起爻',gold,14)
    text(129,149,'R 设置   6-9 手录   0 时间',dim,14)
  }else{
    text(13,149,rolling?'第 '+(n+1)+' 轮':n===6?'六爻已齐    OK 成卦':action+'  摇第 '+(n+1)+' 轮',gold,14)
    text(249,149,(n+(rolling?1:0))+' / 6',dim,14)
  }
}
export function coinKey(k,complete,prefs){
  const n=s.tosses.length
  if(k!=='O')reset()
  if(s.abandon){
    if(k==='O'){s.tosses=[];go('hall')}
    else if(k==='E'||k==='B')s.abandon=false
    return
  }
  if(k==='E'||k==='B'){
    if(n)s.abandon=true
    else go(s.fromHall?'hall':'home')
    return
  }
  if(!n){
    if(k==='R')return prefs()
    if(k==='0')return complete(null,'time')
    if(/^[6-9]$/.test(k)){freeze();s.method='manual';go('entry',k);return}
    if(k==='1'){freeze();s.method='manual';go('entry');return}
  }
  if(k!=='O')return
  if(n===6)return complete(castCoins(s.tosses).yaoValues,'coins')
  if(!n)freeze()
  const v=new Uint32Array(1)
  crypto.getRandomValues(v)
  const roll=flight(coins,v[0],release||{power:.85,twist:.4,lateral:null},impact=>{
    if(typeof tossFrame==='function'){
      coinView(true)
      tossFrame(impact)
    }
  })
  s.tosses.push(roll)
  reset()
}
