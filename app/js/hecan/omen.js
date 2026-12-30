// hecan/omen.js — 一事一占多盘和参
// 职责：锁定同一占问时刻，并行调用六爻 / 奇门 / 梅花 / 小六壬 / 大六壬 / 塔罗 / 地占 / 藏占。
// 底本：时间盘走既有内核与视图出口；随机盘只通过 hecan/trng.js 取数，再交给既有装卦/符盘规则。
//       六爻用神读 analyzeNajia().yongshen[域]；奇门按事取用神宫；六壬官鬼兄弟随问类。
// 对外：OMEN_WEIGHTS / domainOf / runOmenHeCan。
// 副作用：读取当前观测地与配置；随机盘消耗 TRNG。缺繇或无用神记无结论，不编「平」。

import {
  meiHuaByTime, paiQiMen, resolvePaipanTime, paipan, castCoins, analyzeNajia, getDeck,
} from '../../vendor/liuyao-core.js?v=139';
import { judgeMeiHua } from '../verdicts.js?v=139';
import { nowGeoArgs, panTimeArgs, cfg } from '../state.js?v=139';
import { xiaoLiuRenPan, xiaoLiuRenReading } from '../xiaoliurenview.js?v=139';
import { qiKe, daLiuRenVerdict } from '../daliurenview.js?v=139';
import { geomancyFromMothers } from '../geomancyview.js?v=139';
import { DICE_ORACLES, DICE_MISSING } from '../tibetdata_dice.js?v=139';
import { rwsVal } from '../tarotval_rws.js?v=139';
import { stanceOf, synthesize, OMEN_DIMS, TIME_CLUSTER, RULE_VERSION } from './consensus.js?v=139';
import { domainOf, domainByName } from './intent.js?v=139';
import { buildReading } from './reading.js?v=139';
import { coinToss, randomInt, shuffle, trngSource } from './trng.js?v=139';

export { domainOf };

export const OMEN_WEIGHTS = {
  outcome: {
    liuyao: 0.26, daliuren: 0.20, qimen: 0.12, meihua: 0.10,
    tarot: 0.12, geomancy: 0.10, xiaoliuren: 0.06, tibet: 0.04,
  },
  process: {
    qimen: 0.26, daliuren: 0.16, liuyao: 0.14, meihua: 0.12,
    tarot: 0.10, geomancy: 0.10, xiaoliuren: 0.07, tibet: 0.05,
  },
  mixed: {
    liuyao: 0.22, qimen: 0.16, daliuren: 0.16, meihua: 0.12,
    tarot: 0.12, geomancy: 0.10, xiaoliuren: 0.07, tibet: 0.05,
  },
};

export { OMEN_DIMS };

export const OMEN_CLUSTERS = [{ keys: TIME_CLUSTER, cap: 0.36 }];

const JMEN_GOOD = new Set(['开门', '休门', '生门']);
const JMEN_BAD = new Set(['死门', '惊门', '伤门']);
const QSTAR_GOOD = new Set(['天心', '天辅', '天任', '天禽']);
const QSTAR_BAD = new Set(['天蓬', '天芮', '天柱']);

function clampLevel(n) {
  if (n >= 1.5) return 2;
  if (n <= -1.5) return -2;
  if (n >= 0.5) return 1;
  if (n <= -0.5) return -1;
  return 0;
}

function failChart(key, name, err) {
  return {
    key, name, ok: false, inconclusive: true, level: null, stance: 'unknown',
    headline: `${name}未能起出`, facts: [String(err && err.message ? err.message : err)],
    dims: {}, timing: '', advice: '', source: '', role: 'support',
  };
}

function silentChart(key, name, reason, source) {
  return {
    key, name, ok: false, inconclusive: true, level: null, stance: 'unknown',
    headline: '无结论', facts: [reason], dims: {},
    timing: '', advice: '此盘无依据，不参加投票。', source: source || '', role: 'support',
  };
}

