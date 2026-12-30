// hecan/natal.js — 命盘多盘和参
// 职责：同一出生信息并行排出八字 / 紫微 / 西方古典 / 吠陀，再按先天、所问领域、当下运势对照。
// 底本：排盘走既有内核 paiBazi / paiZiwei / paipanXingpan / paipanVedic；
//       行运用 liuNian / ziweiYunXian / guDianTuiYun 与吠陀 Vimshottari 实岁；
//       总档复用 verdicts.js；分宫取象按《紫微斗数全书》三方四正、《果老星宗》人事宫、
//       Jyotisha 整宫与功能吉凶，流派并列。
// 对外：NATAL_TOPICS / NATAL_WEIGHTS / natalBirthFromState / runNatalHeCan。
// 副作用：无。不改全局 panAt。缺依据的盘记无结论，不编「平」。

import {
  paiZiwei, paipanXingpan, paipanVedic, liuNian, ziweiYunXian, guDianTuiYun, resolvePaipanTime,
} from '../../vendor/liuyao-core.js?v=139';
import { paiBaziZi } from '../zischool.js?v=139';
import { judgeBazi, judgeZiwei, judgeAstro } from '../verdicts.js?v=139';
import { BIRTH, birthArgs } from '../state.js?v=139';
import { stanceOf, synthesize, NATAL_DIMS, NATAL_WEST_CLUSTER, RULE_VERSION } from './consensus.js?v=139';
import { buildReading } from './reading.js?v=139';

export const NATAL_TOPICS = [
  { id: 'career', name: '事业' },
  { id: 'wealth', name: '财运' },
  { id: 'love', name: '感情' },
  { id: 'health', name: '健康' },
  { id: 'overall', name: '综合' },
];

export { NATAL_DIMS };

export const NATAL_WEIGHTS = {
  career: { bazi: 0.28, ziwei: 0.32, astro: 0.22, vedic: 0.18 },
  wealth: { bazi: 0.30, ziwei: 0.28, astro: 0.22, vedic: 0.20 },
  love: { bazi: 0.18, ziwei: 0.32, astro: 0.28, vedic: 0.22 },
  health: { bazi: 0.28, ziwei: 0.30, astro: 0.20, vedic: 0.22 },
  overall: { bazi: 0.25, ziwei: 0.25, astro: 0.25, vedic: 0.25 },
};

export const NATAL_CLUSTERS = [{ keys: NATAL_WEST_CLUSTER, cap: 0.40 }];

const ZW_PALACE = { career: '官禄', wealth: '财帛', love: '夫妻', health: '疾厄', overall: '命宫' };
const HOUSE_OF = { career: 10, wealth: 2, love: 7, health: 6, overall: 1 };
const BRIGHT_GOOD = { 庙: 2, 旺: 2, 得: 1, 利: 1 };
const BRIGHT_BAD = { 陷: -2, 不: -1, 失: -1 };
const ZW_SHA = ['擎羊', '陀罗', '火星', '铃星', '地空', '地劫'];
const ZW_JI = ['左辅', '右弼', '天魁', '天钺', '文昌', '文曲', '禄存', '天马'];
const CAI = new Set(['正财', '偏财']);
const GUAN = new Set(['正官', '七杀', '偏官']);
const YIN = new Set(['正印', '偏印']);
const BI = new Set(['比肩', '劫财']);
const SHI = new Set(['食神', '伤官']);
const WX = ['木', '火', '土', '金', '水'];
const SIGN_LORD = ['mars', 'venus', 'mercury', 'moon', 'sun', 'mercury', 'venus', 'mars', 'jupiter', 'saturn', 'saturn', 'jupiter'];
const YOGAKARAKA = {
  0: null, 1: 'saturn', 2: null, 3: 'mars', 4: 'mars', 5: 'venus',
  6: 'saturn', 7: null, 8: null, 9: 'venus', 10: 'venus', 11: 'mars',
};

function clampLevel(n) {
  if (n >= 2) return 2;
  if (n <= -2) return -2;
  if (n >= 1) return 1;
  if (n <= -1) return -1;
  return 0;
}

function topicOf(id) {
  return NATAL_TOPICS.some((t) => t.id === id) ? id : 'overall';
}

