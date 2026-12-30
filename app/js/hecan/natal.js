// hecan/natal.js — 命盘多盘和参
// 职责：同一出生信息并行排出八字 / 紫微 / 西方古典 / 吠陀，再按关注议题做对照。
// 底本：排盘走既有内核 paiBazi / paiZiwei / paipanXingpan / paipanVedic；
//       总档复用 verdicts.js 的 judgeBazi / judgeZiwei / judgeAstro；
//       分宫取象按《紫微斗数全书》十二宫、《果老星宗》人事宫、《印度占星》整宫人事，流派并列。
// 对外：NATAL_TOPICS / NATAL_WEIGHTS / natalBirthFromState / runNatalHeCan。
// 副作用：无。不改全局 panAt。

import {
  paiZiwei, paipanXingpan, paipanVedic, resolvePaipanTime,
} from '../../vendor/liuyao-core.js?v=137';
import { paiBaziZi } from '../zischool.js?v=137';
import { judgeBazi, judgeZiwei, judgeAstro } from '../verdicts.js?v=137';
import { BIRTH, birthArgs } from '../state.js?v=137';
import { isLevel, LEVEL_ZH, stanceOf, synthesize } from './consensus.js?v=137';

export const NATAL_TOPICS = [
  { id: 'career', name: '事业' },
  { id: 'wealth', name: '财运' },
  { id: 'love', name: '感情' },
  { id: 'health', name: '健康' },
  { id: 'overall', name: '综合' },
];

export const NATAL_DIMS = [
  { id: 'career', name: '事业' },
  { id: 'wealth', name: '财运' },
  { id: 'love', name: '感情' },
  { id: 'health', name: '健康' },
  { id: 'overall', name: '综合格局' },
];

/** 自建权重惯例：同一议题下各盘发言权。不是古籍原文，只用于加权综合。 */
export const NATAL_WEIGHTS = {
  career: { bazi: 0.28, ziwei: 0.32, astro: 0.22, vedic: 0.18 },
  wealth: { bazi: 0.30, ziwei: 0.28, astro: 0.22, vedic: 0.20 },
  love: { bazi: 0.18, ziwei: 0.32, astro: 0.28, vedic: 0.22 },
  health: { bazi: 0.28, ziwei: 0.30, astro: 0.20, vedic: 0.22 },
  overall: { bazi: 0.25, ziwei: 0.25, astro: 0.25, vedic: 0.25 },
};

const ZW_PALACE = { career: '官禄', wealth: '财帛', love: '夫妻', health: '疾厄', overall: '命宫' };
const HOUSE_OF = { career: 10, wealth: 2, love: 7, health: 6, overall: 1 };
const BRIGHT_GOOD = { 庙: 2, 旺: 2, 得: 1, 利: 1 };
const BRIGHT_BAD = { 陷: -2, 不: -1, 失: -1 };
const CAI = new Set(['正财', '偏财']);
const GUAN = new Set(['正官', '七杀', '偏官']);
const YIN = new Set(['正印', '偏印']);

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

export function natalBirthFromState() {
  const a = birthArgs();
  return {
    year: a.year, month: a.month, day: a.day, hour: a.hour, minute: a.minute || 0,
    gender: a.gender || BIRTH.gender,
    longitude: a.longitude ?? a.lonEast ?? BIRTH.longitude,
    latitude: a.latitude ?? a.lat ?? BIRTH.latitude,
    city: a.city || a.place || '',
    place: a.place || a.city || '',
    person: a.person || '已保存出生配置',
    ...(Number.isFinite(a.utcOffsetHours) ? { utcOffsetHours: a.utcOffsetHours } : {}),
    trueSolarTime: a.trueSolarTime,
    lateZiMode: a.lateZiMode,
  };
}

function inputError(field, message) {
  const e = new Error(message); e.field = field; return e;
}