function signal(key, name, level, headline, facts, extra = {}) {
  const dims = extra.dims || {};
  return {
    key, name, ok: level != null, inconclusive: level == null, level, stance: stanceOf(level),
    headline, facts, dims,
    timing: extra.timing || '',
    advice: extra.advice || '',
    source: extra.source || '',
    role: extra.role || 'support',
  };
}

function rolesFor(kind) {
  if (kind === 'process') {
    return {
      qimen: 'primary', daliuren: 'primary', liuyao: 'support', meihua: 'support',
      tarot: 'support', geomancy: 'support', xiaoliuren: 'support', tibet: 'support',
    };
  }
  return {
    liuyao: 'primary', daliuren: 'primary', qimen: 'support', meihua: 'support',
    tarot: 'support', geomancy: 'support', xiaoliuren: 'support', tibet: 'support',
  };
}

function pickYongShen(ys) {
  if (!ys) return null;
  const occs = ys.occurrences || [];
  if (!occs.length) return null;
  const visible = occs.filter((o) => !o.hidden);
  const pool = visible.length ? visible : occs;
  const score = (o) => (o.shi ? 8 : 0) + (o.moving ? 4 : 0) + (o.state && !o.state.yuePo ? 2 : 0) + (o.state && !o.state.xunKong ? 1 : 0);
  return pool.slice().sort((a, b) => score(b) - score(a))[0];
}

function liuyaoJudge(analysis, domainKey) {
  if (!analysis || !analysis.yongshen) return { inconclusive: true, reason: '纳甲分析未给出用神表' };
  const ys = analysis.yongshen[domainKey] || analysis.yongshen['其他'];
  if (!ys) return { inconclusive: true, reason: `用神域「${domainKey}」无映射` };
  const occ = pickYongShen(ys);
  if (!occ || !occ.state) {
    return { inconclusive: true, reason: ys.absent ? '用神不上卦且无伏神可据' : '用神落位缺失' };
  }
  let s = 0;
  const notes = [];
  const ling = occ.state.lingTai;
  if (ling === '旺' || ling === '相') { s += 1; notes.push(`用神${occ.liuQin}${occ.naJia}月令${ling}`); }
  else if (ling === '囚' || ling === '死') { s -= 1; notes.push(`用神${occ.liuQin}${occ.naJia}月令${ling}`); }
  else notes.push(`用神${occ.liuQin}${occ.naJia}月令${ling}`);
  if (occ.state.riRole === '日建生爻' || occ.state.riRole === '日建比和') s += 1;
  if (occ.state.riRole === '日建克爻') s -= 1;
  if (occ.state.xunKong) { s -= 1; notes.push('用神旬空'); }
  if (occ.state.yuePo) { s -= 1; notes.push('用神月破'); }
  if (occ.state.riHe || occ.state.yueHe) { s += 0; notes.push('用神逢合'); }
  if (occ.moving) {
    if (occ.state.huaTouSheng) { s += 1; notes.push('动而回头生'); }
    if (occ.state.huaTouKe) { s -= 1; notes.push('动而回头克'); }
    if (occ.state.huaJin) notes.push('化进神');
    if (occ.state.huaTui) { s -= 1; notes.push('化退神'); }
  }
  const yuan = ys.yuanShen && analysis.byLiuQin[ys.yuanShen];
  const ji = ys.jiShen && analysis.byLiuQin[ys.jiShen];
  const yuanLive = (yuan || []).some((o) => o.state && (o.state.lingTai === '旺' || o.state.lingTai === '相' || o.moving));
  const jiLive = (ji || []).some((o) => o.state && (o.state.lingTai === '旺' || o.state.lingTai === '相') && o.moving);
  if (yuanLive) { s += 1; notes.push(`元神${ys.yuanShen}有气`); }
  if (jiLive) { s -= 1; notes.push(`忌神${ys.jiShen}旺动`); }
  if (analysis.shi && analysis.ying) {
    if (occ.shi) { s += 1; notes.push('用神持世'); }
    const shiWx = analysis.shi.occ.state && analysis.shi.occ.state.wuXing;
    const yongWx = occ.state.wuXing;
    if (shiWx && yongWx && shiWx === yongWx) notes.push('用神与世比和');
  }
  const moving = (analysis.dong || []).length;
  const outcome = clampLevel(s);
  const obstacle = (occ.state.xunKong || occ.state.yuePo || jiLive) ? -1 : (s >= 1 ? 1 : 0);
  const action = occ.moving || moving ? (outcome >= 0 ? 1 : -1) : (outcome >= 1 ? 0 : -1);
  const timing = occ.state.xunKong ? -1 : occ.moving ? 1 : 0;
  return {
    inconclusive: false,
    level: outcome,
    occ, ys, notes,
    dims: { outcome, obstacle, action, timing },
  };
}

