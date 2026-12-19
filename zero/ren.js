// 计算和断语来自同仓两个六壬视图。手持端只负责空间布局和分页。
import {qiKe,daLiuRenCopyText,JIANG_MEAN,SS_MEAN} from './build/daliuren.js'
import {xiaoLiuRenPan,xiaoLiuRenCopyText,GONG} from './build/xiaoliuren.js'
import {wall,geo} from './basis.js'
import {Z} from './almanac.js'
import {s,go,text,tile,foot,center,header,turn,nav,gold,ink,dim,paper,rose,panel,jade,blue} from './ui.js'

export function ren(big){
  const d=wall(s.at)
  s.mode=big?7:8
  s.ren=big?qiKe(d,geo()):xiaoLiuRenPan(d,geo())
  s.renText=(big?daLiuRenCopyText:xiaoLiuRenCopyText)(d,s.ren).split('\n').filter(Boolean)
  s.focus=big?s.ren.t:s.ren.res.c
  go(big?'da':'xiao')
}
export function renKey(k){
  if(k==='E'||k==='B'){if(s.page)s.page=0;else go('hall')}
  if(nav(k)||k==='O')s.page=turn(s.page,k,3)
  if(/^[1-6]$/.test(k)&&s.view==='xiao'){s.focus=Number(k)-1;s.page=2}
  if(k==='0'&&s.view==='da')s.page=2
}
const grid=[14,13,12,8,4,0,1,2,3,7,11,15]
function big(r){
  header('大六壬 · '+r.ti+'课','月将'+Z[r.yj]+'加'+Z[r.t]+'  '+r.sz.dayGanZhi+'日')
  if(!s.page){
    grid.forEach((idx,i)=>{
      const x=6+77*(idx%4),y=29+29*Math.floor(idx/4)
      const top=r.tian[i],on=r.chuan.some(c=>c.z===top)
      tile(x,y,74,27,on?0x392921:panel)
      text(x+4,y+6,Z[i],dim,14)
      text(x+21,y+5,Z[top],r.xun.kong.includes(top)?rose:on?gold:paper)
      text(x+42,y+6,r.jiang[i],on?gold:jade,14)
    })
    center(160,64,'地 · 天 · 将',gold,14)
    center(160,88,r.isDay?'昼占':'夜占',paper)
  }else if(s.page===1){
    r.ke4.forEach((k,i)=>{
      const x=274-76*i
      tile(x-36,29,72,110,r.faKe===i?0x392921:panel)
      center(x,33,k.label,r.faKe===i?gold:dim,14)
      center(x,52,Z[k.up],gold,23)
      center(x,78,i?Z[k.down]:r.gan,paper,23)
      center(x,112,k.rel,jade,14)
    })
  }else{
    r.chuan.forEach((c,i)=>{
      const x=57+103*i
      tile(x-49,30,97,111,panel)
      center(x,34,c.pos+' '+c.phase,jade,14)
      center(x,55,(c.dun||'')+Z[c.z],gold,23)
      center(x,83,c.qin+' '+c.jiang,paper,14)
      center(x,105,'临'+Z[c.gong]+(c.kong?' · 空':''),c.kong?rose:dim,14)
      center(x,123,c.ss.slice(0,2).join(' '),gold,14)
    })
  }
  foot('Z/C '+['四课','三传','天地盘'][s.page]+'   R 详解   Q 扫码   S 存')
}
function small(r){
  const {a,b,c}=r.res,g=GONG[c]
  header('小六壬 · 掐指课',r.month+'月 '+r.day+'日 '+Z[r.hIdx]+'时')
  if(!s.page){
    ;[a,b,c].forEach((k,i)=>{
      const x=57+103*i,h=GONG[k]
      tile(x-49,30,97,84,i===2?0x392921:panel)
      center(x,35,['月起','日承','时落'][i],dim,14)
      center(x,55,h.name,i===2?gold:paper,23)
      center(x,86,h.shen+' · '+h.wuxing,jade,14)
    })
    center(160,122,g.luck+'   '+g.jue+'   '+g.fang,gold)
  }else if(s.page===1){
    GONG.forEach((h,i)=>{
      const idx=[3,0,1,2,5,4][i],x=57+103*(idx%3),y=30+57*Math.floor(idx/3)
      tile(x-49,y,97,52,i===c?gold:panel)
      center(x,y+6,(i+1)+' '+h.name,i===c?ink:paper)
      const steps=[a,b,c].map((v,j)=>v===i?'月日时'[j]:'').join(' ')
      center(x,y+29,steps.trim()||h.luck,i===c?ink:jade,14)
    })
  }else{
    const h=GONG[s.focus]
    center(160,33,(s.focus+1)+' '+h.name+'  '+h.wuxing+' · '+h.shen+'  '+h.luck,gold)
    center(160,62,h.jue,paper,23)
    center(160,96,h.fang+' · '+h.se+'   占数 '+h.shu,jade,14)
    center(160,120,'本课落 '+g.name+'    1-6 查看各宫',dim,14)
  }
  foot('Z/C 六宫    R 详解   Q 扫码   S 存')
}
export function renView(){s.view==='da'?big(s.ren):small(s.ren)}
export function renBook(){
  const r=s.ren
  const parts=[['起课',...s.renText.slice(0,5)],['课断',...s.renText.slice(5)]]
  if(s.view==='da'){
    parts.push(['天地盘',r.yjNote||'太阳黄经 '+r.sunLon.toFixed(4)+'°',r.note,
      ...r.tian.map((z,i)=>'地'+Z[i]+' 天'+Z[z]+' '+r.jiang[i]+' '+(r.dunGan(z)||'空')+Z[z]+' '+r.liuqin(z)),
      '贵人临'+Z[r.grPos]+(r.fwd?' 顺布':' 逆布')],['天将',...Object.entries(JIANG_MEAN).map(([k,v])=>k+' · '+v)],
      ['神煞',...Object.entries(SS_MEAN).map(([k,v])=>k+' · '+v)])
  }else{
    parts.push(...GONG.map(g=>[g.name,g.shen+' '+g.wuxing+' '+g.luck+' '+g.fang+' '+g.se,'占数 '+g.shu,g.jue,g.song,g.duan,'宜 '+g.yi,'忌 '+g.ji]))
  }
  return parts
}
