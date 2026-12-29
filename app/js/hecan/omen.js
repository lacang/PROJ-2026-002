// hecan/omen.js — 一事一占多盘和参
// 职责：锁定同一占问时刻，并行调用六爻 / 奇门 / 梅花 / 小六壬 / 大六壬 / 塔罗 / 地占 / 藏占。
// 底本：时间盘走既有内核与视图出口；随机盘只通过 hecan/trng.js 取数，再交给既有装卦/符盘规则。
// 对外：OMEN_WEIGHTS / domainOf / runOmenHeCan。
// 副作用：读取当前观测地与配置；随机盘消耗 TRNG。

import {
  meiHuaByTime, paiQiMen, resolvePaipanTime, paipan, castCoins, analyzeNajia, getDeck,
} from '../../vendor/liuyao-core.js?v=137';
import { judgeMeiHua, judgeQiMen } from '../verdicts.js?v=137';
import { nowGeoArgs, panTimeArgs, cfg } from '../state.js?v=137';
import { xiaoLiuRenPan, xiaoLiuRenReading } from '../xiaoliurenview.js?v=137';
import { qiKe, daLiuRenVerdict } from '../daliurenview.js?v=137';
import { geomancyFromMothers } from '../geomancyview.js?v=137';
import { DICE_ORACLES, DICE_MISSING } from '../tibetdata_dice.js?v=137';
import { rwsVal } from '../tarotval_rws.js?v=137';
import { stanceOf, synthesize } from './consensus.js?v=137';
import { coinToss, randomInt, shuffle, trngSource } from './trng.js?v=137';

export const OMEN_WEIGHTS = {
  liuyao: 0.22, qimen: 0.18, meihua: 0.14, daliuren: 0.14,
  tarot: 0.12, xiaoliuren: 0.08, geomancy: 0.07, tibet: 0.05,
};

export const OMEN_DIMS = [
  { id: 'trend', name: '吉凶趋势' },
  { id: 'action', name: '宜动宜守' },
];

const DOMAIN_RULES = [
  { re: /财|钱|款|投资|生意|买卖/, domain: '财运', house: 2 },
  { re: /工作|事业|官|职|升|考/, domain: '事业', house: 10 },
  { re: /情|婚|恋|他|她|复合/, domain: '感情', house: 7 },
  { re: /病|健康|身体|医/, domain: '疾病', house: 6 },
  { re: /行人|出行|远行|归/, domain: '行人', house: 9 },
  { re: /失物|寻/, domain: '失物', house: 2 },
];

export function domainOf(question) {
  const q = String(question || '');
  for (const r of DOMAIN_RULES) if (r.re.test(q)) return r;
  return { domain: '其他', house: 1 };
}

function clampLevel(n) {
  if (n >= 1.5) return 2;
  if (n <= -1.5) return -2;
  if (n >= 0.5) return 1;
  if (n <= -0.5) return -1;
  return 0;
}

function failChart(key, name, err) {
  return {
    key, name, ok: false, level: null, stance: 'unknown',
    headline: `${name}未能起出`, facts: [String(err && err.message ? err.message : err)],
    dims: {}, timing: '', advice: '', source: '',
  };
}

function signal(key, name, level, headline, facts, extra = {}) {
  const dims = { trend: level, action: extra.action != null ? extra.action : level };
  return {
    key, name, ok: level != null, level, stance: stanceOf(level),
    headline, facts, dims,
    timing: extra.timing || '',
    advice: extra.advice || '',
    source: extra.source || '',
  };
}

function liuyaoLevel(analysis) {
  const ys = analysis && analysis.yongShen;
  if (!ys) return 0;
  if (ys.absent) return -1;
  const occ = (ys.occurrences || [])[0];
  if (!occ || !occ.state) return 0;
  let s = 0;
  const ling = occ.state.lingTai;
  if (ling === '旺' || ling === '相') s += 1;
  if (ling === '囚' || ling === '死') s -= 1;
  if (occ.state.xunKong || occ.state.yuePo) s -= 1;
  if (occ.moving) s += 0;
  if (occ.shi) s += 1;
  return clampLevel(s);
}

function tarotLevel(cards) {
  const score = cards.reduce((a, c) => a + rwsVal(c.id, c.rev), 0) / cards.length;
  return clampLevel(score);
}

function tibetLevel(oracles) {
  if (!oracles.length) return 0;
  const map = { g: 1, n: 0, b: -1 };
  const s = oracles.reduce((a, o) => a + (map[o[3]] || 0), 0) / oracles.length;
  return clampLevel(s);
}

function geomancyMothers(root) {
  return [0, 1, 2, 3].map(() => [0, 1, 2, 3].map(() => {
    const n = 12 + randomInt(16, root);
    return n % 2 === 1 ? 1 : 2;
  }));
}

