// hecan/reading.js — 综合断语与分歧根因
// 职责：把已经算好的多维加权、主辅盘角色、共识分歧收成一段可读的中文断语。
// 底本：各盘自己的事实与档位；本文件只做对照修辞，不改盘、不补吉凶。
// 对外：buildReading。
// 副作用：无。

import { LEVEL_ZH, STANCE_ZH, isVoting, stanceOf, uniqueSignals } from './consensus.js?v=139';

function nameOf(charts, key) {
  const c = (charts || []).find((x) => x.key === key);
  return c ? c.name : key;
}

function dimLabel(dimPack, id) {
  const w = dimPack && dimPack[id];
  if (!w || !w.ok) return '—';
  return w.label;
}

function primaryCharts(charts, roles) {
  return (charts || []).filter((c) => isVoting(c) && roles && roles[c.key] === 'primary');
}

function supportCharts(charts, roles) {
  return (charts || []).filter((c) => isVoting(c) && roles && roles[c.key] === 'support');
}

/**
 * 分歧根因：按主辅、时间簇、过程/结果来归类，而不是罗列 N×N 盘对。
 */
export function diagnoseDivergence(result) {
  const charts = uniqueSignals(result.charts);
  const roles = result.roles || {};
  const cards = [];
  const voting = charts.filter(isVoting);
  const silent = charts.filter((c) => !isVoting(c));

  if (silent.length) {
    cards.push({
      kind: 'silent',
      title: '有盘未发言',
      text: `${silent.map((c) => c.name).join('、')} 因缺依据或未能起出，记为无结论，不参加投票与加权。`,
    });
  }

  const prim = primaryCharts(charts, roles);
  const supp = supportCharts(charts, roles);
  if (prim.length && supp.length) {
    const pStance = stanceOf(Math.round(prim.reduce((a, c) => a + c.level, 0) / prim.length));
    const sStance = stanceOf(Math.round(supp.reduce((a, c) => a + c.level, 0) / supp.length));
    if (pStance !== 'unknown' && sStance !== 'unknown' && pStance !== sStance && pStance !== 'flat' && sStance !== 'flat') {
      cards.push({
        kind: 'role',
        title: '主盘与辅盘不同向',
        text: `主盘（${prim.map((c) => c.name).join('、')}）偏${STANCE_ZH[pStance]}，辅盘（${supp.map((c) => c.name).join('、')}）偏${STANCE_ZH[sStance]}。主盘看此事能不能成，辅盘多看过程顺滞，二者不必强行抹平。`,
      });
    }
  }

  const timeKeys = ['qimen', 'meihua', 'daliuren', 'xiaoliuren'];
  const time = voting.filter((c) => timeKeys.includes(c.key));
  const rand = voting.filter((c) => !timeKeys.includes(c.key) && result.mode === 'omen');
  if (time.length >= 2 && rand.length) {
    const t = stanceOf(Math.round(time.reduce((a, c) => a + c.level, 0) / time.length));
    const r = stanceOf(Math.round(rand.reduce((a, c) => a + c.level, 0) / rand.length));
    if (t !== r && t !== 'flat' && r !== 'flat' && t !== 'unknown' && r !== 'unknown') {
      cards.push({
        kind: 'cluster',
        title: '时间盘与抽选盘不同簇',
        text: `奇门、梅花、六壬等同锁一个时刻，彼此相关，已合并计权。它们整体偏${STANCE_ZH[t]}，而六爻、塔罗等抽选盘偏${STANCE_ZH[r]}。这是两类证据，不是八张独立反对票。`,
      });
    }
  }

  const dims = result.synthesis && result.synthesis.dimensions;
  if (dims && dims.outcome && dims.action && dims.outcome.ok && dims.action.ok) {
    if (dims.outcome.stance === 'yes' && dims.action.stance === 'no') {
      cards.push({
        kind: 'dimension',
        title: '能成，但眼下不宜强推',
        text: '最终成败偏顺，宜动宜守却偏守。多半是时机未到或过程有阻，不是结果本身无望。',
      });
    } else if (dims.outcome.stance === 'no' && dims.action.stance === 'yes') {
      cards.push({
        kind: 'dimension',
        title: '宜动，但结果仍紧',
        text: '盘面鼓励行动，最终成败却偏阻。宜小步试探，不宜一次押上。',
      });
    }
  }

  if (result.mode === 'natal' && dims && dims.innate && dims.luck && dims.innate.ok && dims.luck.ok) {
    if (dims.innate.stance !== dims.luck.stance && dims.innate.stance !== 'flat' && dims.luck.stance !== 'flat'
      && dims.innate.stance !== 'unknown' && dims.luck.stance !== 'unknown') {
      cards.push({
        kind: 'luck',
        title: '先天与当下运势不同向',
        text: `先天格局偏${STANCE_ZH[dims.innate.stance]}，当下及近年运势偏${STANCE_ZH[dims.luck.stance]}。格局是底色，行运是这一步的天气，须分开看。`,
      });
    }
  }

  const pairs = (result.synthesis && result.synthesis.disagreements && result.synthesis.disagreements.pairs) || [];
  if (!cards.length && pairs.length) {
    cards.push({
      kind: 'split',
      title: '方向未齐',
      text: `有效盘未形成一边倒。主要对立在 ${pairs.slice(0, 2).map((p) => `${p.a}与${p.b}`).join('、')}。宜回到主盘原局，不宜只取加权分。`,
    });
  }
  if (!cards.length && voting.length >= 2) {
    cards.push({
      kind: 'align',
      title: '未见方向对打',
      text: '有效盘没有出现顺与阻正面相撞。仍须分维度看阻碍与应期，不可把「平」当成已经问完。',
    });
  }
  if (voting.length < 2) cards.push({kind:'insufficient',title:'有效盘不足',text:'少于两盘，不作多盘共识或综合倾向。'});
  return cards;
}