function qimenYongPalace(pan, topic) {
  const ps = pan.palaces || [];
  if (topic.domain === '财运') return ps.find((p) => p.door === '生门') || null;
  if (topic.domain === '事业') return ps.find((p) => p.door === '开门') || null;
  if (topic.domain === '感情') return ps.find((p) => p.god === '六合' || p.godShort === '六合') || null;
  if (topic.domain === '疾病') return ps.find((p) => p.star === '天芮') || null;
  if (topic.domain === '失物') return ps.find((p) => p.god === '玄武' || p.godShort === '玄武') || null;
  if (topic.domain === '行人') {
    const shi = pan.siZhu && pan.siZhu.time ? pan.siZhu.time[0] : '';
    return ps.find((p) => p.skyStem === shi || p.earthStem === shi) || ps.find((p) => p.palaceNumber === (pan.zhiShi && pan.zhiShi.palace));
  }
  const zf = pan.zhiFu && pan.zhiFu.palace;
  return ps.find((p) => p.palaceNumber === zf) || null;
}

function qimenJudge(pan, topic) {
  const pal = qimenYongPalace(pan, topic);
  if (!pal) return { inconclusive: true, reason: '用神宫未能定位' };
  let s = 0;
  const notes = [`用神宫${pal.palaceName}${pal.palaceNumber}·${pal.door || '无门'}·${pal.star || '无星'}·${pal.god || ''}`];
  if (JMEN_GOOD.has(pal.door)) s += 1;
  if (JMEN_BAD.has(pal.door)) s -= 1;
  if (QSTAR_GOOD.has(pal.star)) s += 1;
  if (QSTAR_BAD.has(pal.star)) s -= 1;
  const marks = pal.marks || [];
  if (marks.some((m) => String(m).includes('空'))) { s -= 1; notes.push('用神宫空亡'); }
  if (marks.some((m) => String(m).includes('迫'))) { s -= 1; notes.push('门迫'); }
  if (['乙', '丙', '丁'].includes(pal.skyStem) && JMEN_GOOD.has(pal.door)) { s += 1; notes.push('三奇临吉门'); }
  const outcome = clampLevel(s);
  const action = JMEN_GOOD.has(pal.door) ? 1 : JMEN_BAD.has(pal.door) ? -1 : 0;
  const obstacle = marks.length ? -1 : (s < 0 ? -1 : 1);
  const timing = marks.some((m) => String(m).includes('空')) ? -1 : 0;
  return { inconclusive: false, level: outcome, pal, notes, dims: { outcome, obstacle, action, timing } };
}