// 不将显式无效的参照时刻悄悄替换成今天，否则历史大运会被错标。
function asOfDate(opt) {
  if (!opt || !Object.hasOwn(opt, 'asOf')) return new Date();
  const raw = opt.asOf;
  const validType = raw instanceof Date || typeof raw === 'number' || typeof raw === 'string' && raw.trim() !== '';
  const d = validType ? new Date(raw) : null;
  const m = typeof raw === 'string' && raw.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T| )/);
  const y = m ? Number(m[1]) : 0, mo = m ? Number(m[2]) : 0, day = m ? Number(m[3]) : 0;
  const calendarOk = !m || (mo >= 1 && mo <= 12 && day >= 1 && day <= [31, y%4===0&&(y%100!==0||y%400===0)?29:28,31,30,31,30,31,31,30,31,30,31][mo-1]);
  if (!d || !Number.isFinite(d.getTime()) || !calendarOk) throw new Error('参照日期无效');
  return d;
}

// 与网页 W 使用同一序列索引口径：经 UTC 真实时间差 / 平均格里高利年。
// 只用于吠陀大运小数岁边界，不改八字/紫微的原有虚岁及其他规则。
export function elapsedAgeYears(birthUtcMs, asOf) {
  if (!(asOf instanceof Date || typeof asOf === 'number' || typeof asOf === 'string' && asOf.trim() !== '')) return null;
  const t = new Date(asOf).getTime();
  if (!Number.isFinite(birthUtcMs) || !Number.isFinite(t) || t < birthUtcMs) return null;
  return (t - birthUtcMs) / (365.2425 * 86400000);
}
export function vedicAgeYears(birth, asOf) {
  const resolved = resolvePaipanTime({ ...birth, trueSolarTime: false });
  return elapsedAgeYears(resolved.utcMs, asOf);
}

function ageYears(birth, asOf) {
  let age = asOf.getFullYear() - birth.year;
  const m = asOf.getMonth() + 1 - birth.month;
  if (m < 0 || (m === 0 && asOf.getDate() < birth.day)) age -= 1;
  return Math.max(0, age);
}

function xuSui(birth, asOf) {
  return asOf.getFullYear() - birth.year + 1;
}

export function natalBirthFromState() {
  const a = birthArgs();
  return {
    year: a.year, month: a.month, day: a.day, hour: a.hour, minute: a.minute || 0,
    gender: a.gender || BIRTH.gender,
    longitude: a.longitude ?? a.lonEast ?? BIRTH.longitude,
    latitude: a.latitude ?? a.lat ?? BIRTH.latitude,
    city: a.city || BIRTH.city,
    place: a.place || BIRTH.place,
    trueSolarTime: a.trueSolarTime,
    lateZiMode: a.lateZiMode,
    ...(Number.isFinite(a.utcOffsetHours) ? {utcOffsetHours:a.utcOffsetHours} : {}),
  };
}

export function normalizeBirth(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  function number(value, field, label, min, max, integer = true) {
    const n = (typeof value === 'number' || typeof value === 'string' && value.trim() !== '') ? Number(value) : NaN;
    if (!Number.isFinite(n) || n < min || n > max || integer && !Number.isInteger(n)) {
      const err = new Error(label + '未填写或超出有效范围');
      err.field = field;
      throw err;
    }
    return n;
  }
  const year = number(b.year, 'year', '出生年份', 1, 9999);
  const month = number(b.month, 'month', '出生月份', 1, 12);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const day = number(b.day, 'day', '出生日期', 1, [31, leap ? 29 : 28,31,30,31,30,31,31,30,31,30,31][month-1]);
  const hour = number(b.hour, 'hour', '出生小时', 0, 23);
  const minute = number(b.minute, 'minute', '出生分钟', 0, 59);
  const gender = b.gender === '女' ? '女' : '男';
  const longitude = number(b.longitude ?? b.lonEast, 'lon', '出生地经度', -180, 180, false);
  const latitude = number(b.latitude ?? b.lat, 'lat', '出生地纬度', -90, 90, false);
  const name = String(b.name ?? '').trim() || '未命名人物';
  const place = String(b.place || b.city || '').trim();
  if (!place) { const err = new Error('请填写出生地点名称'); err.field = 'city'; throw err; }
  return {
    year, month, day, hour, minute, gender, longitude, latitude,
    lonEast: longitude, lat: latitude,
    name, city: b.city || '', place,
    ...(Number.isFinite(b.utcOffsetHours) ? {utcOffsetHours:b.utcOffsetHours} : {}),
    trueSolarTime: b.trueSolarTime !== false,
    lateZiMode: b.lateZiMode === '00' ? '00' : '23',
  };
}

