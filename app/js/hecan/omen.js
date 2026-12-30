// hecan/omen.js — 一事一占多盘和参
// 职责：锁定同一占问时刻，并行调用六爻 / 奇门 / 梅花 / 小六壬 / 大六壬 / 塔罗 / 地占 / 藏占。
// 底本：时间盘走既有内核与视图出口；随机盘只通过 hecan/trng.js 取数，再交给既有装卦/符盘规则。
// 对外：OMEN_WEIGHTS / domainOf / runOmenHeCan。
// 副作用：读取当前观测地与配置；随机盘消耗 TRNG。

import {
  meiHuaByTime, paiQiMen, resolvePaipanTime, paipan, castCoins, analyzeNajia, getDeck,
} from '../../vendor/liuyao-core.js?v=138';
import { judgeMeiHua, judgeQiMen } from '../verdicts.js?v=138';
import { nowGeoArgs, panTimeArgs, cfg } from '../state.js?v=138';
import { xiaoLiuRenPan, xiaoLiuRenReading } from '../xiaoliurenview.js?v=138';
import { qiKe, daLiuRenVerdict } from '../daliurenview.js?v=138';
import { geomancyFromMothers } from '../geomancyview.js?v=138';
import { DICE_ORACLES, DICE_MISSING } from '../tibetdata_dice.js?v=138';
import { RWS_VAL, rwsVal } from '../tarotval_rws.js?v=138';
import { isLevel, stanceOf, synthesize } from './consensus.js?v=138';
import { coinToss, randomInt, shuffle, trngSource } from './trng.js?v=138';

export const OMEN_WEIGHTS = {
  liuyao: 0.22, qimen: 0.18, meihua: 0.14, daliuren: 0.14,
  tarot: 0.12, xiaoliuren: 0.08, geomancy: 0.07, tibet: 0.05,
};

export const OMEN_DIMS = [
  { id: 'trend', name: '吉凶趋势' },
  { id: 'action', name: '宜动宜守' },
];

export const DOMAIN_RULES = Object.freeze([
  { re: /到账|财运|求财|这笔款|款项|工资|加薪|收入|投资|生意|买卖|赚钱|亏钱|回款|货款|奖金|理财|房价|租金/, domain: '财运', house: 2 },
  { re: /工作|事业|升职|求职|跳槽|面试|考试|官职|职位|岗位|录取|录用|调岗|调动|创业/, domain: '事业', house: 10 },
  { re: /感情|恋爱|婚姻|结婚|分手|复合|相亲|男友|女友|男朋友|女朋友|配偶|表白|离婚|求婚/, domain: '感情', house: 7 },
  { re: /身体健康|身体|生病|疾病|看病|病情|康复|手术|医院|健康|复查|失眠/, domain: '疾病', house: 6 },
  { re: /行人|出行|远行|出差|旅行|搬家|回来|归来|路上/, domain: '行人', house: 9 },
  { re: /失物|丢失|丢了|寻找失物|东西找不到/, domain: '失物', house: 2 },
  { re: /$^/, domain: '其他', house: 1 },
]);

export function domainOf(question, override) {
  const q = String(question || '');
  const hits = DOMAIN_RULES.flatMap((r) => {
    const match = q.match(r.re);
    return match && r.domain !== '其他' ? [{ rule: r, size: match[0].length }] : [];
  }).sort((a,b) => b.size - a.size);
  const manual = DOMAIN_RULES.find((r) => override === r.domain);
  if (override && !manual) throw new Error('所选问事领域无效');
  const rule = manual || (hits[0] && hits[0].rule) || DOMAIN_RULES.at(-1);
  const choice = /接受|拒绝|同意|不接受|不去|放弃/.test(q);
  return { ...rule, matched: hits.map((h) => h.rule.domain), needsConfirmation: !manual && (hits.length > 1 || /[；;].+|[，,].*(?:是否|能否|要不要|还要|会不会)/.test(q)), choice, manual: !!manual };
}

function clampLevel(n) {
  if (!Number.isFinite(n)) return null;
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
    dims: {}, timing: '', advice: '', source: '',
  };
}

function signal(key, name, level, headline, facts, extra = {}) {
  const valid = isLevel(level);
  const dims = valid ? { trend: level, action: isLevel(extra.action) ? extra.action : null } : {};
  return {
    key, name, ok: valid, inconclusive: !valid, level: valid ? level : null, stance: stanceOf(level),
    headline, facts, dims,
    timing: extra.timing || '',
    advice: extra.advice || '',
    source: extra.source || '',
  };
}

export function liuyaoLevel(analysis, domain) {
  const ys = analysis && analysis.yongshen && analysis.yongshen[domain];
  if (!ys || ys.absent) return null;
  const occ = (ys.occurrences || [])[0];
  if (!occ || !occ.state || !['旺','相','休','囚','死'].includes(occ.state.lingTai)) return null;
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
  if (!cards.length || cards.some(c=>!Object.hasOwn(RWS_VAL,c.id))) return null;
  const score = cards.reduce((a, c) => a + rwsVal(c.id, c.rev), 0) / cards.length;
  return clampLevel(score);
}

export function xiaoLiuRenLevel(luck) {
  const levels = { 大吉:2, 吉:1, 平:0, 凶:-1, 大凶:-2 };
  return Object.hasOwn(levels,luck) ? levels[luck] : null;
}