function actionLine(result) {
  const limits = result.input && result.input.intentLimits;
  if (limits && limits.option) return limits.note;
  if (!result.synthesis?.weighted?.ok) return '有效盘不足，不作综合行动建议。';
  const dims = result.synthesis && result.synthesis.dimensions;
  if (result.mode === 'omen') {
    const act = dims && dims.action;
    const time = dims && dims.timing;
    const bits = [];
    if (act && act.ok) {
      bits.push(act.level >= 1 ? '行动上宜推进，但仍按主盘节奏。' : act.level <= -1 ? '行动上宜守、宜缓，不宜抢先。' : '行动上可进可守，先处理阻碍再加码。');
    }
    if (time && time.ok) {
      bits.push(time.level >= 1 ? '应期偏近、节奏可跟。' : time.level <= -1 ? '应期偏迟，宜等值日或动爻有气之时。' : '应期未明，先看主盘动爻与值使。');
    }
    return bits.join('');
  }
  const luck = dims && dims.luck;
  if (luck && luck.ok) {
    return luck.level >= 1
      ? '近年行运有气，所问领域可顺势经营。'
      : luck.level <= -1
        ? '近年行运偏紧，先天再好也宜守成、少开新局。'
        : '行运平平，宜按所问领域的喜忌逐年取舍。';
  }
  return '行运依据不足，先看先天与所问领域。';
}

export function buildReading(result) {
  const charts = uniqueSignals(result.charts);
  const syn = result.synthesis || {};
  const roles = result.roles || {};
  const diagnosis = diagnoseDivergence(result);
  const voting = charts.filter(isVoting);
  const prim = primaryCharts(charts, roles);
  const lead = prim[0] || voting[0];
  const weighted = syn.weighted;
  const topic = result.mode === 'natal'
    ? ((result.input && result.input.topicName) || '综合')
    : ((result.input && result.input.domain) || '所问');

  let headline;
  if (!weighted || !weighted.ok) {
    headline = '有效盘不足，本次不作综合加权。请回到各盘原局。';
  } else if (result.mode === 'omen') {
    const outcome = syn.dimensions && syn.dimensions.outcome;
    const outcomeTxt = outcome && outcome.ok ? outcome.label : '依据不足';
    const leadTxt = lead ? `${lead.name}看${LEVEL_ZH[lead.level]}` : '主盘未立';
    headline = `所问「${topic}」，综合倾向「${weighted.label}」。最终成败落在「${outcomeTxt}」。${leadTxt}，此为第一依据。`;
  } else {
    headline = `命盘所问「${topic}」，综合倾向「${weighted.label}」。先天「${dimLabel(syn.dimensions, 'innate')}」，领域「${dimLabel(syn.dimensions, 'topic')}」，当下运势「${dimLabel(syn.dimensions, 'luck')}」。`;
  }

  const basis = lead
    ? `${lead.name}：${lead.headline || LEVEL_ZH[lead.level]}。${(lead.facts || []).slice(0, 2).join('；')}`
    : '主盘未能给出依据。';

  const why = diagnosis.map((d) => d.text).join('');
  const action = actionLine(result);

  return {
    headline,
    basis,
    why,
    action,
    diagnosis,
    leadKey: lead ? lead.key : null,
    leadName: lead ? lead.name : '',
  };
}
