// 零端源码经与发布相同的 webcore / esbuild 适配后，与 app/vendor 中独立发布的 v136 逐字段比较。
// 另从数字、阴阳序列和干支索引检查显示结果，避免只比较两个实现的同一错误。
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {buildSync} from '../liuyao-core/node_modules/esbuild/lib/main.js'
import * as web from '../app/vendor/liuyao-core.js'
import {CITIES} from '../app/js/citydata.js'
import {Solar} from '../liuyao-core/node_modules/lunar-javascript/index.js'
const {outputFiles:[out]}=buildSync({stdin:{resolveDir:process.cwd(),contents:`
  export {s,stamp} from './ui.js'
  export {sky,timed,geo,wall} from './basis.js'
  export {almanac} from './almanac.js'
  export {qiKe} from './build/daliuren.js'
  export {xiaoLiuRenPan} from './build/xiaoliuren.js'
  export {paiQiMen} from '../liuyao-core/src/qimen.ts'
  export {paipan} from '../liuyao-core/src/paipan.ts'
  export {castCoins} from '../liuyao-core/src/input.ts'
  export {meiHuaByNumbers} from '../liuyao-core/src/meihua.ts'
`},write:false,bundle:true,platform:'neutral',mainFields:['module','main'],format:'cjs'})
const mod={exports:{}}
Function('module',out.text)(mod)
const zero=mod.exports
function original(name,fn){
  const src=readFileSync('../app/js/'+name+'view.js','utf8').split('function __render')[0]
    .replace(/^import .*$/gm,'').replace(/^export /gm,'')
  return Function('resolvePaipanTime','shouyeTianxiang','cfg','BIRTH','panTimeArgs','T',src+'\nreturn '+fn)(
    web.resolvePaipanTime,d=>web.shouyeTianxiang(d,1),{},null,
    (d,g)=>({...g,year:d.getFullYear(),month:d.getMonth()+1,day:d.getDate(),hour:d.getHours(),minute:d.getMinutes()}),x=>x)
}
const webDa=original('daliuren','qiKe'),webXiao=original('xiaoliuren','xiaoLiuRenPan')
const same=(a,b,keys)=>keys.forEach(k=>assert.deepEqual(a[k],b[k],k))
const dates=['2024-02-29T00:00','2025-07-30T09:00','2026-02-03T23:59','2026-02-04T04:01','2026-02-04T04:03',
  '2026-03-20T22:45','2026-04-05T01:02','2026-06-21T16:24','2026-09-23T08:00','2026-10-26T16:00',
  '2026-10-26T22:59','2026-10-26T23:00','2026-12-31T23:59','2027-01-01T00:00']
