// hecan/natal.js — 命盘多盘和参
// 职责：同一出生信息并行排出八字 / 紫微 / 西方古典 / 吠陀，再按关注议题做对照。
// 底本：排盘走既有内核 paiBazi / paiZiwei / paipanXingpan / paipanVedic；
//       总档复用 verdicts.js 的 judgeBazi / judgeZiwei / judgeAstro；
//       分宫取象按《紫微斗数全书》十二宫、《果老星宗》人事宫、《印度占星》整宫人事，流派并列。
// 对外：NATAL_TOPICS / NATAL_WEIGHTS / natalBirthFromState / runNatalHeCan。
// 副作用：无。不改全局 panAt。

import {
  paiZiwei, paipanXingpan, paipanVedic,
} from '../../vendor/liuyao-core.js?v=137';
import { paiBaziZi } from '../zischool.js?v=137';
import { judgeBazi, judgeZiwei, judgeAstro } from '../verdicts.js?v=137';
import { BIRTH, birthArgs } from '../state.js?v=137';
import { stanceOf, synthesize } from './consensus.js?v=137';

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
    city: a.city || BIRTH.city,
    place: a.place || BIRTH.place,
    trueSolarTime: a.trueSolarTime,
    lateZiMode: a.lateZiMode,
  };
}

export function normalizeBirth(raw) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const year = Number(b.year);
  const month = Number(b.month);
  const day = Number(b.day);
  const hour = Number(b.hour);
  const minute = Number(b.minute || 0);
  if (![year, month, day, hour, minute].every(Number.isFinite)) {
    throw new Error('出生时间不完整');
  }
  const gender = b.gender === '女' ? '女' : '男';
  const longitude = Number(b.longitude ?? b.lonEast ?? BIRTH.longitude);
  const latitude = Number(b.latitude ?? b.lat ?? BIRTH.latitude);
  return {
    year, month, day, hour, minute, gender, longitude, latitude,
    lonEast: longitude, lat: latitude,
    city: b.city || BIRTH.city,
    place: b.place || BIRTH.place,
    trueSolarTime: b.trueSolarTime !== false,
    lateZiMode: b.lateZiMode === '00' ? '00' : '23',
  };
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
  if (topic === 'health') return overall;
  return overall;
}

function ziweiPalaceLevel(chart, palaceName) {
  const p = (chart.palaces || []).find((x) => x.name === palaceName);
  if (!p) return null;
  let s = 0;
  const stars = p.majorStars || [];
  if (!stars.length) s -= 0;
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
  const dig = (chart.dignities && chart.dignities[lordId]) || (lord && lord.dignity);
  if (dig === 'exalted' || dig === 'own' || (dig && dig.total > 0)) s += 1;
  if (dig === 'debilitated' || dig === 'fall' || (dig && (dig.fall || dig.detriment))) s -= 1;
  return clampLevel(s);
}

function vedicOverall(chart) {
  const lord = chart.bodies && chart.bodies[chart.lagnaLord];
  let s = 0;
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
    key, name, ok: false, level: null, stance: 'unknown',
    headline: `${name}未能排出`, facts: [String(err && err.message ? err.message : err)],
    dims: {}, source: '',
  };
}

function chartSignal(key, name, level, headline, facts, dims, source) {
  return {
    key, name, ok: level != null, level, stance: stanceOf(level),
    headline, facts, dims, source,
  };
}

export function runNatalHeCan(birthRaw, topicRaw = 'overall') {
  const birth = normalizeBirth(birthRaw);
  const topic = topicOf(topicRaw);
  const charts = [];

  try {
    const bz = paiBaziZi(birth);
    const v = judgeBazi(bz, { age: new Date().getFullYear() - birth.year + 1 });
    const overall = v ? v.level : 0;
    const dims = {};
    for (const d of NATAL_DIMS) dims[d.id] = baziTopicLevel(bz, d.id, overall);
    const gz = (p) => (p ? `${p.gan}${p.zhi}` : '—');
    charts.push(chartSignal(
      'bazi', '八字', dims[topic],
      v ? v.headline : `日主${bz.dayMaster}`,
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
    const overall = v ? v.level : 0;
    const dims = {};
    for (const d of NATAL_DIMS) {
      dims[d.id] = d.id === 'overall' ? overall : ziweiPalaceLevel(zw, ZW_PALACE[d.id]);
    }
    charts.push(chartSignal(
      'ziwei', '紫微斗数', dims[topic] == null ? overall : dims[topic],
      v ? v.headline : `命宫${zw.soulBranch}`,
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
    const overall = v ? v.level : 0;
    const benef = new Set(['jupiter', 'venus']);
    const mal = new Set(['mars', 'saturn']);
    const dims = {};
    for (const d of NATAL_DIMS) {
      dims[d.id] = d.id === 'overall' ? overall : houseLevel(ch, HOUSE_OF[d.id], benef, mal);
    }
    charts.push(chartSignal(
      'astro', '西方古典占星', dims[topic] == null ? overall : dims[topic],
      v ? v.headline : `命主星${ch.chartRulerName}`,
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
    const maha = vd.vimshottari && vd.vimshottari.mahadasha;
    charts.push(chartSignal(
      'vedic', '吠陀占星', dims[topic] == null ? overall : dims[topic],
      `上升${vd.ascSignName} · 命主${vd.lagnaLordName}`,
      [
        `Lahiri 恒星黄道 · 上升 ${vd.ascSignName}`,
        `命主星 ${vd.lagnaLordName}`,
        maha ? `当前大运 ${maha.name}` : '大运未列',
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
    input: { birth, topic, topicName: (NATAL_TOPICS.find((t) => t.id === topic) || {}).name },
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