function failChart(key, name, err) {
  return {
    key, name, ok: false, inconclusive: true, level: null, stance: 'unknown',
    headline: `${name}未能排出`, facts: [String(err && err.message ? err.message : err)],
    dims: {}, source: '', role: 'primary',
  };
}

function silentChart(key, name, reason, source) {
  return {
    key, name, ok: false, inconclusive: true, level: null, stance: 'unknown',
    headline: '无结论', facts: [reason], dims: {}, source: source || '', role: 'primary',
  };
}

function chartSignal(key, name, level, headline, facts, dims, source, extra = {}) {
  const ok = level != null;
  return {
    key, name, ok, inconclusive: !ok, level, stance: stanceOf(level),
    headline, facts, dims, source, role: extra.role || 'primary',
    luck: extra.luck || '',
  };
}

function pillarsOf(bz) {
  return [bz.year, bz.month, bz.day, bz.time].filter(Boolean);
}

function allTenGods(bz) {
  const out = [];
  for (const p of pillarsOf(bz)) {
    if (p.ganTenGod && p.ganTenGod !== '日主') out.push(p.ganTenGod);
    for (const h of p.hidden || []) if (h.tenGod) out.push(h.tenGod);
  }
  return out;
}

function countGods(gods, set) {
  return gods.filter((g) => set.has(g)).length;
}

function baziStrengthLevel(bz) {
  const v = judgeBazi(bz, {});
  return v ? v.level : 0;
}

function xiJiOf(level) {
  if (level >= 1) return { like: new Set([...CAI, ...GUAN, ...SHI]), hate: new Set([...YIN, ...BI]), tier: '偏旺' };
  if (level <= -1) return { like: new Set([...YIN, ...BI]), hate: new Set([...CAI, ...GUAN, ...SHI]), tier: '偏弱' };
  return { like: new Set(), hate: new Set(), tier: '中和' };
}

function wuXingBalance(bz) {
  const cnt = bz.wuXingCount || {};
  const vals = WX.map((w) => cnt[w] || 0);
  const total = vals.reduce((a, b) => a + b, 0) || 1;
  const max = Math.max(...vals);
  const missing = WX.filter((w) => !cnt[w]);
  const skew = max / total;
  return { cnt, missing, skew, total };
}

function baziTopic(bz, topic, overall) {
  const gods = allTenGods(bz);
  const st = baziStrengthLevel(bz);
  const pref = xiJiOf(st);
  const hit = (set) => countGods(gods, set);
  if (topic === 'overall') return { level: overall, note: `日主${pref.tier}` };

  if (topic === 'wealth') {
    const cai = hit(CAI);
    const jie = hit(BI);
    let s = 0;
    if (cai >= 1) s += 1;
    if (cai >= 3 && st <= -1) s -= 2;
    else if (cai >= 2 && st >= 1) s += 1;
    if (jie >= 2 && cai >= 1) s -= 1;
    if (pref.like.has('正财') && cai) s += 1;
    if (pref.hate.has('正财') && cai >= 2) s -= 1;
    return { level: clampLevel(s), note: `财星${cai}、比劫${jie}，日主${pref.tier}，财须身能任` };
  }

  if (topic === 'career') {
    const guan = hit(GUAN);
    const yin = hit(YIN);
    let s = 0;
    if (guan) s += 1;
    if (yin) s += 1;
    if (guan >= 2 && st <= -1) s -= 1;
    if (pref.like.has('正官') && guan) s += 1;
    if (pref.hate.has('正官') && guan >= 2 && st <= -1) s -= 1;
    return { level: clampLevel(s), note: `官杀${guan}、印${yin}，日主${pref.tier}` };
  }

  if (topic === 'love') {
    const want = bz.gender === '女' ? GUAN : CAI;
    const n = hit(want);
    const dayHidden = (bz.day && bz.day.hidden) || [];
    const palace = dayHidden.map((h) => h.tenGod);
    const palaceHit = palace.some((g) => want.has(g));
    let s = 0;
    if (n) s += 1;
    if (palaceHit) s += 1;
    if (!n && !palaceHit) s -= 1;
    if (n >= 3 && st <= -1) s -= 1;
    const spouse = bz.gender === '女' ? '官杀' : '财星';
    return { level: clampLevel(s), note: `配偶星（${spouse}）${n}见，日支夫妻宫${palaceHit ? '见配偶星' : '未见配偶星本气/藏干'}，日主${pref.tier}` };
  }

  if (topic === 'health') {
    const bal = wuXingBalance(bz);
    let s = 0;
    if (bal.missing.length === 0 && bal.skew < 0.38) s += 1;
    if (bal.missing.length >= 2) s -= 1;
    if (bal.skew >= 0.45) s -= 1;
    if (st >= 2 && bal.skew >= 0.4) s -= 1;
    return { level: clampLevel(s), note: `五行${bal.missing.length ? '缺' + bal.missing.join('、') : '齐全'}，偏枯度${Math.round(bal.skew * 100)}%，身旺不等于健康` };
  }
  return { level: overall, note: '' };
}