let n=0
for(const d of dates){
  const ms=Date.parse(d+'+08:00'),at=zero.stamp(ms)
  const stars=zero.sky(new Date(ms)),ref=web.shouyeTianxiang(new Date(ms),1)
  assert.equal(stars.phase,ref.moon.phaseName)
  assert.equal(stars.percent,Math.round(ref.moon.illumination*100))
  assert.equal(stars.sign,ref.moon.signName)
  assert(Math.abs(stars.angle-ref.moon.angle)<1e-6,d+' angle')
  assert.equal(stars.bodies.length,ref.bodies.length)
  stars.bodies.forEach((b,i)=>same(b,ref.bodies[i],['id','signName','lon','retrograde']))
  for(const [city,late] of [['','23'],['','00'],['上海','23'],['乌鲁木齐','00']]){
    const i=CITIES.findIndex(c=>c.n===city)
    if(city)assert(i>=0)
    const g={city:city||'北京',lateZiMode:late,trueSolarTime:!!city,...(city?{lat:CITIES[i].lat,lonEast:CITIES[i].lon}:{})}
    const date=zero.wall(at)
    const input={...g,year:+d.slice(0,4),month:+d.slice(5,7),day:+d.slice(8,10),hour:+d.slice(11,13),minute:+d.slice(14)}
    const raw=web.resolvePaipanTime(input)
    const exact=web.solarToSiZhu(raw.civil,{applyChinaDst:false,jieqiBasis:web.civilForPaipan(input).switchCivil})
    const ts={...raw,yearGanZhi:exact.yearGanZhi,monthGanZhi:exact.monthGanZhi}
    Object.assign(zero.s,{live:at,tick:ms,pref:{city:i,late}})
    const a=zero.almanac()
    same(a.ts,ts,['yearGanZhi','monthGanZhi','dayGanZhi','timeGanZhi','civil','trueSolar','utcMs'])
    assert.equal(a.flow.zhi,ts.timeGanZhi[1])
    const boundary=web.getDayCalendar(web.civilForPaipan(input).switchCivil)
    same(a.cal,boundary,['prevJieqi','nextJieqi','nextJieqiDate','daysToNextJieqi'])
    const c=ts.civil,l=Solar.fromYmd(c.year,c.month,c.day).next(ts.dayAdvanced?1:0).getLunar()
    assert.equal(l.getDayInGanZhi(),ts.dayGanZhi)
    assert.equal(a.cal.nongli,l.getYearInGanZhi()+'年'+l.getMonthInChinese()+'月'+l.getDayInChinese())
    assert.equal(l.getZhiXing(),a.cal.jianchu)
    const m=web.meiHuaByTime(date,{...g,alreadyApparent:!city})
    same(a.m,m,['benGua','huGua','bianGua','ti','yong','yaoValues','movingPosition'])
    const sum='子丑寅卯辰巳午未申酉戌亥'.indexOf(ts.yearGanZhi[1])+1+Math.abs(l.getMonth())+l.getDay()
    const all=sum+ts.timeZhiIndex+1
    assert.deepEqual([m.benGua.upper.number,m.benGua.lower.number,m.movingPosition],[sum%8||8,all%8||8,all%6||6])
    const qi=zero.paiQiMen(input)
    same(qi,web.paiQiMen(input),['siZhu','jieQi','ju','dun','yuan','zhiFu','zhiShi','palaces','timeKongWang'])
    assert.deepEqual(Object.values(qi.siZhu),[ts.yearGanZhi,ts.monthGanZhi,ts.dayGanZhi,ts.timeGanZhi])
    const pan={...input,yaoValues:[6,7,8,9,6,7]}
    same(zero.paipan(pan),web.paipan(pan),['siZhu','xunKong','yaoList','bianYaoList','benGua','bianGua'])
    const da=zero.qiKe(date,g),x=zero.xiaoLiuRenPan(date,g)
    same(da,webDa(date,g),['ti','tian','ke4','chuan','yj','jiang','xun'])
    assert.equal(da.yjNote,'')
    assert.equal(da.tian[ts.timeZhiIndex],da.yj)
    assert.equal(new Set(da.tian).size,12)
    same(x,webXiao(date,g),['month','day','hIdx','res'])
    for(const r of [da,x])assert.deepEqual(Object.values(r.sz),Object.values(qi.siZhu))
    const start=(Math.abs(l.getMonth())-1)%6,mid=(start+l.getDay()-1)%6
    assert.deepEqual(x.res,{a:start,b:mid,c:(mid+ts.timeZhiIndex)%6})
    if(d==='2026-10-26T16:00'&&!city&&late==='23')console.log('SAMPLE',a.pillars,a.cal.nongli,a.cal.jianchu,m.benGua.name,m.bianGua.name,m.movingPosition,qi.dun,qi.ju,da.ti,x.res,stars.phase,stars.percent)
    n++
  }
}
// 交节精确到秒，测试就在 2026 年立春正前一秒和正后一秒。
const spring=Solar.fromYmd(2026,2,3).getLunar().getNextJieQi().getSolar()
const boundary=Date.UTC(2026,1,4,spring.getHour()-8,spring.getMinute(),spring.getSecond())
for(const delta of [-1,0,1]){
  const ms=boundary+1000*delta
  Object.assign(zero.s,{tick:ms,live:zero.stamp(ms),pref:{city:2,late:'23'}})
  const a=zero.almanac()
  assert.equal(a.ts.yearGanZhi,delta<0?'乙巳':'丙午')
  assert.equal(a.m.timeDetail.yearBranchOrder,delta<0?6:7)
}
for(let second=0;second<60;second++){
  const ms=Date.parse('2026-10-26T16:45:00+08:00')+second*1000
  Object.assign(zero.s,{tick:ms,live:zero.stamp(ms),pref:{city:2,late:'23'}})
  const expected=web.resolvePaipanTime({...zero.geo(zero.s.pref),year:2026,month:10,day:26,hour:16,minute:45,second})
  const a=zero.almanac()
  assert.equal(a.flowSecond,expected.trueSolar.second)
  assert.equal(a.flow.zhi,expected.timeZhi)
}
console.log('PASS',dates.length,'天象时刻',n,'组四柱、流注、梅花、奇门、六爻、大小六壬')
const lines=['','111','110','101','100','011','010','001','000']
const bits=g=>lines[g.lower.number]+lines[g.upper.number]
for(let a=1;a<=64;a++)for(let b=1;b<=64;b++){
  const p=zero.meiHuaByNumbers(a,b),v=bits(p.benGua)
  assert.equal(p.movingPosition,(a+b)%6||6)
  assert.equal(bits(p.huGua),v.slice(1,4)+v.slice(2,5))
  assert.equal(bits(p.bianGua),[...v].map((x,i)=>i===p.movingPosition-1?1-Number(x):x).join(''))
}
const tri=Array.from({length:8},(_,v)=>[v&1,(v>>1)&1,(v>>2)&1])
for(const row of tri)assert.deepEqual(zero.castCoins(Array(6).fill(row)).yaoValues,Array(6).fill(6+row[0]+row[1]+row[2]))
console.log('PASS 4096 对梅花报数，8 种三钱正背组合')