export function normalizeBirth(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const requiredNumber = (key, val, min, max, integer = false) => {
    if (val == null || (typeof val === 'string' && !val.trim())
        || !['number', 'string'].includes(typeof val)) throw inputError(key, '请填写' + ({year:'出生年',month:'出生月',day:'出生日',hour:'出生小时',minute:'出生分钟',longitude:'经度',latitude:'纬度'}[key] || key));
    const v = Number(val);
    if (!Number.isFinite(v) || (integer && !Number.isInteger(v)) || v < min || v > max) {
      throw inputError(key, '数值超出有效范围：' + key);
    }
    return v;
  };
  const year = requiredNumber('year', b.year, 1, 9999, true);
  const month = requiredNumber('month', b.month, 1, 12, true);
  const day = requiredNumber('day', b.day, 1, 31, true);
  const hour = requiredNumber('hour', b.hour, 0, 23, true);
  const minute = requiredNumber('minute', b.minute, 0, 59, true);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw inputError('day', '出生日期不存在，请检查年月日');
  }
  if (b.gender !== '女' && b.gender !== '男') throw inputError('gender','请选择性别');
  const gender = b.gender;
  const longitude = requiredNumber('longitude', b.longitude ?? b.lonEast, -180, 180);
  const latitude = requiredNumber('latitude', b.latitude ?? b.lat, -90, 90);
  const city = String(b.city || b.place || '').trim();
  const place = String(b.place || b.city || '').trim();
  if (!city || !place) throw inputError('place', '请填写出生地，不默认使用其他人的地点');
  const person = String(b.person || '未命名人物').trim();
  const offset = b.utcOffsetHours;
  if (offset != null && (offset === '' || !Number.isFinite(Number(offset)) || Number(offset) < -14 || Number(offset) > 14)) {
    throw inputError('utcOffsetHours', '时区偏移无效');
  }
  return {
    year, month, day, hour, minute, gender, longitude, latitude,
    lonEast: longitude, lat: latitude,
    city, place, person,
    ...(offset != null ? { utcOffsetHours: Number(offset) } : {}),
    trueSolarTime: b.trueSolarTime !== false,
    lateZiMode: b.lateZiMode === '00' ? '00' : '23',
  };
}

// The vendor sequence uses fractional age-years without a day-count convention.
// Use actual elapsed UTC duration / mean Gregorian year (365.2425 days) explicitly;
// this is our indexing convention, not a claim about a canonical school.
export function elapsedAgeYears(birthUtcMs, asOf) {
  const t = new Date(asOf).getTime();
  if (!Number.isFinite(birthUtcMs) || !Number.isFinite(t) || t < birthUtcMs) return null;
  return (t - birthUtcMs) / (365.2425 * 86400000);
}

export function ageYears(birth, asOf) {
  const resolved = resolvePaipanTime({ ...birth, trueSolarTime: false });
  return elapsedAgeYears(resolved.utcMs, asOf);
}

export function currentDasha(chart, age) {
  const seq = chart?.vimshottari?.sequence;
  if (!Array.isArray(seq) || age == null || !Number.isFinite(age)) return null;
  return seq.find((p) => Number.isFinite(p.startYear) && Number.isFinite(p.endYear)
    && age >= p.startYear && age < p.endYear) || null;
}

function baziTopicLevel(bz, topic, overall) {
  if (topic === 'overall') return overall;
  const pillars = [bz.year, bz.month, bz.day, bz.time].filter(Boolean);
  const gods = pillars.map((p) => p.ganTenGod).filter(Boolean);
  const hit = (set) => gods.filter((g) => set.has(g)).length;
  if (topic === 'wealth') return clampLevel(hit(CAI) - (hit(new Set(['比肩', '劫财'])) > 1 ? 1 : 0) + (overall > 0 ? 0 : -0));
  if (topic === 'career') return clampLevel((hit(GUAN) ? 1 : 0) + (hit(YIN) ? 1 : 0) + (overall >= 0 ? 0 : -1));
  if (topic === 'love') {
    const want = bz.gender === '女' ? GUAN : CAI;
    return clampLevel((hit(want) ? 1 : 0) + (hit(want) > 1 ? 1 : 0) - (hit(want) === 0 ? 1 : 0));
  }
  if (topic === 'health') return null; // 此基线无已验证专项规则，不借综合档位。
  return null;
}