function baziLuck(bz, asOf, birth) {
  const year = asOf.getFullYear();
  let ln;
  try { ln = liuNian(bz, year); } catch { ln = null; }
  const age = xuSui(birth, asOf);
  const cur = bz.daYun && bz.daYun.list
    ? bz.daYun.list.find((d) => age >= d.startAge && age <= d.endAge)
    : null;
  const st = baziStrengthLevel(bz);
  const pref = xiJiOf(st);
  let s = 0;
  const notes = [];
  if (cur) {
    notes.push(`大运${cur.ganZhi}（虚岁${cur.startAge}–${cur.endAge}）`);
    const ganGod = ln && ln.daYun ? ln.daYun.ganTenGod : '';
    if (ganGod && pref.like.has(ganGod)) s += 1;
    if (ganGod && pref.hate.has(ganGod)) s -= 1;
  }
  if (ln) {
    notes.push(`流年${ln.ganZhi}·${ln.ganTenGod}`);
    if (pref.like.has(ln.ganTenGod)) s += 1;
    if (pref.hate.has(ln.ganTenGod)) s -= 1;
    if (ln.taiSui && ln.taiSui.kinds && ln.taiSui.kinds.includes('冲')) s -= 1;
  }
  if (!cur && !ln) return { level: null, note: '大运流年未能排出' };
  return { level: clampLevel(s), note: notes.join('；') };
}

function palByName(chart, name) {
  return (chart.palaces || []).find((x) => x.name === name);
}
function palByBranch(chart, br) {
  return (chart.palaces || []).find((x) => x.earthlyBranch === br);
}

function ziweiPalaceScore(chart, palaceName) {
  const p = palByName(chart, palaceName);
  if (!p) return null;
  const useEmpty = !!p.isEmpty;
  const borrow = useEmpty ? palByBranch(chart, p.sanFang && p.sanFang.opposite) : null;
  const starPal = useEmpty ? (borrow || p) : p;
  const branches = [p.earthlyBranch, p.sanFang && p.sanFang.opposite, ...((p.sanFang && p.sanFang.sanhe) || [])].filter(Boolean);
  let s = 0;
  const notes = [];
  for (const st of starPal.majorStars || []) {
    if (BRIGHT_GOOD[st.brightness]) s += 1;
    if (BRIGHT_BAD[st.brightness]) s -= 1;
    if (st.mutagen === '禄' || st.mutagen === '权' || st.mutagen === '科') s += 1;
    if (st.mutagen === '忌') s -= 1;
  }
  if (useEmpty) notes.push(`${palaceName}空宫，借对宫${borrow ? borrow.name : ''}`);
  else notes.push(`${palaceName}坐${(p.majorStars || []).map((x) => x.name).join('、') || '无主星'}`);

  let sha = 0; let ji = 0;
  for (const br of branches) {
    const q = palByBranch(chart, br);
    if (!q) continue;
    const stars = [...(q.majorStars || []), ...(q.minorStars || [])];
    for (const st of stars) {
      if (ZW_SHA.includes(st.name)) sha += 1;
      if (ZW_JI.includes(st.name)) ji += 1;
      if (st.mutagen === '忌' && (br === p.earthlyBranch || (p.sanFang && (br === p.sanFang.opposite || p.sanFang.sanhe.includes(br))))) s -= 1;
      if ((st.mutagen === '禄' || st.mutagen === '权' || st.mutagen === '科')
        && (br === p.earthlyBranch || (p.sanFang && (br === p.sanFang.opposite || p.sanFang.sanhe.includes(br))))) s += 1;
    }
  }
  if (sha >= 2) s -= 1;
  if (ji >= 3) s += 1;
  notes.push(`三方四正煞${sha}、辅${ji}`);
  return { level: clampLevel(s), note: notes.join('；'), palace: p };
}