// 参考图无公历日期。以四柱、农历和月相确定这个吻合的北京时间，核对最终 bundle 真实输出。
const ms=Date.parse('2026-12-19T15:58:41+08:00')
Object.assign(zero.s,{live:zero.stamp(ms),tick:ms,pref:{city:-1,late:'23'}})
const {pillars,flow:f,m,stars:t,cal,flowSecond}=zero.almanac()
assert.deepEqual(pillars,['丙午年','庚子月','丁卯日','戊申时'])
assert.deepEqual([cal.nongli,cal.jianchu],['丙午年冬月十一','平'])
assert.deepEqual([m.benGua.name,m.bianGua.name,m.movingPosition],['风水涣','风地观',2])
assert.deepEqual([m.benGua.upper.gua,m.benGua.lower.gua],['巽','坎'])
assert.equal(f.minutesToNext*60-flowSecond,61*60+19)
assert.deepEqual([f.meridian,f.paired],['足太阳膀胱经','足少阴肾经'])
assert.deepEqual([t.phase,t.percent,t.bodies[0].signName,t.sign],['盈凸月',71,'射手','白羊'])
assert.deepEqual(t.bodies.slice(2,10).filter(b=>b.retrograde).map(b=>b.name),['木星','天王星'])
const {runInNewContext}=await import('node:vm')
const labels=[]
const env={paint(x,y,c,n,v){if(typeof v==='string')labels.push(v)}}
runInNewContext(readFileSync('build/app.js','utf8'),env)
assert.equal(env.step('',ms),false)
const screen=labels.join('|')
for(const value of [...pillars,'15:58:41','冬月十一','建除·平','风水涣','风地观','二爻动','61:19','足太阳膀胱经','足少阴肾经','盈凸月 71%','日 射手','月 白羊','木 · 天王'])assert(screen.includes(value),value)
assert(!screen.includes('换屏'))
console.log('PASS 参考信息屏 2026-12-19 15:58:41 +08:00')
