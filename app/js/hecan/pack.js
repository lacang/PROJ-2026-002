// hecan/pack.js — 多盘和参 AI 解盘包
// 职责：把已经算好的和参结果组织成可复制 / 可下载的结构化资料，交给外部模型深读。
// 底本：沿用 aipack.js 的分层——事实与规则判断分开，不让模型重算盘面。
// 对外：PACK_SCHEMA / buildHeCanPack / renderPackText / renderPackJson。
// 副作用：无。纯函数。

export const PACK_SCHEMA = 1;

function line(k, v) {
  return `${k}：${v == null || v === '' ? '—' : v}`;
}

export function buildHeCanPack(result) {
  if (!result || (result.mode !== 'natal' && result.mode !== 'omen')) {
    throw new Error('解盘包需要一次完整的和参结果');
  }
  const charts = (result.charts || []).map((c) => ({
    key: c.key,
    name: c.name,
    ok: c.ok !== false,
    level: c.level,
    stance: c.stance,
    headline: c.headline || '',
    facts: c.facts || [],
    dims: c.dims || {},
    timing: c.timing || '',
    advice: c.advice || '',
    source: c.source || '',
  }));
  return {
    schema: PACK_SCHEMA,
    kind: 'qintian.hecan.pack',
    mode: result.mode,
    generatedFor: 'external-ai-reading',
    disclaimer: '本包只交付钦天监已经算出的盘面事实与规则判断。请勿重新排盘；流派分歧并列，不作唯一真理。',
    input: result.input || {},
    trng: result.trng || null,
    charts,
    consensus: result.synthesis && result.synthesis.consensus,
    disagreements: result.synthesis && result.synthesis.disagreements,
    matrix: result.synthesis && result.synthesis.matrix,
    weighted: result.synthesis && result.synthesis.weighted,
    warnings: result.warnings || [],
    timing: result.timing || [],
    advice: result.advice || [],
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
  L.push('');
  L.push('【输入】');
  const inp = pack.input || {};
  Object.keys(inp).sort().forEach((k) => L.push(line(k, typeof inp[k] === 'object' ? JSON.stringify(inp[k]) : inp[k])));
  L.push('');
  L.push('【各盘】');
  for (const c of pack.charts || []) {
    L.push(`- ${c.name}（${c.key}）${c.ok ? '' : ' · 未接入'}`);
    L.push(`  档位 ${c.level} / 方向 ${c.stance}`);
    if (c.headline) L.push(`  断语 ${c.headline}`);
    for (const f of c.facts || []) L.push(`  · ${f}`);
    if (c.timing) L.push(`  应期 ${c.timing}`);
    if (c.advice) L.push(`  建议 ${c.advice}`);
    if (c.source) L.push(`  出处 ${c.source}`);
  }
  L.push('');
  L.push('【共识】');
  L.push(pack.consensus ? pack.consensus.label : '—');
  L.push('【分歧】');
  const pairs = (pack.disagreements && pack.disagreements.pairs) || [];
  if (!pairs.length) L.push('无方向相反的盘对');
  else pairs.forEach((p) => L.push(`- ${p.text}`));
  L.push('【加权综合】');
  const w = pack.weighted;
  L.push(w && w.ok ? `${w.label}（加权分 ${w.score}）` : '未能加权');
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