function ziweiLuck(birth, asOf) {
  try {
    const y = ziweiYunXian(birth, { year: asOf.getFullYear(), month: asOf.getMonth() + 1, day: asOf.getDate() });
    let s = 0;
    const hua = (y.decadal && y.decadal.hua) || [];
    for (const h of hua) {
      if (h.mutagen === '忌' && (h.toPalaceName === '命宫' || h.toPalaceName === '官禄' || h.toPalaceName === '财帛')) s -= 1;
      if ((h.mutagen === '禄' || h.mutagen === '权') && (h.toPalaceName === '命宫' || h.toPalaceName === '官禄')) s += 1;
    }
    const yearHua = (y.yearly && y.yearly.hua) || [];
    if (yearHua.some((h) => h.mutagen === '忌' && h.toPalaceName === '命宫')) s -= 1;
    return {
      level: clampLevel(s),
      note: `大限${y.decadal ? y.decadal.ganZhi + '入' + y.decadal.palaceName : '—'}；流年${y.yearly ? y.yearly.ganZhi : '—'}；虚岁${y.nominalAge}`,
    };
  } catch (e) {
    return { level: null, note: String(e && e.message ? e.message : e) };
  }
}

function angDist(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function westernAspects(chart) {
  const ids = ['sun', 'moon', 'mercury', 'venus', 'mars', 'jupiter', 'saturn'];
  const bodies = chart.bodies || {};
  const hits = [];
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const A = bodies[ids[i]]; const B = bodies[ids[j]];
      if (!A || !B) continue;
      const d = angDist(A.dms.lon, B.dms.lon);
      const table = [
        { name: '合', deg: 0, orb: 8, hard: false },
        { name: '六合', deg: 60, orb: 4, hard: false },
        { name: '刑', deg: 90, orb: 6, hard: true },
        { name: '拱', deg: 120, orb: 6, hard: false },
        { name: '冲', deg: 180, orb: 8, hard: true },
      ];
      for (const asp of table) {
        if (Math.abs(d - asp.deg) <= asp.orb) hits.push({ a: ids[i], b: ids[j], ...asp });
      }
    }
  }
  return hits;
}

function westernFunctional(chart, planet) {
  const houses = (chart.houses || []).filter((h) => h.lord === planet).map((h) => h.house);
  let s = 0;
  if (houses.some((h) => [1, 5, 9].includes(h))) s += 1;
  if (houses.some((h) => [6, 8, 12].includes(h))) s -= 1;
  const day = chart.sect === '昼';
  const ofDay = planet === 'sun' || planet === 'jupiter' || planet === 'saturn';
  const ofNight = planet === 'moon' || planet === 'venus' || planet === 'mars';
  if ((day && ofDay) || (!day && ofNight)) s += 0; // 得时只作事实，下面 sect 单独用
  return { score: s, houses, inSect: (day && ofDay) || (!day && ofNight) };
}

function dignityScore(chart, id) {
  const d = chart.dignities && chart.dignities[id];
  if (!d) return 0;
  if (typeof d.total === 'number') return d.total > 0 ? 1 : d.total < 0 ? -1 : 0;
  return 0;
}

function westernHouse(chart, houseNo, topic) {
  const h = (chart.houses || []).find((x) => x.house === houseNo);
  if (!h) return null;
  let s = 0;
  const notes = [];
  const lord = h.lord;
  s += dignityScore(chart, lord);
  const fn = westernFunctional(chart, lord);
  s += fn.score;
  const lordBody = chart.bodies && chart.bodies[lord];
  if (lordBody && [6, 8, 12].includes(lordBody.house)) s -= 1;
  if (lordBody && [1, 4, 7, 10].includes(lordBody.house)) s += 1;
  notes.push(`宫主${h.lordName}·功能${fn.score >= 0 ? '可用' : '受制'}·${chart.sect}盘`);

  const asps = westernAspects(chart);
  const focus = topic === 'love' ? ['venus', 'moon'] : topic === 'career' ? ['sun', 'saturn', lord] : topic === 'wealth' ? ['jupiter', 'venus', lord] : [lord, 'moon'];
  for (const asp of asps) {
    if (!focus.includes(asp.a) && !focus.includes(asp.b)) continue;
    const other = focus.includes(asp.a) ? asp.b : asp.a;
    const mal = other === 'mars' || other === 'saturn';
    if (asp.hard && mal) s -= 1;
    if (!asp.hard && (other === 'jupiter' || other === 'venus')) s += 1;
  }
  if (topic === 'love') {
    const venus = chart.bodies.venus; const moon = chart.bodies.moon;
    if (venus && dignityScore(chart, 'venus') > 0) s += 1;
    if (moon && [6, 8, 12].includes(moon.house)) s -= 1;
    notes.push('感情兼看金星与月亮');
  }
  for (const id of h.bodies || []) {
    const f = westernFunctional(chart, id);
    s += f.score > 0 ? 1 : f.score < 0 ? -1 : 0;
  }
  return { level: clampLevel(s), note: notes.join('；') };
}