function ziweiPalaceLevel(chart, palaceName) {
  const p = (chart.palaces || []).find((x) => x.name === palaceName);
  if (!p) return null;
  let s = 0;
  const stars = p.majorStars || [];
  if (!stars.length) return null;
  for (const st of stars) {
    if (BRIGHT_GOOD[st.brightness]) s += BRIGHT_GOOD[st.brightness] > 1 ? 1 : 1;
    if (BRIGHT_BAD[st.brightness]) s -= 1;
    if (st.mutagen === '禄' || st.mutagen === '权' || st.mutagen === '科') s += 1;
    if (st.mutagen === '忌') s -= 1;
  }
  return clampLevel(s);
}

function houseLevel(chart, houseNo, benefics, malefics) {
  const h = (chart.houses || []).find((x) => x.house === houseNo);
  if (!h) return null;
  let s = 0;
  for (const id of h.bodies || []) {
    if (benefics.has(id)) s += 1;
    if (malefics.has(id)) s -= 1;
  }
  const lordId = h.lord;
  const lord = chart.bodies && chart.bodies[lordId];
  if (!Array.isArray(h.bodies) || !lordId || !lord) return null;
  const dig = (chart.dignities && chart.dignities[lordId]) || (lord && lord.dignity);
  if (dig === 'exalted' || dig === 'own' || (dig && dig.total > 0)) s += 1;
  if (dig === 'debilitated' || dig === 'fall' || (dig && (dig.fall || dig.detriment))) s -= 1;
  return clampLevel(s);
}

function vedicOverall(chart) {
  const lord = chart.bodies && chart.bodies[chart.lagnaLord];
  let s = 0;
  if (!lord) return null;
  if (lord) {
    if (lord.dignity === 'exalted' || lord.dignity === 'own') s += 1;
    if (lord.dignity === 'debilitated') s -= 1;
    if (lord.house === 1 || lord.house === 10 || lord.house === 9) s += 1;
    if (lord.house === 6 || lord.house === 8 || lord.house === 12) s -= 1;
  }
  const yogas = (chart.yogas || []).filter((y) => y.present).length;
  if (yogas >= 2) s += 1;
  return clampLevel(s);
}

function failChart(key, name, err) {
  return {
    key, name, ok: false, inconclusive: true, level: null, stance: 'unknown',
    headline: `${name}未能排出`, facts: [String(err && err.message ? err.message : err)],
    dims: {}, source: '',
  };
}

function chartSignal(key, name, level, headline, facts, dims, source) {
  const valid = isLevel(level);
  return {
    key, name, ok: valid, inconclusive: !valid, level: valid ? level : null, stance: stanceOf(level),
    headline: valid ? (LEVEL_ZH[level] + ' · ' + headline) : '本议题缺专项依据，不作档位',
    facts, dims: valid ? dims : {}, source,
  };
}