function castGeomancyTrng(root) {
  for (let i = 0; i < 64; i += 1) {
    const chart = geomancyFromMothers(geomancyMothers(root));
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

function castLiuyao(question, at, geo, gender, root) {
  const tosses = [0, 1, 2, 3, 4, 5].map(() => coinToss(root));
  const cast = castCoins(tosses);
  const args = panTimeArgs(at, geo);
  const pan = paipan({
    ...args,
    yaoValues: cast.yaoValues,
    question,
    gender: gender === '女' ? '女' : '男',
  });
  return { tosses, cast, pan };
}

export function runOmenHeCan({ question, at, geo, gender, root } = {}) {
  const q = String(question || '').trim();
  if (q.length < 2) throw new Error('请先写下所问之事');
  const when = at instanceof Date ? at : new Date(at || Date.now());
  if (Number.isNaN(when.getTime())) throw new Error('占问时刻无法识别');
  const place = geo || nowGeoArgs();
  const sex = gender === '女' ? '女' : (cfg.gender === '女' ? '女' : '男');
  const rngRoot = root || globalThis;
  const topic = domainOf(q);
  const charts = [];
  const timing = [];
  const advice = [];

  try {
    const { tosses, cast, pan } = castLiuyao(q, when, place, sex, rngRoot);
    const analysis = analyzeNajia(pan, {
      monthZhi: pan.siZhu.monthGanZhi[1],
      dayZhi: pan.siZhu.dayGanZhi[1],
      sex,
    });
    const level = liuyaoLevel(analysis);
    const moving = (pan.movingPositions || []).join('、') || '无';
    charts.push(signal(
      'liuyao', '六爻', level,
      `${pan.benGua.name}${pan.bianGua ? ' → ' + pan.bianGua.name : '（静卦）'}`,
      [
        `铜钱 ${tosses.map((t) => t.join('')).join(' ')}`,
        `本卦 ${pan.benGua.name} · 动爻 ${moving}`,
        `用神域 ${topic.domain}`,
      ],
      {
        timing: pan.movingPositions && pan.movingPositions.length
          ? `动爻在第 ${moving} 爻，应期多看动爻逢值逢合之日。`
          : '静卦，应期多看用神逢值之日。',
        advice: level >= 1 ? '用神有气，可推进，仍须核对动爻。' : '用神受制或落空，宜缓图。',
        source: '《增删卜易》取用神事实层；装卦 paipan',
        action: level,
      },
    ));
    timing.push(`六爻：${charts[charts.length - 1].timing}`);
  } catch (e) { charts.push(failChart('liuyao', '六爻', e)); }

  try {
    const pan = paiQiMen(panTimeArgs(when, place));
    const v = judgeQiMen(pan);
    const level = v ? v.level : 0;
    charts.push(signal(
      'qimen', '奇门遁甲', level,
      v ? v.headline : `${pan.dun}${pan.ju}局`,
      [
        `${pan.dun}${pan.ju}局 · ${pan.jieQi || ''}`,
        `值符 ${pan.zhiFu ? pan.zhiFu.star : '—'} · 值使 ${pan.zhiShi ? pan.zhiShi.door : '—'}`,
      ],
      {
        timing: '奇门以时辰为用，应期多看值使所临之宫与用神旺相之时。',
        advice: v ? v.takeaway : '',
        source: '《烟波钓叟歌》；judgeQiMen',
        action: level,
      },
    ));
    if (v && v.timing) timing.push(`奇门：${v.timing}`);
  } catch (e) { charts.push(failChart('qimen', '奇门遁甲', e)); }

  try {
    const args = panTimeArgs(when, place);
    const ts = resolvePaipanTime(args);
    const { year, month, day, hour, minute, second, trueSolarTime, lateZiMode, ...geoOnly } = args;
    const mh = meiHuaByTime(when.getTime(), { ...geoOnly, lateZiMode, alreadyApparent: !trueSolarTime });
    const v = judgeMeiHua(mh);
    const level = v ? v.level : 0;
    charts.push(signal(
      'meihua', '梅花易数', level,
      v ? v.headline : mh.benGua.name,
      [
        `本卦 ${mh.benGua.name} · 变卦 ${mh.bianGua.name}`,
        `动爻第 ${mh.movingPosition} 爻 · 体 ${mh.ti.gua} 用 ${mh.yong.gua}`,
        `时间口径 ${ts.yearGanZhi} ${ts.monthGanZhi} ${ts.dayGanZhi} ${ts.timeGanZhi}`,
      ],
      {
        timing: v && v.timing ? v.timing : '梅花应期多看卦气与动爻所属之数。',
        advice: v ? v.takeaway : '',
        source: '《梅花易数·体用总诀》；judgeMeiHua',
        action: level,
      },
    ));
    if (v && v.timing) timing.push(`梅花：${v.timing}`);
  } catch (e) { charts.push(failChart('meihua', '梅花易数', e)); }

  try {
    const pan = xiaoLiuRenPan(when, place);
    const reading = xiaoLiuRenReading(pan);
    const luck = reading.gong.luck;
    const level = luck === '大吉' ? 2 : luck === '吉' ? 1 : luck === '凶' ? -1 : luck === '大凶' ? -2 : 0;
    charts.push(signal(
      'xiaoliuren', '小六壬', level,
      `落宫 ${reading.gong.name}（${luck}）`,
      [reading.gong.duan, reading.trend],
      {
        timing: `小六壬以落宫为断，宜忌：${reading.gong.yi} / ${reading.gong.ji}`,
        advice: reading.verdict.level.d,
        source: '民间通行本《小六壬》掌诀',
        action: reading.verdict.score >= 1 ? 1 : reading.verdict.score < 0 ? -1 : 0,
      },
    ));
  } catch (e) { charts.push(failChart('xiaoliuren', '小六壬', e)); }

  try {
    const pan = qiKe(when, place);
    const v = daLiuRenVerdict(pan);
    const score = v.score;
    const level = clampLevel(score);
    charts.push(signal(
      'daliuren', '大六壬', level,
      `课体 ${pan.ti} · ${v.level.k}`,
      [
        `三传 ${pan.chuan.map((c) => ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'][c.z] || '').join(' → ')}`,
        v.rhythm,
      ],
      {
        timing: v.rhythm,
        advice: v.level.d,
        source: '《大六壬指南》课体',
        action: level,
      },
    ));
    timing.push(`大六壬：${v.rhythm}`);
  } catch (e) { charts.push(failChart('daliuren', '大六壬', e)); }

  try {
    const cards = drawTarot(rngRoot);
    const level = tarotLevel(cards);
    const labels = ['过去', '现在', '未来'];
    charts.push(signal(
      'tarot', '塔罗', level,
      cards.map((c, i) => `${labels[i]} ${c.name}${c.rev ? '（逆）' : ''}`).join(' · '),
      cards.map((c, i) => `${labels[i]}：${c.name}${c.rev ? '逆位' : '正位'}`),
      {
        timing: `未来位是「${cards[2].name}」，只提示趋势，不作日期。`,
        advice: '塔罗示当下之势与功课，取舍由人。',
        source: 'RWS 1909 公有领域牌组 + 钦天监倾向表',
        action: level,
      },
    ));
  } catch (e) { charts.push(failChart('tarot', '塔罗', e)); }

  try {
    const chart = castGeomancyTrng(rngRoot);
    const qf = chart.houseOf[topic.house];
    const score = chart.judge.gn * 3 + qf.gn * 3 + chart.houseOf[1].gn + chart.witnessR.gn + chart.witnessL.gn;
    const level = clampLevel(score / 4);
    charts.push(signal(
      'geomancy', '地占', level,
      `法官 ${chart.judge.zh} · 所问宫 ${qf.zh}`,
      [
        `法官 ${chart.judge.la}（${chart.judge.zh}）`,
        `第${topic.house}宫 ${qf.zh}`,
        `证人 ${chart.witnessR.zh} / ${chart.witnessL.zh}`,
      ],
      {
        timing: `地占看法官动静：${chart.judge.speed || '—'}`,
        advice: chart.judge.mean || '',
        source: 'ʿIlm al-raml / Greer 通行属性表',
        action: level,
      },
    ));
  } catch (e) { charts.push(failChart('geomancy', '地占', e)); }

  try {
    const dice = [1 + randomInt(4, rngRoot), 1 + randomInt(4, rngRoot), 1 + randomInt(4, rngRoot)];
    const face = dice.join('-');
    const missing = DICE_MISSING.includes(face);
    const oracles = DICE_ORACLES.filter((o) => o[0] === face);
    const level = missing ? 0 : tibetLevel(oracles);
    charts.push(signal(
      'tibet', '藏占', missing ? 0 : level,
      missing ? `骰式 ${face} 手稿不载` : `骰式 ${face}`,
      missing
        ? [`${face} 在 IOL Tib J 740 不载，不作补辞。`]
        : oracles.map((o) => o[2]),
      {
        timing: '藏占以繇辞为断，不另起日期。',
        advice: missing ? '此式无繇，宜另占或改用他盘。' : (level >= 1 ? '繇辞偏吉，仍须对照他盘。' : '繇辞偏滞或平，宜谨慎。'),
        source: '敦煌 IOL Tib J 740 自译繇辞',
        action: missing ? 0 : level,
      },
    ));
  } catch (e) { charts.push(failChart('tibet', '藏占', e)); }

  const synthesis = synthesize(charts, { weights: OMEN_WEIGHTS, dimensions: OMEN_DIMS });
  const warnings = [];
  if (synthesis.disagreements.count) {
    warnings.push(`冲突预警：${synthesis.disagreements.count} 对盘方向相反，不可强行合成一个吉凶。`);
  }
  if (synthesis.consensus.stance === 'unknown') {
    warnings.push('各盘未形成多数共识，宜把对照表交给自己或外部模型逐盘看。');
  }
  charts.filter((c) => c.advice).forEach((c) => advice.push(`${c.name}：${c.advice}`));

  return {
    mode: 'omen',
    input: {
      question: q,
      at: when.toISOString(),
      local: `${when.getFullYear()}-${when.getMonth() + 1}-${when.getDate()} ${when.getHours()}:${String(when.getMinutes()).padStart(2, '0')}`,
      place: place.place || place.city || '',
      gender: sex,
      domain: topic.domain,
    },
    trng: trngSource(rngRoot),
    charts,
    synthesis,
    warnings,
    timing,
    advice,
  };
}