function westernLuck(birth, asOf, chart) {
  try {
    const t = guDianTuiYun({ ...birth, at: asOf });
    let s = 0;
    const lord = t.profection && t.profection.annual && t.profection.annual.lord;
    if (lord) s += dignityScore(chart, lord);
    const fn = lord ? westernFunctional(chart, lord) : { score: 0 };
    s += fn.score;
    const fir = t.firdaria || {};
    if (fir.major === 'jupiter' || fir.major === 'venus') s += 1;
    if (fir.major === 'mars' || fir.major === 'saturn') s -= 1;
    return {
      level: clampLevel(s),
      note: `小限年主${t.profection.annual.lordName}落第${t.profection.annual.house}宫；法达${fir.majorName}/${fir.subName}`,
    };
  } catch (e) {
    return { level: null, note: String(e && e.message ? e.message : e) };
  }
}

function vedicFunctional(chart, graha) {
  const houses = (chart.houses || []).filter((h) => h.lord === graha).map((h) => h.house);
  let s = 0;
  if (houses.some((h) => [1, 5, 9].includes(h))) s += 1;
  if (houses.some((h) => [6, 8, 12].includes(h))) s -= 1;
  if (YOGAKARAKA[chart.ascSignIndex] === graha) s += 1;
  return { score: s, houses };
}

function vedicHouse(chart, houseNo, topic) {
  const h = (chart.houses || []).find((x) => x.house === houseNo);
  if (!h) return null;
  let s = 0;
  const lord = chart.bodies && chart.bodies[h.lord];
  if (lord) {
    if (lord.dignity === 'exalted' || lord.dignity === 'own') s += 1;
    if (lord.dignity === 'debilitated') s -= 1;
    if ([6, 8, 12].includes(lord.house)) s -= 1;
    s += vedicFunctional(chart, h.lord).score;
  }
  const moonWax = chart.panchanga && chart.panchanga.paksha === 'shukla';
  for (const id of h.bodies || []) {
    const fn = vedicFunctional(chart, id);
    const naturalMal = id === 'saturn' || id === 'mars' || id === 'rahu' || id === 'ketu' || id === 'sun' || (id === 'moon' && !moonWax);
    const naturalBen = id === 'jupiter' || id === 'venus' || id === 'mercury' || (id === 'moon' && moonWax);
    if (fn.score > 0 || naturalBen) s += 1;
    if (fn.score < 0 || naturalMal) s -= 1;
  }
  const aspects = chart.aspects || [];
  for (const asp of aspects) {
    if (asp.house === houseNo || (lord && asp.to === h.lord)) {
      const fn = vedicFunctional(chart, asp.from);
      if (fn.score > 0) s += 1;
      if (fn.score < 0) s -= 1;
    }
  }
  if (topic === 'love') {
    const ve = chart.bodies.venus; const mo = chart.bodies.moon;
    if (ve && (ve.dignity === 'exalted' || ve.dignity === 'own')) s += 1;
    if (mo && [6, 8, 12].includes(mo.house)) s -= 1;
  }
  return { level: clampLevel(s), note: `宫主${h.lordName}·功能吉凶按上升${chart.ascSignName}判定` };
}

function vedicOverall(chart) {
  const lord = chart.bodies && chart.bodies[chart.lagnaLord];
  let s = 0;
  if (lord) {
    if (lord.dignity === 'exalted' || lord.dignity === 'own') s += 1;
    if (lord.dignity === 'debilitated') s -= 1;
    if (lord.house === 1 || lord.house === 10 || lord.house === 9) s += 1;
    if (lord.house === 6 || lord.house === 8 || lord.house === 12) s -= 1;
    s += vedicFunctional(chart, chart.lagnaLord).score;
  }
  const yogas = (chart.yogas || []).filter((y) => y.present).length;
  if (yogas >= 2) s += 1;
  return clampLevel(s);
}