export function runNatalHeCan(birthRaw, topicRaw = 'overall', asOfRaw = new Date()) {
  const birth = normalizeBirth(birthRaw);
  const topic = topicOf(topicRaw);
  const asOf = new Date(asOfRaw);
  if (!Number.isFinite(asOf.getTime())) throw new Error('参照日期无效');
  const actualAge = ageYears(birth, asOf);
  if (actualAge == null) throw inputError('year','出生日期晚于参照日期');
  const charts = [];

  try {
    const bz = paiBaziZi(birth);
    const v = judgeBazi(bz, { age: asOf.getFullYear() - birth.year + 1 });
    const overall = v ? v.level : null;
    const dims = {};
    for (const d of NATAL_DIMS) dims[d.id] = baziTopicLevel(bz, d.id, overall);
    const gz = (p) => (p ? `${p.gan}${p.zhi}` : '—');
    charts.push(chartSignal(
      'bazi', '八字', dims[topic],
      v && topic === 'overall' ? v.headline : `日主${bz.dayMaster}`,
      [
        `四柱 ${gz(bz.year)} ${gz(bz.month)} ${gz(bz.day)} ${gz(bz.time)}`,
        `日主 ${bz.dayMaster}（${bz.dayMasterWuXing}）`,
        `命宫 ${bz.mingGong || '—'} · 身宫 ${bz.shenGong || '—'}`,
      ],
      dims,
      '《渊海子平》《滴天髓》；排盘内核 paiBazi',
    ));
  } catch (e) { charts.push(failChart('bazi', '八字', e)); }

  try {
    const zw = paiZiwei(birth);
    const v = judgeZiwei(zw);
    const overall = v ? v.level : null;
    const dims = {};
    for (const d of NATAL_DIMS) {
      dims[d.id] = d.id === 'overall' ? overall : ziweiPalaceLevel(zw, ZW_PALACE[d.id]);
    }
    charts.push(chartSignal(
      'ziwei', '紫微斗数', dims[topic],
      v && topic === 'overall' ? v.headline : `命宫${zw.soulBranch}`,
      [
        `命宫 ${zw.soulBranch} · 身宫 ${zw.bodyBranch}`,
        `五行局 ${zw.fiveElementsClass}`,
        `命主 ${zw.soul} · 身主 ${zw.body}`,
      ],
      dims,
      '《紫微斗数全书》；排盘内核 paiZiwei',
    ));
  } catch (e) { charts.push(failChart('ziwei', '紫微斗数', e)); }

  try {
    const ch = paipanXingpan(birth);
    const v = judgeAstro(ch);
    const overall = v ? v.level : null;
    const benef = new Set(['jupiter', 'venus']);
    const mal = new Set(['mars', 'saturn']);
    const dims = {};
    for (const d of NATAL_DIMS) {
      dims[d.id] = d.id === 'overall' ? overall : houseLevel(ch, HOUSE_OF[d.id], benef, mal);
    }
    charts.push(chartSignal(
      'astro', '西方古典占星', dims[topic],
      v && topic === 'overall' ? v.headline : `命主星${ch.chartRulerName}`,
      [
        `上升 ${ch.ascSignName}`,
        `命主星 ${ch.chartRulerName}`,
        `${ch.sect}盘 · 整宫制`,
      ],
      dims,
      '古典七政整宫；排盘内核 paipanXingpan',
    ));
  } catch (e) { charts.push(failChart('astro', '西方古典占星', e)); }

  try {
    const vd = paipanVedic(birth);
    const overall = vedicOverall(vd);
    const benef = new Set(['jupiter', 'venus', 'mercury', 'moon']);
    const mal = new Set(['saturn', 'mars', 'rahu', 'ketu', 'sun']);
    const dims = {};
    for (const d of NATAL_DIMS) {
      dims[d.id] = d.id === 'overall' ? overall : houseLevel(vd, HOUSE_OF[d.id], benef, mal);
    }
    const maha = currentDasha(vd, actualAge);
    const birthMaha = vd.vimshottari && vd.vimshottari.mahadasha;
    charts.push(chartSignal(
      'vedic', '吠陀占星', dims[topic],
      `上升${vd.ascSignName} · 命主${vd.lagnaLordName}`,
      [
        `Lahiri 恒星黄道 · 上升 ${vd.ascSignName}`,
        `命主星 ${vd.lagnaLordName}`,
        maha ? `当前大运 ${maha.name}（${actualAge.toFixed(3)} 年；序列 ${maha.startYear}–${maha.endYear}）` : '当前大运无有效记录',
        birthMaha ? ('出生大运 ' + birthMaha.name + '（非当前）') : '出生大运未列',
      ],
      dims,
      'Jyotisha 整宫；排盘内核 paipanVedic',
    ));
  } catch (e) { charts.push(failChart('vedic', '吠陀占星', e)); }

  const synthesis = synthesize(charts, { weights: NATAL_WEIGHTS[topic], dimensions: NATAL_DIMS });
  const warnings = [];
  if (synthesis.disagreements.count) {
    warnings.push(`有 ${synthesis.disagreements.count} 对命盘方向相反，综合研判须并列看待，不可抹平。`);
  }
  if (!synthesis.consensus.ok || synthesis.consensus.stance === 'unknown') {
    warnings.push('四盘未形成多数共识，宜回到各盘原局细看，不宜只取加权分。');
  }

  return {
    mode: 'natal',
    input: { birth, topic, asOf: asOf.toISOString(), actualAge, ageConvention: 'UTC 实际经过时长 / 365.2425 日', topicName: (NATAL_TOPICS.find((t) => t.id === topic) || {}).name },
    charts,
    synthesis,
    warnings,
    timing: [],
    advice: [
      synthesis.weighted.ok
        ? `加权综合为「${synthesis.weighted.label}」。权重是自建惯例，不是古籍原文。`
        : '有效盘不足，不作加权。',
      '命盘回答的是格局与议题倾向，不回答某一件具体事的成败。',
    ],
  };
}