function daliurenJudge(pan, topic) {
  const base = daLiuRenVerdict(pan);
  if (!base) return { inconclusive: true, reason: '六壬课体未能给出方向' };
  let s = base.score;
  const notes = [`课体${pan.ti}`];
  const qins = (pan.chuan || []).map((c) => c.qin);
  const has = (q) => qins.includes(q);
  if (topic.domain === '事业') {
    if (has('官鬼')) { s += 0.8; notes.push('官鬼入传，占官为用'); }
    if (has('兄弟')) { s -= 0.3; notes.push('兄弟入传，防同僚分权'); }
  } else if (topic.domain === '财运') {
    if (has('妻财')) { s += 0.8; notes.push('妻财入传'); }
    if (has('兄弟')) { s -= 0.8; notes.push('兄弟入传，劫财'); }
    if (has('官鬼')) { s -= 0.3; notes.push('官鬼入传，防耗'); }
  } else if (topic.domain === '感情') {
    if (has('妻财') || has('官鬼')) { s += 0.4; notes.push('财官入传，占婚有着'); }
    if ((pan.chuan || []).some((c) => c.jiang === '六合' || c.jiang === '天后')) { s += 0.6; notes.push('六合天后入传'); }
  } else if (topic.domain === '疾病') {
    if (has('官鬼')) { s -= 0.8; notes.push('官鬼入传，占病为鬼'); }
    if (has('子孙')) { s += 0.8; notes.push('子孙入传，占病为解'); }
  } else if (has('官鬼')) {
    s -= 0.4; notes.push('官鬼入传，事有拘束');
  }
  const outcome = clampLevel(s);
  const last = pan.chuan && pan.chuan[2];
  const timing = last && last.kong ? -1 : 0;
  const obstacle = has('官鬼') && topic.domain !== '事业' ? -1 : (s < 0 ? -1 : 0);
  const action = null; // 课体成败分不能冒充独立行动规则
  return {
    inconclusive: false, level: outcome, notes,
    dims: { outcome, obstacle, action, timing },
    rhythm: base.rhythm, advice: '',
  };
}

function tarotJudge(cards) {
  if (!cards || cards.length < 3) return { inconclusive: true, reason: '塔罗未抽满三张' };
  const w = [0.2, 0.4, 0.4];
  const score = cards.reduce((a, c, i) => a + rwsVal(c.id, c.rev) * w[i], 0);
  const outcome = clampLevel(score);
  const present = rwsVal(cards[1].id, cards[1].rev);
  const future = rwsVal(cards[2].id, cards[2].rev);
  return {
    inconclusive: false,
    level: outcome,
    dims: {
      outcome,
      obstacle: present <= -1 ? -1 : present >= 1 ? 1 : 0,
      action: present >= 1 ? 1 : present <= -1 ? -1 : 0,
      timing: future >= 1 ? 1 : future <= -1 ? -1 : 0,
    },
  };
}

function geomancyContextual(fig, topic) {
  if (!fig) return 0;
  let gn = fig.gn;
  const zh = fig.zh;
  if (zh === '牢狱' && (topic.domain === '疾病' || topic.kind === 'process')) gn = Math.min(1, gn + 2);
  if (zh === '损失' && topic.domain === '感情') gn = Math.min(1, gn + 2);
  if (zh === '少男' && (topic.domain === '事业' || topic.domain === '行人')) gn = Math.min(1, gn + 2);
  if (zh === '道路' && topic.domain === '行人') gn = 1;
  if (zh === '龙尾' && topic.domain === '失物') gn = 0;
  return gn;
}

function geomancyJudge(chart, topic) {
  const qf = chart.houseOf[topic.house];
  if (!qf || !chart.judge) return { inconclusive: true, reason: '地占法官或所问宫缺失' };
  const j = geomancyContextual(chart.judge, topic);
  const q = geomancyContextual(qf, topic);
  const self = geomancyContextual(chart.houseOf[1], topic);
  let score = j * 3 + q * 3 + self + geomancyContextual(chart.witnessR, topic) + geomancyContextual(chart.witnessL, topic);
  if (chart.rubeusFirst) score -= 2;
  const outcome = clampLevel(score / 4);
  const action = chart.judge.move === 'enter' ? 1 : chart.judge.move === 'exit' ? -1 : 0;
  return {
    inconclusive: false,
    level: outcome,
    qf,
    dims: {
      outcome,
      obstacle: q <= -1 ? -1 : 0,
      action,
      timing: chart.judge.speed === '快速' ? 1 : chart.judge.speed === '迟慢' ? -1 : 0,
    },
  };
}