function tibetLevel(oracles) {
  if (!oracles.length || oracles.some((o) => !['g','n','b'].includes(o[3]))) return null;
  const map = { g: 1, n: 0, b: -1 };
  const s = oracles.reduce((a, o) => a + map[o[3]], 0) / oracles.length;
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

export function runOmenHeCan({ question, at, geo, gender, root, domain } = {}) {
  const q = String(question || '').trim();
  if (q.length < 2) throw new Error('请先写下所问之事');
  const when = at instanceof Date ? at : new Date(at || Date.now());
  if (Number.isNaN(when.getTime())) throw new Error('占问时刻无法识别');
  const place = geo || nowGeoArgs();
  const sex = gender === '女' || gender === '男' ? gender : (cfg.gender === '女' ? '女' : '男');
  const rngRoot = root || globalThis;
  const topic = domainOf(q, domain);
  if (topic.needsConfirmation) throw new Error('问题涉及多个目标，请拆题，或明确选择本次主问领域后再起盘');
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
    const level = liuyaoLevel(analysis, topic.domain);
    const yong = analysis?.yongshen?.[topic.domain]?.occurrences?.[0];
    const moving = (pan.movingPositions || []).join('、') || '无';
    charts.push(signal(
      'liuyao', '六爻', level,
      `${pan.benGua.name}${pan.bianGua ? ' → ' + pan.bianGua.name : '（静卦）'}`,
      [
        `铜钱 ${tosses.map((t) => t.join('')).join(' ')}`,
        `本卦 ${pan.benGua.name} · 动爻 ${moving}`,
        `用神域 ${topic.domain}`,
        yong?.state ? ['所取用神', yong.liuQin, yong.naJia, '月令 '+yong.state.lingTai, yong.state.xunKong?'旬空':'', yong.state.yuePo?'月破':'', yong.shi?'持世':''].filter(Boolean).join(' · ') : '用神落位缺失',
      ],
      {
        timing: level == null ? '' : pan.movingPositions && pan.movingPositions.length
          ? `动爻在第 ${moving} 爻，应期多看动爻逢值逢合之日。`
          : '静卦，应期多看用神逢值之日。',
        advice: level == null ? '用神依据缺失，不作判断。' : '档位依已取用神的月令、月破、旬空与持世规则计算；详看原始用神。无具体依据不称受制或落空。',
        source: '《增删卜易》取用神事实层；装卦 paipan',
        action: null,
      },
    ));
    if (charts[charts.length - 1].timing) timing.push(`六爻：${charts[charts.length - 1].timing}`);
  } catch (e) { charts.push(failChart('liuyao', '六爻', e)); }

  try {
    const pan = paiQiMen(panTimeArgs(when, place));
    const v = judgeQiMen(pan);
    const level = v ? v.level : null;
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
        action: null,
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
    const level = v ? v.level : null;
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
        action: null,
      },
    ));
    if (v && v.timing) timing.push(`梅花：${v.timing}`);
  } catch (e) { charts.push(failChart('meihua', '梅花易数', e)); }

  try {
    const pan = xiaoLiuRenPan(when, place);
    const reading = xiaoLiuRenReading(pan);
    const luck = reading.gong.luck;
    const level = xiaoLiuRenLevel(luck);
    charts.push(signal(
      'xiaoliuren', '小六壬', level,
      `落宫 ${reading.gong.name}（${luck}）`,
      [reading.gong.duan, reading.trend],
      {
        timing: `小六壬以落宫为断，宜忌：${reading.gong.yi} / ${reading.gong.ji}`,
        advice: reading.verdict.level.d,
        source: '民间通行本《小六壬》掌诀',
        action: null,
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
        action: null,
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
        action: null,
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
        action: null,
      },
    ));
  } catch (e) { charts.push(failChart('geomancy', '地占', e)); }

  try {
    const dice = [1 + randomInt(4, rngRoot), 1 + randomInt(4, rngRoot), 1 + randomInt(4, rngRoot)];
    const face = dice.join('-');
    const missing = DICE_MISSING.includes(face);
    const oracles = DICE_ORACLES.filter((o) => o[0] === face);
    const level = missing ? null : tibetLevel(oracles);
    charts.push(signal(
      'tibet', '藏占', level,
      missing ? `骰式 ${face} 手稿不载` : `骰式 ${face}`,
      missing
        ? [`${face} 在 IOL Tib J 740 不载，不作补辞。`]
        : oracles.map((o) => o[2]),
      {
        timing: '藏占以繇辞为断，不另起日期。',
        advice: missing ? '此式无繇，宜另占或改用他盘。' : (level >= 1 ? '繇辞偏吉，仍须对照他盘。' : '繇辞偏滞或平，宜谨慎。'),
        source: '敦煌 IOL Tib J 740 自译繇辞',
        action: null,
      },
    ));
  } catch (e) { charts.push(failChart('tibet', '藏占', e)); }

  const synthesis = synthesize(charts, { weights: OMEN_WEIGHTS, dimensions: OMEN_DIMS });
  const warnings = [];
  if (topic.choice) warnings.push('本规则只描述所问事项的倾向，不能区分接受、拒绝等互斥选项，也不能代你做决定。');
  if (synthesis.disagreements.count) {
    warnings.push(`冲突预警：${synthesis.disagreements.count} 对盘方向相反，不可强行合成一个吉凶。`);
  }
  if (synthesis.consensus.stance === 'unknown') {
    warnings.push('各盘未形成多数共识，宜把对照表交给自己或外部模型逐盘看。');
  }
  charts.filter((c) => c.ok && c.advice).forEach((c) => advice.push(`${c.name}：${c.advice}`));

  return {
    mode: 'omen',
    input: {
      question: q,
      at: when.toISOString(),
      local: `${when.getFullYear()}-${when.getMonth() + 1}-${when.getDate()} ${when.getHours()}:${String(when.getMinutes()).padStart(2, '0')}`,
      place: place.place || place.city || '',
      longitude: place.longitude ?? place.lonEast ?? null, latitude: place.latitude ?? place.lat ?? null,
      topicConfirmed: topic.manual, optionPolarityUnsupported: topic.choice,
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
