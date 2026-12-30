// hecan/pack.js — 多盘和参 AI 解盘包
// 职责：把已经算好的和参结果组织成可复制 / 可下载的结构化资料，交给外部模型深读。
// 底本：沿用 aipack.js 的分层——事实与规则判断分开，不让模型重算盘面。
// 对外：PACK_SCHEMA / buildHeCanPack / renderPackText / renderPackJson。
// 副作用：无。纯函数。

import { RULE_VERSION, coverageOf, isVoting, uniqueSignals } from './consensus.js?v=139';
export const PACK_SCHEMA = 3;
export function snapshotReading(result) {
  const old = result.ruleVersion !== RULE_VERSION;
  if (!old && result.reading?.headline) return result.reading;
  return {headline: '旧版快照（仅回看，未复算）',
    basis: result.reading?.headline || result.synthesis?.consensus?.label || '旧版未记录综合断语',
    why: '保留原抽取、输入与旧规则记录，不自动重算或重抽。历史档位不代表当前规则。',
    action: '', diagnosis: []};
}

function line(k, v) {
  return `${k}：${v == null || v === '' ? '—' : v}`;
}

export function buildHeCanPack(result) {
  if (!result || (result.mode !== 'natal' && result.mode !== 'omen')) {
    throw new Error('解盘包需要一次完整的和参结果');
  }
  const charts = uniqueSignals(result.charts).map((c) => ({
    key: c.key,
    name: c.name,
    ok: isVoting(c),
    inconclusive: !isVoting(c),
    role: c.role || '',
    level: isVoting(c) ? c.level : null,
    stance: isVoting(c) ? c.stance : 'unknown',
    headline: c.headline || '',
    facts: c.facts || [],
    dims: isVoting(c) ? c.dims || {} : {},
    timing: c.timing || '',
    advice: result.input?.intentLimits?.option || result.ruleVersion !== RULE_VERSION ? '' : c.advice || '',
    source: c.source || '',
    luck: c.luck || '',
  }));
  const reading = snapshotReading(result);
  const legacySnapshot = result.ruleVersion !== RULE_VERSION;
  return {
    schema: PACK_SCHEMA,
    ruleVersion: result.ruleVersion || '旧版未登记',
    legacySnapshot,
    coverage: legacySnapshot ? null : (result.synthesis?.coverage || coverageOf(result.charts, result.mode === 'omen' ? 8 : 4)),
    originalSnapshot: legacySnapshot ? result : undefined,
    kind: 'qintian.hecan.pack',
    mode: result.mode,
    generatedFor: 'external-ai-reading',
    disclaimer: '本包只交付钦天监已经算出的盘面事实与规则判断。请勿重新排盘；流派分歧并列，不作唯一真理。无结论盘不得改写成「平」。权重和档位是自建规则惯例，不是现实概率或准确性证明；不得将相反选项解释成同一行动建议。',
    prompt: [
      '你是协助深读的外部模型。下面是钦天监已经排好的多盘事实与本地综合断语。',
      '请按维度阅读：一事一占看最终成败 / 核心阻碍 / 宜动宜守 / 应期节奏；命盘看先天格局 / 所问领域 / 当下及近年运势。',
      '主盘权重大于辅盘。时间盘（奇门、梅花、大六壬、小六壬）同锁一个时刻，不可当成四张独立选票。',
      '无结论的盘请跳过，不要补一个吉凶。流派分歧并列，不要合成一个假口径。',
      '若为旧版快照，只复述已保存事实，不重算，不把旧档位当新规则。如问意注明互斥选项不可区分，不给接受或拒绝建议。',
      '先复述本地断语，再说明不同依据；无独立行动或应期依据时直说未知，不要改盘。',
    ].join(''),
    input: result.input || {},
    trng: result.trng || null,
    draws: result.draws || null,
    roles: result.roles || {},
    charts,
    reading: {
      headline: reading.headline || '',
      basis: reading.basis || '',
      why: reading.why || '',
      action: reading.action || '',
      diagnosis: reading.diagnosis || [],
    },
    consensus: legacySnapshot ? null : result.synthesis?.consensus,
    disagreements: legacySnapshot ? null : result.synthesis?.disagreements,
    diagnosis: reading.diagnosis || [],
    matrix: legacySnapshot ? null : result.synthesis?.matrix,
    weighted: legacySnapshot ? null : result.synthesis?.weighted,
    dimensions: legacySnapshot ? null : result.synthesis?.dimensions,
    warnings: result.warnings || [],
    timing: legacySnapshot ? [] : result.timing || [],
    advice: legacySnapshot ? [] : result.advice || [],
  };
}