function tibetJudge(oracles, topic, missing) {
  if (missing) return { inconclusive: true, reason: '手稿不载此骰式，不作补辞' };
  if (!oracles.length) return { inconclusive: true, reason: '此骰式无繇辞' };
  const text = oracles.map((o) => o[2]).join('');
  const map = { g: 1, n: 0, b: -1 };
  let s = oracles.reduce((a, o) => a + (map[o[3]] || 0), 0) / oracles.length;
  if (topic.domain === '疾病' && /占病/.test(text)) {
    if (/病.*愈|无病|放心/.test(text)) s += 0.5;
    if (/病.*凶|病危|不宜/.test(text)) s -= 0.5;
  }
  if (topic.domain === '财运' && /经商|财/.test(text)) {
    if (/获利|财自至|成交/.test(text)) s += 0.5;
    if (/经商不成|空手/.test(text)) s -= 0.5;
  }
  if (topic.domain === '感情' && /占妻|娶|妇/.test(text)) {
    if (/妻贤|娶/.test(text) && oracles[0][3] !== 'b') s += 0.3;
  }
  const outcome = clampLevel(s);
  return {
    inconclusive: false,
    level: outcome,
    dims: { outcome, obstacle: outcome <= -1 ? -1 : 0, action: null, timing: null },
  };
}

function geomancyMothers(root) {
  return [0, 1, 2, 3].map(() => [0, 1, 2, 3].map(() => {
    const n = 12 + randomInt(16, root);
    return n % 2 === 1 ? 1 : 2;
  }));
}

function castGeomancyTrng(root, draws) {
  for (let i = 0; i < 64; i += 1) {
    const mothers = geomancyMothers(root);
    draws.attempts.push(mothers);
    const chart = geomancyFromMothers(mothers);
    if (chart) return chart;
  }
  throw new Error('地占：无法生成合法法官');
}

function drawTarot(root) {
  const deck = getDeck('rws');
  const shuffled = shuffle(deck.cards, root);
  return shuffled.slice(0, 3).map((card) => ({
    id: card.id,
    name: card.name,
    rev: card.reversible !== false && randomInt(2, root) === 1,
    upright: card.upright || card.meaning || '',
  }));
}

function castLiuyao(question, at, geo, gender, root, draws) {
  const tosses = [0, 1, 2, 3, 4, 5].map(() => coinToss(root));
  draws.tosses = tosses;
  const cast = castCoins(tosses);
  draws.yaoValues = cast.yaoValues;
  const args = panTimeArgs(at, geo);
  const pan = paipan({
    ...args,
    yaoValues: cast.yaoValues,
    question,
    gender: gender === '女' ? '女' : '男',
  });
  return { tosses, cast, pan };
}

function xiaoliurenJudge(reading, topic) {
  const luck = reading.gong.luck;
  const level = luck === '大吉' ? 2 : luck === '吉' ? 1 : luck === '凶' ? -1 : luck === '大凶' ? -2 : 0;
  let action = reading.verdict && reading.verdict.score >= 1 ? 1 : reading.verdict && reading.verdict.score < 0 ? -1 : 0;
  if (reading.gong.name === '大安') action = -1;
  if (reading.gong.name === '速喜') action = 1;
  return {
    level,
    dims: {
      outcome: level,
      obstacle: level <= -1 ? -1 : 0,
      action,
      timing: reading.gong.name === '速喜' ? 1 : reading.gong.name === '留连' ? -1 : 0,
    },
  };
}

