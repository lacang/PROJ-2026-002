// 天时屏。时钟始终走实时北京时间，排盘的手动时刻只在问事入口显示。
import {s,stamp,pretty,date,center,tile,text,rect,foot,header,turn,nav,go,width,gold,dim,paper,rose,jade,ink,panel,blue} from './ui.js'
import {sky,timed,args,ruleText,cities} from './basis.js'
import {Solar} from '../liuyao-core/node_modules/lunar-javascript/lunar.js'
import {resolvePaipanTime} from './basis.js'
import {meridianFromClock} from '../liuyao-core/src/meridian.ts'
import {listReadingDomains} from '../liuyao-core/src/annotations/reading.ts'
import {mhRelation} from '../app/js/reading.js?v=136'

export const Z='子丑寅卯辰巳午未申酉戌亥'
export const topics=listReadingDomains()
export const sprite=(id,x=0,y=0,w=320,h=170)=>paint(x,y,-1-id,w,h)
export const fit=(v,max=288,n=14)=>width(v,n)<=max?v:[...v].slice(0,Math.floor(max/n)-1).join('')+'…'
const pad=v=>('0'+v).slice(-2)
const seq='初二三四五上'
export function diagram(m,x,y,w=40,dy=8){
  for(let i=0;i<6;i++){
    const v=+m[i],cy=y+(5-i)*dy,c=v===9||v===6?rose:paper
    if(v%2)tile(x,cy,w,4,c)
    else {tile(x,cy,w/2-2,4,c);tile(x+w/2+2,cy,w/2-2,4,c)}
    if(c===rose)tile(x+w+4,cy,4,4,c)
  }
}
let cache
export function almanac(){
  const id=[s.live,s.pref.city,s.pref.late].join()
  // 真太阳时的整分可能落在北京时间一分钟的中间。跨分、交节或系统校时立即重算。
  const second=Math.floor(s.tick/1000)%60
  if(id!==cache?.id||second<cache.second||second-cache.second+cache.localSecond>=60||s.tick>=cache.term){
    const ts=resolvePaipanTime({...args(s.live,s.pref),second})
    const c=ts.usedTrueSolar?ts.trueSolar:ts.standard||ts.clock
    const cal={...ts.pillarCalendar}
    const bj=date(s.live)
    const next=Solar.fromYmdHms(bj.year,bj.month,bj.day,bj.hour,bj.minute,second).getLunar().getNextJieQi().getSolar()
    const term=Date.UTC(next.getYear(),next.getMonth()-1,next.getDay(),next.getHour()-8,next.getMinute(),next.getSecond())
    const flow=meridianFromClock(c.hour,c.minute)
    const m=timed(s.live,s.pref,second)
    const stars=sky(new Date(Math.floor(s.tick/60000)*60000))
    const pillars=[ts.yearGanZhi,ts.monthGanZhi,ts.dayGanZhi,ts.timeGanZhi].map((v,i)=>v+'年月日时'[i])
    const c0=ts.civil
    const lunar=Solar.fromYmd(c0.year,c0.month,c0.day).next(ts.dayAdvanced?1:0).getLunar()
    cal.nongli=lunar.getYearInGanZhi()+'年'+lunar.getMonthInChinese()+'月'+lunar.getDayInChinese()
    const detail={
      week:'周'+'日一二三四五六'[new Date(s.tick+28800000).getUTCDay()],
      luck:ts.dayGanZhi+'日   '+lunar.getDayNaYin()+'   '+lunar.getDayTianShen()+' '+lunar.getDayTianShenType()+'   建除·'+cal.jianchu,
      stars:lunar.getGong()+'方'+lunar.getShou()+'  '+lunar.getXiu()+'宿   冲'+lunar.getDayChongDesc()+'  煞'+lunar.getDaySha(),
      yi:lunar.getDayYi(),ji:lunar.getDayJi()
    }
    cache={id,ts,cal,flow,m,stars,pillars,detail,second,localSecond:c.second||0,term}
  }
  cache.flowSecond=cache.localSecond+second-cache.second
  return cache
}
export function nowText(){
  const {cal,flow:f,m,stars:t,pillars,detail:h}=almanac()
  return ['钦天监 · 天时',pretty(s.live)+' 北京时间',ruleText(s.pref),pillars.join(' '),cal.nongli+' 建除·'+cal.jianchu,
    cal.prevJieqi+' · '+cal.nextJieqiDate+' '+cal.nextJieqi,
    h.luck,h.stars,'宜 '+h.yi.join('、'),'忌 '+h.ji.join('、'),
    '天时卦 '+m.benGua.name+' 之 '+m.bianGua.name+' 第'+m.movingPosition+'爻动',
    f.zhi+'时 '+f.meridian+' 表里 '+f.paired,t.phase+' '+t.percent+'%',
    ...t.bodies.map(b=>b.name+' '+b.signName+' '+b.lon.toFixed(2)+'°'+(b.retrograde?' 逆行':''))]
}
const phaseIndex=t=>Math.round(t.angle/360*32)%32
export function timeMark(x,y,time){
  for(const k of time){
    if(k===':'){tile(x+4,y+14,5,5,paper);tile(x+4,y+29,5,5,paper);x+=13}
    else{sprite(95+Number(k),x,y,31,46);x+=30}
  }
}
export function overlay(light,watch=false){
  if(light<0||s.menu){
    rect(0,145,320,25,0x15171b)
    center(160,151,light===-2?'低电量 · 暂停常亮':light===-1?'背光不可用':
      watch?'Z/C 换屏    M 隐藏    ESC 返回':'OK 一事一占   Z/C 换屏   9 工具   M 隐藏',light<0?rose:paper,14)
  }
}
export function dashboard(){
  const light=typeof device==='function'?device('watch',''):0
  const {cal,flow:f,m,stars:t,pillars,detail:h,flowSecond}=almanac()
  const [day,time]=pretty(s.live).split('  '),sec=Math.floor(s.tick/1000)%60
  const remain=f.minutesToNext*60-flowSecond
  const countdown=Math.floor(remain/60)+':'+pad(remain%60)
  const clock=time+':'+pad(sec)
  const phase=t.phase+' '+t.percent+'%'
  const shortLunar=cal.nongli.split('年').pop()
  const q=s.page,back=t.bodies.slice(2,10).filter(b=>b.retrograde).map(b=>b.name.replace(/星$/,''))
  const range=r=>pad((r.zhiIndex*2+23)%24)+'–'+pad(r.zhiIndex*2+1)
  const top=(label)=>{
    text(12,7,label,gold,q===0||width(label,17)>214?14:17)
    text(236,6,clock,paper)
  }
  if(q===0){
    sprite(92)
    top(pillars.join('  '))
    text(12,27,day.slice(5)+'  '+h.week+'   '+shortLunar,dim,14)
    text(198,27,'建除·'+cal.jianchu+'   '+cal.prevJieqi,dim,14)
    diagram(m.yaoValues,20,52,38,7)
    text(74,52,m.benGua.name,paper,17)
    text(146,52,'之',rose,17)
    text(170,52,m.bianGua.name,gold,17)
    text(250,53,seq[m.movingPosition-1]+'爻动',rose,14)
    text(74,76,m.benGua.upper.gua+'上'+m.benGua.lower.gua+'下',dim,14)
    text(154,76,'距'+f.nextZhi+'时换卦  '+countdown,dim,14)
    text(12,104,f.zhi+'时  '+f.meridian,jade,14)
    text(162,104,'表里  '+f.paired,dim,14)
    rect(11,125,298,1,0x292d36)
    sprite(138+phaseIndex(t),10,128,38,38)
    text(56,130,phase,paper,14)
    text(157,130,'日 '+t.bodies[0].signName+'   月 '+t.sign,paper,14)
    const retro=back.join(back.length>5?' ':' · ')||'无'
    text(56,149,'逆行  '+retro,back.length?gold:dim,14)
    if(s.fixed){
      rect(54,147,264,21,ink)
      text(56,149,'设时 '+pretty(s.fixed)+'  R 现在',rose,14)
    }
  }else if(q===1){
    sprite(171)
    top('子午流注  '+f.zhi+'时  '+range(f))
    text(12,35,f.meridian,paper,23)
    text(181,40,f.organ+'   属'+f.wuXing,jade,14)
    rect(22,75,275,2,0x31373b)
    if(f.zhiIndex)rect(22,75,f.zhiIndex*25,2,gold)
    for(let i=0;i<12;i++){
      const x=22+25*i,on=f.zhiIndex===i
      if(on){tile(x-9,67,18,18,0x5b4834);tile(x-5,71,10,10,gold)}
      else tile(x-3,73,6,6,i<f.zhiIndex?gold:0x555a61)
      center(x,89,Z[i],on?gold:dim,14)
    }
    const next=meridianFromClock((2*f.zhiIndex+1)%24,0)
    text(12,116,'表里   '+f.paired,dim,14)
    text(175,116,'距换经  '+countdown,gold,14)
    text(12,140,'下辰   '+next.meridian,paper,14)
    text(175,140,next.zhi+'时  '+range(next)+' 点',jade,14)
  }else if(q===2){
    sprite(93)
    top('日月星辰   '+day)
    sprite(105+phaseIndex(t),10,29,56,56)
    text(78,34,phase,paper)
    text(78,60,'日月角 '+Math.round(t.angle)+'°',dim,14)
    text(198,34,'太阳   '+t.bodies[0].signName,gold,14)
    text(198,58,'月亮   '+t.sign,jade,14)
    rect(12,89,296,1,0x323743)
    t.bodies.slice(2,10).forEach((b,i)=>{
      const x=13+77*(i%4),y=95+35*Math.floor(i/4)
      text(x,y,b.name+(b.retrograde?' 逆':''),b.retrograde?rose:dim,14)
      text(x,y+16,b.signName+' '+Math.floor(b.lon%30)+'°',paper,14)
    })
  }else if(q===3){
    sprite(172)
    top(cal.nongli+'  '+h.week)
    text(12,34,cal.prevJieqi,gold,23)
    text(80,39,cal.daysToNextJieqi+' 天后',dim,14)
    text(153,39,cal.nextJieqiDate,dim,14)
    text(257,34,cal.nextJieqi,paper,23)
    text(12,66,h.luck,gold,14)
    text(12,87,h.stars,dim,14)
    const brief=items=>{
      let str=''
      for(const item of items){
        if(width(str+item,14)>249)return str+'…'
        str+=item+'  '
      }
      return str
    }
    ;[h.yi,h.ji].forEach((v,i)=>{
      const y=106+i*22
      tile(11,y,24,20,i?0x482a23:0x18342e)
      text(16,y+3,i?'忌':'宜',i?rose:jade,14)
      text(45,y+3,brief(v),paper,14)
    })
    text(13,152,ruleText(s.pref),dim,14)
  }else{
    const d=m.timeDetail
    top('天时卦   '+f.zhi+'时  '+seq[m.movingPosition-1]+'爻动')
    plumCards(m)
    center(160,150,'年 '+d.yearBranchOrder+'  月 '+d.lunarMonth+'  日 '+d.lunarDay+'  时 '+d.hourBranchOrder+'    换卦 '+countdown,dim,14)
  }
  overlay(light)
}
export function plumCards(m,offset=0){
  const base=m.yaoValues.map(v=>v%2?7:8)
  const bars=[m.yaoValues,[...base.slice(1,4),...base.slice(2,5)],base.map((v,i)=>i+1===m.movingPosition?15-v:v)]
  ;[m.benGua,m.huGua,m.bianGua].forEach((g,i)=>{
    const x=57+103*i
    if(i)rect(x-52,34+offset,1,78,0x303136)
    center(x,32+offset,['本','互','变'][i]+'  '+g.name,i===0?gold:paper,14)
    diagram(bars[i],x-23,54+offset,46,7)
    center(x,101+offset,g.upper.gua+g.upper.wuXing+' / '+g.lower.gua+g.lower.wuXing,dim,14)
  })
  center(160,126+offset,'体 '+m.ti.gua+m.ti.wuXing+'    用 '+m.yong.gua+m.yong.wuXing+'    '+mhRelation(m.ti.wuXing,m.yong.wuXing).text.split('（')[0],jade,14)
}
export const arts=['六爻','梅花易数','奇门遁甲','大六壬','小六壬']
export function hall(){
  sprite(94)
  text(15,5,'一 事 一 占',gold)
  const i=s.page
  arts.forEach((a,n)=>{
    const y=28+n*23,on=n===i
    if(on)tile(8,y,142,22,0x472720)
    text(17,y+4,'0'+(n+1),on?rose:dim,14)
    text(41,y+2,a,paper)
    if(on)tile(132,y+8,6,6,rose)
  })
  center(238,133,['自下成卦','体用互变','时家转盘','四课三传','月日时诀'][i],gold,14)
  foot('Z/C 选择    OK 进入    0 设时    9 口径')
}
export function ritual(){
  const p=s.pref
  if(s.view==='prefs'){
    header('问事设置',p.city<0?'仅本次运行':cities[p.city][3]+' · '+cities[p.city][0])
    ;['1  晚子换日     '+(p.late==='23'?'23 点':'0 点'),'2  真太阳时     '+(p.city<0?'关闭':cities[p.city][0]),'3  问事取用     '+topics[p.domain].name.split(' · ')[0],
      '4  占毕归档     '+(s.manualOnly?'手动按 S':'自动存本机'),'5  占者性别     '+(p.sex||'未设')].forEach((v,i)=>{
      if(i%2===0)tile(9,29+i*23,302,22)
      text(18,32+i*23,v,i===1?jade:paper,14)
    })
    foot('Z/C 换城市   6/7 换省   ESC 返回')
  }else{
    header(arts[s.art]+' · 起课',pretty(s.now))
    center(160,39,ruleText(p),gold)
    center(160,71,s.art===1?'时起一卦，亦可报数':['','','转盘拆补 · 中五寄坤','月将加时 · 九宗门','掐指起课 · 月日时'][s.art],paper)
    rect(48,101,224,1,0x304344)
    center(160,112,s.art===1?'OK 时间起卦   1 报数':'OK   '+(s.art===2?'排局':'起课'),gold)
    foot('0 设时    R 现在    9 口径    ESC')
  }
}
