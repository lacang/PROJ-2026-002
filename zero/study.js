// 将网页判读层的原始结论、事实与经典出处分章节送入 320×170 阅读器。
import {getGuaAnnotation} from '../liuyao-core/src/annotations/index.ts'
import {analyzeNajia} from '../liuyao-core/src/najiaAnalysis.ts'
import {judgeNajia} from './build/najia.js'
import {judgeMeiHua,judgeQiMen} from '../app/js/verdicts.js'
import {mhRelation,mhGuaQi,MH_REL_QUOTE,MH_REL_SOURCE,MH_GUAQI_SOURCE,qmFuFan,qmFind,QM_YONGSHEN,QM_GEJU_QUOTES,QM_FUFAN_SOURCE} from '../app/js/reading.js?v=136'
import {s,lines,center,text,tile,rect,turn,nav,gold,jade,paper,rose,dim,header,foot} from './ui.js'
import {topics,fit} from './almanac.js'
import {renBook} from './ren.js'
import {basisText,wall} from './basis.js'

function classic(g,moves=[]){
  const a=getGuaAnnotation(g.name)
  if(!a)return [g.name,'暂无原文']
  const show=v=>[v.position+' · '+v.text,v.xiaoxiang&&'小象 '+v.xiaoxiang]
  return [g.name,'《周易》第'+a.index+'卦 · '+a.name,'卦辞 '+a.judgment,'大象 '+a.daxiang,
    ...moves.flatMap(i=>['第'+i+'爻动',...show(a.lines[i-1])]),'彖传 '+a.tuan,
    ...a.lines.flatMap(show),a.yong?.text,a.wenyan]
}
function verdict(v){
  return [['古法直断',v.domainName,v.headline,v.takeaway,v.timing],
    ['依据',...v.signals.flatMap(x=>[(x.w>0?'顺 · ':x.w<0?'慎 · ':'参 · ')+x.text,x.src,
      ...(x.rule&&!x.ruleRepeat?[x.rule.gu,x.rule.hua]:[])]),...(v.quotes||[]).flatMap(x=>[x.t,x.s])]]
}
function yaoBook(){
  const p=s.pan,d=topics[s.rule.domain]
  const a=analyzeNajia(p,{monthZhi:p.siZhu.monthGanZhi[1],dayZhi:p.siZhu.dayGanZhi[1],sex:s.rule.sex})
  const rel=a.lines.flatMap(l=>[
    '初二三四五上'[l.pos-1]+'爻 '+l.liuShen+' '+l.liuQin+' '+l.naJia+' '+l.state.lingTai,
    [l.state.monthRole,l.state.riRole,...l.state.tags].join(' · ')])
  const use=['取用 · '+d.name,d.hint,...d.yongShen.map(v=>v.yao+' · '+v.forWhom),...d.focus,...d.classics.flatMap(x=>[x.text,x.source])]
  const judges=d.id==='love'&&!s.rule.sex?
    ['男','女'].flatMap(g=>verdict(judgeNajia({...p,gender:g},d.id)).map(([t,...v])=>[g+'占 · '+t,...v])):
    verdict(judgeNajia(p,d.id))
  return [...judges,['纳甲旺衰',...rel,...Object.values(a.byLiuQin).flat().filter(x=>x.hidden).map(x=>'伏神 '+x.liuQin+' '+x.naJia+' 伏于第'+x.pos+'爻 '+(x.feiFuRelation||''))],use,
    classic(p.benGua,a.dong.map(x=>x.pos)),...(p.bianGua?[classic(p.bianGua)]:[])]
}
function plumBook(){
  const m=s.plum,t=m.timeDetail
  const relation=mhRelation(m.ti.wuXing,m.yong.wuXing)
  const at=wall(s.at)
  return [...verdict(judgeMeiHua(m)),['体用卦气',relation.text,MH_REL_QUOTE[relation.key],MH_REL_SOURCE,
    ...[m.benGua,m.huGua,m.bianGua].flatMap(g=>[g.name,...[g.upper,g.lower].map(h=>{
      const state=mhGuaQi(h.wuXing,at)
      return h.gua+h.wuXing+' '+state.season+' '+state.state+' · '+mhRelation(m.ti.wuXing,h.wuXing).text
    })]),'旺衰依公历月近似',MH_GUAQI_SOURCE],
    ['起卦法',t?'年支数 '+t.yearBranchOrder+' 农历 '+t.lunarMonth+'月 '+t.lunarDay+'日 时支数 '+t.hourBranchOrder:'报数 '+s.first+' / '+s.field,
      t?'年月日之和取上卦，再加时支取下卦与动爻。':'两数各取上、下卦，和取动爻。',
      '除八取卦，除六取动爻，余零按满数。','二三四爻为下互，三四五爻为上互。','动爻所在为用，静卦为体。','《梅花易数》'],
    classic(m.benGua,[m.movingPosition]),classic(m.huGua),classic(m.bianGua)]
}
function qiBook(){
  const q=s.q,f=qmFuFan(q)
  const by=Object.fromEntries(q.palaces.map(p=>[p.palaceNumber,p]))
  return [...verdict(judgeQiMen(q)),['伏吟反吟',...[['伏吟',f.fuyin],['反吟',f.fanyin]].flatMap(([k,v])=>[k,...['stars','doors'].map((t,i)=>
    (i?'门 ':'星 ')+(v[t].map(x=>x.name+'落'+x.palace).join('、')||'无'))]),QM_FUFAN_SOURCE],
    ...QM_YONGSHEN.map(item=>[item.name,...item.items.flatMap(v=>[v.what+' · '+(qmFind(q,by,v).join('、')||'未见')+'宫',v.note])]),
    ['奇门歌诀',QM_FUFAN_SOURCE,...QM_GEJU_QUOTES.flatMap(x=>[x.names,x.text])]]
}
export const studied=()=>['chart','plum','qi','xiao','da'].includes(s.view)
export function chapters(){
  const all=s.view==='chart'?yaoBook():s.view==='qi'?qiBook():s.view==='plum'?plumBook():renBook()
  return [...all,['时间口径',...basisText()]].map(part=>part.filter(Boolean).map(t=>String(t).replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim()))
}
export function openStudy(){
  const sections=chapters().map(([title,...rows])=>({title,rows:rows.flatMap((row,i)=>lines(row,290).map(line=>[line,i]))}))
  s.study={sections,index:0,page:0}
}
export function studyKey(k){
  const b=s.study
  if(k==='0'){b.menu=b.menu==null?b.index:null;return}
  if(b.menu!=null){
    if(k==='E'||k==='B'){b.menu=null;return}
    if(nav(k))b.menu=turn(b.menu,k,b.sections.length)
    if(k==='O'){b.index=b.menu;b.menu=null;b.page=0}
    return
  }
  if(k==='E'||k==='B'){s.study=null;return}
  const n=Math.ceil(b.sections[b.index].rows.length/6)
  if(nav(k))b.page=turn(b.page,k,n)
  if(k==='O'||k==='R'||/^[1-9]$/.test(k)){
    b.index=k==='O'||k==='R'?turn(b.index,k==='O'?'C':'Z',b.sections.length):Math.min(b.sections.length-1,Number(k)-1)
    b.page=0
  }
}
export function study(){
  const {sections,index,page,menu}=s.study
  if(menu!=null){
    header('详解目录',(menu+1)+' / '+sections.length)
    const start=Math.floor(menu/5)*5
    sections.slice(start,start+5).forEach(({title,rows},j)=>{
      const y=29+23*j
      if(start+j===menu)tile(8,y,304,22,0x98402c)
      text(17,y+4,String(start+j+1),gold,14)
      text(46,y+4,fit(title,195),paper,14)
      text(259,y+4,Math.ceil(rows.length/6)+' 页',jade,14)
    })
    return foot('Z/C 选择   OK 阅读   ESC 返回')
  }
  const {title,rows}=sections[index],n=Math.ceil(rows.length/6)
  header(fit(title,175,17),(index+1)+'/'+sections.length+'  ·  '+(page+1)+'/'+n+' 页')
  rows.slice(page*6,page*6+6).forEach(([v,i],j)=>{
    const y=30+j*19
    text(12,y,v,!i?gold:i%2?paper:jade,14)
  })
  rect(309,31,2,108,0x33444a)
  rect(309,31+Math.floor(page*108/n),2,Math.max(1,Math.floor(108/n)),gold)
  foot('Z/C 翻页   R/OK 换章   0 目录   Q 码')
}