export function runOmenHeCan({ question, at, geo, gender, root, domainOverride } = {}) {
  const q = String(question || '').trim();
  if (q.length < 2) { const err=new Error('请先写下所问之事'); err.field='q'; throw err; }
  const when = at instanceof Date ? new Date(at.getTime()) : new Date(at ?? Date.now());
  if (Number.isNaN(when.getTime())) throw new Error('占问时刻无法识别');
  const place = geo || nowGeoArgs();
  const sex = gender === '女' ? '女' : (cfg.gender === '女' ? '女' : '男');
  const rngRoot = root || globalThis;
  const topic = domainOverride ? { ...domainByName(domainOverride), ...domainOf(q, domainOverride) } : domainOf(q);
  if (topic.compound && topic.auto) { const err=new Error('问题包含多个领域，请先在领域选择器确认主领域，或拆题'); err.field='domain'; throw err; }
  const charts = [];
  const draws = {liuyao:{},tarot:[],geomancy:{attempts:[]},tibet:[]};
  const timing = [];
  const roles = rolesFor(topic.kind);

  try {
    const { tosses, cast, pan } = castLiuyao(q, when, place, sex, rngRoot, draws.liuyao);
    const analysis = analyzeNajia(pan, {
      monthZhi: pan.siZhu.monthGanZhi[1],
      dayZhi: pan.siZhu.dayGanZhi[1],
      sex,
    });
    const judged = liuyaoJudge(analysis, topic.liuyao);
    if (judged.inconclusive) {
      charts.push(silentChart('liuyao', '六爻', judged.reason, '《增删卜易》取用神事实层'));
    } else {
      const moving = (pan.movingPositions || []).join('、') || '无';
      charts.push(signal(
        'liuyao', '六爻', judged.level,
        `${pan.benGua.name}${pan.bianGua ? ' → ' + pan.bianGua.name : '（静卦）'} · 用神${judged.occ.liuQin}`,
        [
          `铜钱 ${tosses.map((t) => t.join('')).join(' ')}`,
          `本卦 ${pan.benGua.name} · 动爻 ${moving}`,
          `用神域 ${topic.domain} · ${judged.notes.join('；')}`,
        ],
        {
          dims: judged.dims,
          timing: pan.movingPositions && pan.movingPositions.length
            ? `动爻在第 ${moving} 爻，应期多看动爻逢值逢合之日。`
            : '静卦，应期多看用神逢值之日。',
          advice: judged.level >= 1 ? '用神有气，可推进，仍须核对动爻。' : '用神受制或落空，宜缓图。',
          source: '《增删卜易》取用神；旺衰月日、动变、元忌、世应',
          role: roles.liuyao,
        },
      ));
      timing.push(`六爻：${charts[charts.length - 1].timing}`);
    }
  } catch (e) { charts.push(failChart('liuyao', '六爻', e)); }

  try {
    const pan = paiQiMen(panTimeArgs(when, place));
    const judged = qimenJudge(pan, topic);
    if (judged.inconclusive) {
      charts.push(silentChart('qimen', '奇门遁甲', judged.reason, '《烟波钓叟歌》'));
    } else {
      charts.push(signal(
        'qimen', '奇门遁甲', judged.level,
        `${pan.dun}${pan.ju}局 · ${judged.notes[0]}`,
        [
          `${pan.dun}${pan.ju}局 · ${pan.jieQi || ''}`,
          `值符 ${pan.zhiFu ? pan.zhiFu.star : '—'} · 值使 ${pan.zhiShi ? pan.zhiShi.door : '—'}`,
          judged.notes.join('；'),
        ],
        {
          dims: judged.dims,
          timing: '奇门以时辰为用，应期多看值使所临之宫与用神旺相之时。',
          advice: judged.level >= 1 ? '用神宫有气，可按吉门方位推进。' : '用神宫受制，宜改时或改方。',
          source: '奇门按事取用神宫，不以满盘吉门计数',
          role: roles.qimen,
        },
      ));
      timing.push(`奇门：${charts[charts.length - 1].timing}`);
    }
  } catch (e) { charts.push(failChart('qimen', '奇门遁甲', e)); }

  try {
    const args = panTimeArgs(when, place);
    const ts = resolvePaipanTime(args);
    const { year, month, day, hour, minute, second, trueSolarTime, lateZiMode, ...geoOnly } = args;
    const mh = meiHuaByTime(when.getTime(), { ...geoOnly, lateZiMode, alreadyApparent: !trueSolarTime });
    const v = judgeMeiHua(mh);
    if (!v) {
      charts.push(silentChart('meihua', '梅花易数', '体用直断未能给出档位', '《梅花易数·体用总诀》'));
    } else {
      const level = v.level;
      charts.push(signal(
        'meihua', '梅花易数', level,
        v.headline || mh.benGua.name,
        [
          `本卦 ${mh.benGua.name} · 变卦 ${mh.bianGua.name}`,
          `动爻第 ${mh.movingPosition} 爻 · 体 ${mh.ti.gua} 用 ${mh.yong.gua}`,
          `时间口径 ${ts.yearGanZhi} ${ts.monthGanZhi} ${ts.dayGanZhi} ${ts.timeGanZhi}`,
        ],
        {
          dims: {
            outcome: level,
            obstacle: level <= -1 ? -1 : 0,
            action: null, // 体用趋势未提供独立行动档位
            timing: mh.movingPosition ? 0 : null,
          },
          timing: v.timing || '梅花应期多看卦气与动爻所属之数。',
          advice: '', // 仅保留趋势与事实，不把趋势复制为行动
          source: '《梅花易数·体用总诀》；judgeMeiHua',
          role: roles.meihua,
        },
      ));
      if (v.timing) timing.push(`梅花：${v.timing}`);
    }
  } catch (e) { charts.push(failChart('meihua', '梅花易数', e)); }

  try {
    const pan = xiaoLiuRenPan(when, place);
    const reading = xiaoLiuRenReading(pan);
    const judged = xiaoliurenJudge(reading, topic);
    charts.push(signal(
      'xiaoliuren', '小六壬', judged.level,
      `落宫 ${reading.gong.name}（${reading.gong.luck}）`,
      [reading.gong.duan, reading.trend],
      {
        dims: judged.dims,
        timing: `小六壬以落宫为断，宜忌：${reading.gong.yi} / ${reading.gong.ji}`,
        advice: reading.verdict.level.d,
        source: '民间通行本《小六壬》掌诀',
        role: roles.xiaoliuren,
      },
    ));
  } catch (e) { charts.push(failChart('xiaoliuren', '小六壬', e)); }

  try {
    const pan = qiKe(when, place);
    const judged = daliurenJudge(pan, topic);
    if (judged.inconclusive) {
      charts.push(silentChart('daliuren', '大六壬', judged.reason, '《大六壬指南》'));
    } else {
      charts.push(signal(
        'daliuren', '大六壬', judged.level,
        `课体 ${pan.ti} · ${judged.notes.join('；')}`,
        [
          `三传 ${pan.chuan.map((c) => ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'][c.z] || '').join(' → ')}`,
          judged.rhythm,
        ],
        {
          dims: judged.dims,
          timing: judged.rhythm,
          advice: judged.advice || '',
          source: '《大六壬指南》课体；官鬼兄弟随问类取义',
          role: roles.daliuren,
        },
      ));
      timing.push(`大六壬：${judged.rhythm}`);
    }
  } catch (e) { charts.push(failChart('daliuren', '大六壬', e)); }

  try {
    const cards = drawTarot(rngRoot);
    draws.tarot = cards.map(c=>({id:c.id,rev:c.rev}));
    const judged = tarotJudge(cards);
    const labels = ['过去', '现在', '未来'];
    charts.push(signal(
      'tarot', '塔罗', judged.level,
      cards.map((c, i) => `${labels[i]} ${c.name}${c.rev ? '（逆）' : ''}`).join(' · '),
      cards.map((c, i) => `${labels[i]}：${c.name}${c.rev ? '逆位' : '正位'}`),
      {
        dims: judged.dims,
        timing: `未来位是「${cards[2].name}」，只提示趋势，不作日期。`,
        advice: '塔罗示当下之势与功课，现在与未来权重大于过去。',
        source: 'RWS 1909 公有领域牌组 + 钦天监倾向表；位次加权 2:4:4',
        role: roles.tarot,
      },
    ));
  } catch (e) { charts.push(failChart('tarot', '塔罗', e)); }

  try {
    const chart = castGeomancyTrng(rngRoot, draws.geomancy);
    const judged = geomancyJudge(chart, topic);
    if (judged.inconclusive) {
      charts.push(silentChart('geomancy', '地占', judged.reason, 'ʿIlm al-raml'));
    } else {
      charts.push(signal(
        'geomancy', '地占', judged.level,
        `法官 ${chart.judge.zh} · 所问宫 ${judged.qf.zh}`,
        [
          `法官 ${chart.judge.la}（${chart.judge.zh}）`,
          `第${topic.house}宫 ${judged.qf.zh}`,
          `证人 ${chart.witnessR.zh} / ${chart.witnessL.zh}`,
          chart.rubeusFirst ? '命宫见 Rubeus，先作警告' : '已按问类校正符义反转',
        ],
        {
          dims: judged.dims,
          timing: `地占看法官动静：${chart.judge.speed || '—'}`,
          advice: chart.judge.mean || '',
          source: 'ʿIlm al-raml / Greer 通行属性表；问类反转见符义 mean',
          role: roles.geomancy,
        },
      ));
    }
  } catch (e) { charts.push(failChart('geomancy', '地占', e)); }

  try {
    const dice = [1 + randomInt(4, rngRoot), 1 + randomInt(4, rngRoot), 1 + randomInt(4, rngRoot)];
    draws.tibet = dice;
    const face = dice.join('-');
    const missing = DICE_MISSING.includes(face);
    const oracles = DICE_ORACLES.filter((o) => o[0] === face);
    const judged = tibetJudge(oracles, topic, missing);
    if (judged.inconclusive) {
      charts.push(silentChart('tibet', '藏占', `${face}：${judged.reason}`, '敦煌 IOL Tib J 740'));
    } else {
      charts.push(signal(
        'tibet', '藏占', judged.level,
        `骰式 ${face}`,
        oracles.map((o) => o[2]),
        {
          dims: judged.dims,
          timing: '',
          advice: judged.level >= 1 ? '繇辞偏吉，仍须对照他盘。' : '繇辞偏滞或平，宜谨慎。',
          source: '敦煌 IOL Tib J 740 自译繇辞；按问类摘句',
          role: roles.tibet,
        },
      ));
    }
  } catch (e) { charts.push(failChart('tibet', '藏占', e)); }

  charts.forEach((c) => { if (!c.role) c.role = roles[c.key] || 'support'; });
  const weights = OMEN_WEIGHTS[topic.kind] || OMEN_WEIGHTS.mixed;
  const synthesis = synthesize(charts, { weights, dimensions: OMEN_DIMS, clusters: OMEN_CLUSTERS });
  const result = {
    mode: 'omen',
    ruleVersion: RULE_VERSION,
    input: {
      question: q,
      at: when.toISOString(),
      local: `${when.getFullYear()}-${when.getMonth() + 1}-${when.getDate()} ${when.getHours()}:${String(when.getMinutes()).padStart(2, '0')}`,
      place: place.place || place.city || '',
      gender: sex,
      geo: {city: place.city || '', place: place.place || '', longitude: place.longitude ?? place.lonEast ?? null, latitude: place.latitude ?? place.lat ?? null},
      timeBasis: {trueSolarTime: panTimeArgs(when, place).trueSolarTime, lateZiMode: panTimeArgs(when, place).lateZiMode},
      intentLimits: {domains: topic.domains, compound: topic.compound, option: topic.option, note: topic.note},
      domain: topic.domain,
      domainId: topic.id,
      intentPhrase: topic.phrase || '',
      intentKind: topic.kind,
    },
    trng: trngSource(rngRoot),
    draws,
    charts,
    synthesis,
    roles,
    warnings: [],
    timing,
    advice: [],
  };
  result.reading = buildReading(result);
  if (synthesis.disagreements.count) {
    result.warnings.push('各盘方向未齐，综合断语按主辅与维度解释根因，不把相关盘重复计票。');
  }
  const silent = charts.filter((c) => c.inconclusive);
  if (silent.length) result.warnings.push(`${silent.map((c) => c.name).join('、')} 无结论，已排除出投票。`);
  if (topic.option || topic.compound) result.warnings.push(topic.note);
  if (topic.option) charts.forEach(c => { c.advice=''; });
  result.advice = topic.option ? [topic.note] : [result.reading.action];
  if (!topic.option) charts.filter((c) => c.advice && !c.inconclusive).forEach((c) => result.advice.push(`${c.name}：${c.advice}`));
  return result;
}