export function currentDasha(chart, age) {
  const seq = chart && chart.vimshottari && chart.vimshottari.sequence;
  if (!Array.isArray(seq) || !Number.isFinite(age) || age < 0) return null;
  return seq.find((p) => p && Number.isFinite(p.startYear) && Number.isFinite(p.endYear)
    && p.startYear <= age && age < p.endYear) || null;
}

function vedicLuck(chart, age) {
  const cur = currentDasha(chart, age);
  if (!cur) return { level: null, note: '当前大运无有效记录（缺失或参照年龄不在序列范围）' };
  const body = chart.bodies && chart.bodies[cur.graha];
  let s = 0;
  const fn = vedicFunctional(chart, cur.graha);
  s += fn.score;
  if (body) {
    if (body.dignity === 'exalted' || body.dignity === 'own') s += 1;
    if (body.dignity === 'debilitated') s -= 1;
    if ([6, 8, 12].includes(body.house)) s -= 1;
  }
  return { level: clampLevel(s), note: `当前大运${cur.name}（连续实岁约 ${age.toFixed(3)} 年，序列 ${cur.startYear}–${cur.endYear} 岁）`, dasha: cur };
}

export function runNatalHeCan(birthRaw, topicRaw = 'overall', opt = {}) {
  const birth = normalizeBirth(birthRaw);
  const topic = topicOf(topicRaw);
  const asOf = asOfDate(opt);
  const age = ageYears(birth, asOf);
  const actualAge = vedicAgeYears(birth, asOf);
  if (actualAge == null) { const err=new Error('出生日期晚于参照日期'); err.field='year'; throw err; }
  const charts = [];

  try {
    const bz = paiBaziZi(birth);
    const v = judgeBazi(bz, { age: xuSui(birth, asOf) });
    const overall = v ? v.level : null;
    if (overall == null) {
      charts.push(silentChart('bazi', '八字', '日主直断未能给出档位', '《渊海子平》《滴天髓》'));
    } else {
      const topicR = baziTopic(bz, topic === 'overall' ? 'overall' : topic, overall);
      const luckR = baziLuck(bz, asOf, birth);
      const dims = {
        innate: overall,
        topic: topic === 'overall' ? overall : topicR.level,
        luck: luckR.level,
      };
      const gz = (p) => (p ? `${p.gan}${p.zhi}` : '—');
      const hidden = pillarsOf(bz).map((p) => `${p.zhi}藏${(p.hidden || []).map((h) => h.gan + h.tenGod).join('')}`).join('；');
      charts.push(chartSignal(
        'bazi', '八字', topic === 'overall' ? overall : topicR.level,
        topic === 'overall' ? (v.headline || `日主${bz.dayMaster}`) : `八字${(NATAL_TOPICS.find((t) => t.id === topic) || {}).name}：${topicR.note}`,
        [
          `四柱 ${gz(bz.year)} ${gz(bz.month)} ${gz(bz.day)} ${gz(bz.time)}`,
          `日主 ${bz.dayMaster}（${bz.dayMasterWuXing}）`,
          `藏干 ${hidden}`,
          topicR.note,
          luckR.note,
        ],
        dims,
        '《渊海子平》《滴天髓》；排盘内核 paiBazi；流年 liuNian',
        { luck: luckR.note },
      ));
    }
  } catch (e) { charts.push(failChart('bazi', '八字', e)); }

  try {
    const zw = paiZiwei(birth);
    const v = judgeZiwei(zw);
    const overall = v ? v.level : null;
    if (overall == null) {
      charts.push(silentChart('ziwei', '紫微斗数', '命宫直断未能给出档位', '《紫微斗数全书》'));
    } else {
      const palaceName = ZW_PALACE[topic] || '命宫';
      const pr = ziweiPalaceScore(zw, palaceName);
      const luckR = ziweiLuck(birth, asOf);
      const topicLevel = topic === 'overall' ? overall : (pr ? pr.level : null);
      const dims = { innate: overall, topic: topicLevel, luck: luckR.level };
      const topicMeta = NATAL_TOPICS.find((t) => t.id === topic) || {};
      charts.push(chartSignal(
        'ziwei', '紫微斗数', topicLevel,
        topic === 'overall'
          ? (v.headline || `命宫${zw.soulBranch}`)
          : `紫微${topicMeta.name}看${palaceName}宫：${pr ? pr.note : '宫位缺失'}`,
        [
          `命宫 ${zw.soulBranch} · 身宫 ${zw.bodyBranch}`,
          `五行局 ${zw.fiveElementsClass}`,
          pr ? pr.note : `${palaceName}未能取星`,
          luckR.note,
        ],
        dims,
        '《紫微斗数全书》三方四正；排盘内核 paiZiwei / ziweiYunXian',
        { luck: luckR.note },
      ));
    }
  } catch (e) { charts.push(failChart('ziwei', '紫微斗数', e)); }

  try {
    const ch = paipanXingpan(birth);
    const v = judgeAstro(ch);
    const overall = v ? v.level : null;
    if (overall == null) {
      charts.push(silentChart('astro', '西方古典占星', '命主星直断未能给出档位', '古典七政整宫'));
    } else {
      const hr = topic === 'overall' ? { level: overall, note: v.headline } : westernHouse(ch, HOUSE_OF[topic], topic);
      const luckR = westernLuck(birth, asOf, ch);
      const topicLevel = hr ? hr.level : null;
      const dims = { innate: overall, topic: topic === 'overall' ? overall : topicLevel, luck: luckR.level };
      charts.push(chartSignal(
        'astro', '西方古典占星', topic === 'overall' ? overall : topicLevel,
        topic === 'overall' ? (v.headline || `命主星${ch.chartRulerName}`) : `西占${(NATAL_TOPICS.find((t) => t.id === topic) || {}).name}：${hr ? hr.note : '宫位缺失'}`,
        [
          `上升 ${ch.ascSignName}`,
          `命主星 ${ch.chartRulerName}`,
          `${ch.sect}盘 · 整宫制`,
          hr ? hr.note : '',
          luckR.note,
        ].filter(Boolean),
        dims,
        '古典七政整宫；功能吉凶按宫主与 sect；行运 guDianTuiYun',
        { luck: luckR.note },
      ));
    }
  } catch (e) { charts.push(failChart('astro', '西方古典占星', e)); }

  try {
    const vd = paipanVedic(birth);
    const overall = vedicOverall(vd);
    const hr = topic === 'overall' ? { level: overall, note: `上升${vd.ascSignName}` } : vedicHouse(vd, HOUSE_OF[topic], topic);
    const luckR = vedicLuck(vd, actualAge);
    const topicLevel = hr ? hr.level : null;
    const dims = { innate: overall, topic: topic === 'overall' ? overall : topicLevel, luck: luckR.level };
    const birthMaha = vd.vimshottari && vd.vimshottari.mahadasha;
    charts.push(chartSignal(
      'vedic', '吠陀占星', topic === 'overall' ? overall : topicLevel,
      topic === 'overall'
        ? `上升${vd.ascSignName} · 命主${vd.lagnaLordName}`
        : `吠陀${(NATAL_TOPICS.find((t) => t.id === topic) || {}).name}：${hr ? hr.note : '宫位缺失'}`,
      [
        `Lahiri 恒星黄道 · 上升 ${vd.ascSignName}`,
        `命主星 ${vd.lagnaLordName}`,
        luckR.note,
        birthMaha ? `出生大运 ${birthMaha.name}（仅作出生点，不作当前）` : '',
      ].filter(Boolean),
      dims,
      'Jyotisha 整宫；功能吉凶按上升；当前大运按 UTC 连续实岁取 sequence（365.2425 日/年）',
      { luck: luckR.note },
    ));
  } catch (e) { charts.push(failChart('vedic', '吠陀占星', e)); }

  const synthesis = synthesize(charts, {
    weights: NATAL_WEIGHTS[topic],
    dimensions: NATAL_DIMS,
    clusters: NATAL_CLUSTERS,
  });
  const roles = { bazi: 'primary', ziwei: 'primary', astro: 'support', vedic: 'support' };
  charts.forEach((c) => { c.role = roles[c.key] || 'support'; });

  const result = {
    mode: 'natal',
    ruleVersion: RULE_VERSION,
    input: {
      birth, topic, topicName: (NATAL_TOPICS.find((t) => t.id === topic) || {}).name,
      asOf: asOf.toISOString(), ageYears: age, actualAge, ageConvention: 'UTC 实际经过时长 / 365.2425 日',
    },
    charts,
    synthesis,
    roles,
    warnings: [],
    timing: charts.filter((c) => c.luck).map((c) => `${c.name}：${c.luck}`),
    advice: [],
  };
  result.reading = buildReading(result);
  if (synthesis.disagreements.count) {
    result.warnings.push('命盘方向未齐，综合断语已按先天 / 领域 / 行运分开说明，不可抹平。');
  }
  result.advice = [result.reading.action, '命盘回答格局、议题与行运，不回答某一件具体事的成败。'];
  return result;
}