export function renderPackJson(pack) {
  return JSON.stringify(pack, null, 2);
}

export function renderPackText(pack) {
  if (!pack || pack.kind !== 'qintian.hecan.pack') throw new Error('不是多盘和参解盘包');
  const L = [];
  L.push('钦天监 · 多盘和参 AI 解盘包');
  L.push(line('模式', pack.mode === 'natal' ? '命盘和参' : '一事一占和参'));
  L.push(line('声明', pack.disclaimer));
  L.push(line('规则版本', pack.ruleVersion));
  if (pack.legacySnapshot) L.push('旧版快照：仅回看，未复算。原数据留在 JSON originalSnapshot 中。');
  if (pack.coverage) { L.push('有效覆盖：' + pack.coverage.valid + '/' + pack.coverage.total); L.push('缺项：' + (pack.coverage.missing.map(m => m.name + '（' + m.reason + '）').join('、') || '无')); }
  L.push('');
  L.push('【给外部模型的读法】');
  L.push(pack.prompt || '');
  L.push('');
  L.push('【本地综合断语】');
  const rd = pack.reading || {};
  L.push(rd.headline || '—');
  if (rd.basis) L.push(line('第一依据', rd.basis));
  if (rd.why) L.push(line('同异根因', rd.why));
  if (rd.action) L.push(line('行动与应期', rd.action));
  L.push('');
  L.push('【输入】');
  const inp = pack.input || {};
  Object.keys(inp).sort().forEach((k) => L.push(line(k, typeof inp[k] === 'object' ? JSON.stringify(inp[k]) : inp[k])));
  L.push('');
  if(pack.draws) { L.push('【原抽取快照】'); L.push(JSON.stringify(pack.draws)); L.push(''); }
  L.push('【各盘信号】');
  for (const c of pack.charts || []) {
    const tag = c.inconclusive ? ' · 无结论' : (c.ok ? '' : ' · 未接入');
    L.push(`- ${c.name}（${c.key}）${c.role ? ' · ' + c.role : ''}${tag}`);
    L.push(`  档位 ${c.level == null ? '—' : c.level} / 方向 ${c.stance}`);
    if (c.headline) L.push(`  断语 ${c.headline}`);
    for (const f of c.facts || []) L.push(`  · ${f}`);
    const dimKeys = Object.keys(c.dims || {});
    if (dimKeys.length) L.push(`  维度 ${dimKeys.map((k) => `${k}=${c.dims[k] == null ? '—' : c.dims[k]}`).join(' ')}`);
    if (c.timing) L.push(`  应期 ${c.timing}`);
    if (c.advice) L.push(`  建议 ${c.advice}`);
    if (c.source) L.push(`  出处 ${c.source}`);
  }
  L.push('');
  L.push('【分维加权】');
  const dims = pack.dimensions || {};
  Object.keys(dims).forEach((k) => {
    const w = dims[k];
    L.push(`- ${k}：${w && w.ok ? `${w.label}（${w.score}）` : '—'}`);
  });
  L.push('【共识】');
  L.push(pack.consensus ? pack.consensus.label : '—');
  L.push('【分歧根因】');
  const diagnosis = pack.diagnosis || [];
  if (!diagnosis.length) L.push('—');
  else diagnosis.forEach((d) => L.push(`- ${d.title}：${d.text}`));
  L.push('【加权综合】');
  const w = pack.weighted;
  L.push(w && w.ok ? `${w.label}（加权分 ${w.score}）` : '未能加权');
  if (w && w.ok) for (const u of w.used || []) L.push('  ' + u.name + '：档位 ' + u.level + '，有效归一权重 ' + (u.normalizedWeight * 100).toFixed(1) + '%，贡献 ' + u.contribution.toFixed(3));
  if (pack.warnings && pack.warnings.length) {
    L.push('【预警】');
    pack.warnings.forEach((x) => L.push(`- ${x}`));
  }
  if (pack.timing && pack.timing.length) {
    L.push('【应期】');
    pack.timing.forEach((x) => L.push(`- ${x}`));
  }
  if (pack.advice && pack.advice.length) {
    L.push('【行动建议】');
    pack.advice.forEach((x) => L.push(`- ${x}`));
  }
  L.push('');
  L.push('—— 事实与判断已分层；请据此解读，不要改盘。');
  return L.join('\n');
}
