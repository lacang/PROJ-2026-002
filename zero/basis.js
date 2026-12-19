// 同网页版 astroSky.ts 的 VSOP87D 内置数据与视黄经口径。常屏只求当下，不扫描未来数十日。
import {Engine,julianDay} from '../liuyao-core/node_modules/caelus/dist/src/index.js'
import {embeddedData} from '../liuyao-core/node_modules/caelus/dist/src/data-embedded.js'
import {Ecliptic,GeoVector} from '../liuyao-core/node_modules/astronomy-engine/esm/astronomy.js'
import {PLANET_ORDER,PLANET_ZH,SIGN_ZH,moonPhaseName} from '../liuyao-core/src/astro-constants.ts'
import {resolvePaipanTime as rawTime} from '../liuyao-core/src/timeSync.ts'
import {getDayCalendar} from '../liuyao-core/src/calendar.ts'
import {civilForPaipan} from '../liuyao-core/src/timeContext.ts'
import {meiHuaByTime} from '../liuyao-core/src/meihua.ts'
import {timeBasis} from '../app/js/timebasis.js'
import {encodeCode} from '../app/js/sharecode.js'
import {s,date} from './ui.js'

// v136 通用时间层在真太阳时、晚子时遇交节时可能按校正后的地方时换年换月。
// 这里与六爻、奇门对齐，节气按 UTC 瞬间折东八区。日时和农历月日保留各自口径。
export function resolvePaipanTime(input){
  const ts=rawTime(input)
  const sw=civilForPaipan(input,{yearRange:'calendar',label:'交节'}).switchCivil
  const boundary=getDayCalendar(sw)
  const align=cal=>({...cal,
    yearGanZhiExact:boundary.yearGanZhiExact,monthGanZhiExact:boundary.monthGanZhiExact,
    prevJieqi:boundary.prevJieqi,nextJieqi:boundary.nextJieqi,nextIsJie:boundary.nextIsJie,
    nextJieqiDate:boundary.nextJieqiDate,daysToNextJieqi:boundary.daysToNextJieqi})
  return {...ts,yearGanZhi:boundary.yearGanZhiExact,monthGanZhi:boundary.monthGanZhiExact,
    calendar:align(ts.calendar),pillarCalendar:align(ts.pillarCalendar)}
}
let engine,lastSky
export function sky(now){
  const instant=+now
  if(lastSky?.instant===instant)return lastSky
  engine??=new Engine(embeddedData)
  const jd=julianDay(now.getUTCFullYear(),now.getUTCMonth()+1,now.getUTCDate(),now.getUTCHours(),now.getUTCMinutes(),now.getUTCSeconds())
  const raw=engine.chartAt(jd,41.8057,123.4328,'whole_sign').bodies
  const bodies=PLANET_ORDER.filter(id=>raw[id]).map(id=>{
    const lon=(raw[id].lon%360+360)%360
    return {id,name:PLANET_ZH[id],lon,signName:SIGN_ZH[Math.floor(lon/30)],retrograde:!!raw[id].retrograde}
  })
  const lon=body=>Ecliptic(GeoVector(body,now,true)).elon
  const moon=lon('Moon'),angle=(moon-bodies[0].lon+360)%360
  const light=(1-Math.cos((moon-lon('Sun'))*Math.PI/180))/2
  return lastSky={instant,bodies,angle,phase:moonPhaseName(angle),percent:Math.round(Number(light.toFixed(4))*100),sign:SIGN_ZH[Math.floor(moon/30)]}
}
import {CITIES} from '../app/js/citydata.js'
export const cities=CITIES.map(c=>[c.n,c.lon,c.lat,c.prov])
export const provinces=[...new Set(CITIES.map(c=>c.prov))]
export const defaults=()=>({late:'23',city:-1,domain:4})
s.pref=defaults()
export function geo(p=s.rule){
  const place=cities[p.city]
  return {lateZiMode:p.late,trueSolarTime:!!place, ...(place?{city:place[0],lonEast:place[1],lat:place[2]}:{city:'北京'})}
}
export function wall(at){
  const d=date(at)
  return new Date(d.year,d.month-1,d.day,d.hour,d.minute,0)
}
export const args=(at,p=s.rule)=>({...date(at),...geo(p)})
export function freeze(at=s.now,p=s.pref){
  s.archived=false;s.at=at;s.rule={...p}
  s.ts=resolvePaipanTime(args(at))
}
export function timed(at,p=s.rule,second=0){
  const g=geo(p)
  const clock=wall(at)
  clock.setSeconds(second)
  return meiHuaByTime(clock,{...g,alreadyApparent:!g.trueSolarTime})
}
export function ruleText(p=s.rule){
  return (p.late==='23'?'23':'0')+'点换日 · '+(p.city<0?'北京时间':cities[p.city][0]+'真太阳时')
}
export const basisText=()=>[ruleText(),timeBasis(s.ts),...(s.ts.warnings||[])]
export function replayCode(){
  const kind={qi:'qimen',chart:'liuyao',plum:'meihua',da:'daliuren',xiao:'xiaoliuren'}[s.view]
  if(!kind||kind==='meihua'&&!s.plum.timeDetail)return ''
  const {year:y,month:mo,day:d,hour:h,minute:mi}=date(s.at)
  const g=geo()
  return encodeCode(kind,{civil:{y,mo,d,h,mi},tzOffsetMinutes:Math.round((s.ts.utcOffsetHours??8)*60),
    city:g.trueSolarTime?g.city:'',lat:g.lat,lon:g.lonEast,lateZi:g.lateZiMode,apparentSolarTime:g.trueSolarTime,
    source:s.method,yaoValues:[...s.field].map(Number)})
}
