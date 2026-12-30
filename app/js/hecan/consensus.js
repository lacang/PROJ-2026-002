// hecan/consensus.js — 多盘和参的共识 / 分歧 / 对照矩阵 / 加权综合
// 职责：只吃各盘已经给出的档位与维度分，做机械对照；不重算盘面、不编故事。
// 底本：各盘自己的古法直断档位（-2..2）与本模块写明的自建权重惯例。
// 对外：stanceOf / consensusOf / disagreementsOf / matrixOf / weightedOf / synthesize /
//       clusteredWeightedOf / OMEN_DIMS / NATAL_DIMS。
// 副作用：无。未知档位与「无结论」一律不可展示、不参加投票，不兜底成「平」。

export const LEVELS = Object.freeze([-2, -1, 0, 1, 2]);
export const LEVEL_ZH = Object.freeze({
  2: '大吉倾向', 1: '吉倾向', 0: '平', '-1': '谨慎', '-2': '宜避',
});
export const STANCE_ZH = Object.freeze({
  yes: '顺', no: '阻', flat: '平', unknown: '不明',
});

export const OMEN_DIMS = Object.freeze([
  { id: 'outcome', name: '最终成败' },
  { id: 'obstacle', name: '核心阻碍' },
  { id: 'action', name: '宜动宜守' },
  { id: 'timing', name: '应期节奏' },
]);

export const NATAL_DIMS = Object.freeze([
  { id: 'innate', name: '先天格局' },
  { id: 'topic', name: '所问领域' },
  { id: 'luck', name: '当下及近年运势' },
]);

export const TIME_CLUSTER = Object.freeze(['qimen', 'meihua', 'daliuren', 'xiaoliuren']);
export const NATAL_WEST_CLUSTER = Object.freeze(['astro', 'vedic']);

export function isLevel(v) {
  return LEVELS.includes(v);
}

/** 档位 → 方向。非法档位返回 unknown，展示层必须丢掉，不能当成平。 */
export function stanceOf(level) {
  if (!isLevel(level)) return 'unknown';
  if (level > 0) return 'yes';
  if (level < 0) return 'no';
  return 'flat';
}

export function isVoting(s) {
  return !!(s && s.ok === true && s.inconclusive !== true && isLevel(s.level));
}

// 同一盘只参与一次；相互矛盾的重复记录无从判断更可信者，显式排除，不因输入顺序而变。
export function uniqueSignals(signals) {
  const groups = new Map();
  for (const s of Array.isArray(signals) ? signals : []) {
    if (!s || typeof s.key !== 'string' || !s.key) continue;
    if (!groups.has(s.key)) groups.set(s.key, []);
    groups.get(s.key).push(s);
  }
  const signature = (s) => JSON.stringify([isVoting(s), isLevel(s.level) ? s.level : null,
    Object.entries(s.dims || {}).sort(([a],[b]) => a.localeCompare(b))]);
  return [...groups.values()].map((group) => {
    const first = group[0];
    if (group.every((s) => signature(s) === signature(first))) return first;
    return {...first, ok: false, inconclusive: true, level: null, dims: {}, duplicateConflict: true};
  });
}
function answered(signals) { return uniqueSignals(signals).filter(isVoting); }
export function coverageOf(signals, expected) {
  const list = uniqueSignals(signals);
  const expectedKeys = Array.isArray(expected) ? expected : [];
  const total = Math.max(list.length, Number.isInteger(expected) ? expected : 0, new Set([...list.map(c=>c.key),...expectedKeys]).size);
  const missing=list.filter(c=>!isVoting(c)).map(c=>({key:c.key,name:c.name || c.key, reason:c.duplicateConflict ? '重复盘结论冲突' : '无有效档位'}));
  for (const k of expectedKeys) if (!list.some(c=>c.key===k)) missing.push({key:k,name:k,reason:'未返回该盘'});
  return { total, valid: list.filter(isVoting).length, missing };
}
export const RULE_VERSION = 'hecan-r-audit-20261230-v2';

/**
 * 多盘共识：有效盘里同一方向占多数则记该方向；否则记「未形成共识」。
 * 平局（顺阻各半、或平票最多）也记未形成共识，不合成一个假方向。
 * 无结论盘不计入 n。
 */
export function consensusOf(signals) {
  const list = answered(signals);
  const counts = { yes: 0, no: 0, flat: 0 };
  for (const s of list) counts[stanceOf(s.level)] += 1;
  const n = list.length;
  const coverage = coverageOf(signals);
  if (n === 1) return { ok: false, stance: 'unknown', label: '仅 1 盘有效，不能称共识', counts, n, ratio: 0, members: [], coverage };
  if (n === 0) {
    return { ok: false, stance: 'unknown', label: '无有效盘', counts, n, ratio: 0, members: [], coverage };
  }
  const ranked = ['yes', 'no', 'flat'].map((k) => ({ k, c: counts[k] })).sort((a, b) => b.c - a.c);
  const top = ranked[0];
  const tie = ranked[1] && ranked[1].c === top.c;
  const majority = !tie && top.c > n / 2;
  const members = list.filter((s) => stanceOf(s.level) === top.k).map((s) => s.name || s.key);
  if (!majority) {
    return {
      ok: true, stance: 'unknown', label: '未形成多数共识',
      counts, n, ratio: top.c / n, members: [], coverage,
      lead: top.k, leadCount: top.c,
    };
  }
  return {
    ok: true,
    stance: top.k,
    label: `${STANCE_ZH[top.k]}向共识（${top.c}/${n}）`,
    counts, n, ratio: top.c / n, members, coverage,
  };
}

/** 关键分歧：方向相反的盘对。无结论盘不参加。 */
export function disagreementsOf(signals) {
  const list = answered(signals);
  const pairs = [];
  for (let i = 0; i < list.length; i += 1) {
    for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i];
      const b = list[j];
      const sa = stanceOf(a.level);
      const sb = stanceOf(b.level);
      if ((sa === 'yes' && sb === 'no') || (sa === 'no' && sb === 'yes')) {
        pairs.push({
          a: a.name || a.key,
          b: b.name || b.key,
          aKey: a.key,
          bKey: b.key,
          aLevel: a.level,
          bLevel: b.level,
          text: `${a.name || a.key} 判${LEVEL_ZH[a.level]}，${b.name || b.key} 判${LEVEL_ZH[b.level]}`,
        });
      }
    }
  }
  return { ok: true, pairs, count: pairs.length };
}

/**
 * 分维度对照矩阵。
 * 每盘 signal.dims[dimId] 必须是合法档位，否则该格记 null（不展示猜测值，也不抄总分）。
 */
export function matrixOf(signals, dimensions) {
  const dims = Array.isArray(dimensions) ? dimensions : [];
  const list = uniqueSignals(signals);
  const rows = dims.map((d) => {
    const cells = list.map((s) => {
      const raw = s && s.dims ? s.dims[d.id] : undefined;
      const level = isVoting(s) && isLevel(raw) ? raw : null;
      return {
        key: s.key,
        name: s.name,
        level,
        stance: level == null ? 'unknown' : stanceOf(level),
        text: level == null ? '—' : LEVEL_ZH[level],
      };
    });
    const cons = consensusOf(cells.map((c) => ({ key: c.key, name: c.name, level: c.level, ok: c.level != null })));
    return { id: d.id, name: d.name, cells, consensus: cons };
  });
  return { ok: dims.length > 0, dimensions: dims, charts: list.map((s) => ({ key: s.key, name: s.name })), rows };
}

function scoreToLevel(score) {
  if (score >= 1.5) return 2;
  if (score >= 0.5) return 1;
  if (score <= -1.5) return -2;
  if (score <= -0.5) return -1;
  return 0;
}

/**
 * 加权综合。weights 必须显式给出且只含已知盘；缺权重的盘不参加加权。
 * 无结论盘不参加。权重和为 0 或没有任何有效盘 → ok:false。
 */
export function weightedOf(signals, weights) {
  const wmap = weights && typeof weights === 'object' ? weights : {};
  const list = answered(signals);
  let sumW = 0;
  let sum = 0;
  const used = [];
  for (const s of list) {
    const w = Number(wmap[s.key]);
    if (!Number.isFinite(w) || w <= 0) continue;
    sumW += w;
    sum += w * s.level;
    used.push({ key: s.key, name: s.name, weight: w, level: s.level });
  }
  if (used.length < 2 || sumW <= 0) {
    return { ok: false, score: null, level: null, stance: 'unknown', used, sumW: Number(sumW.toFixed(3)), reason: '有效加权盘不足两盘' };
  }
  const score = sum / sumW;
  const level = scoreToLevel(score);
  return {
    ok: true,
    score: Number(score.toFixed(3)),
    level,
    stance: stanceOf(level),
    label: LEVEL_ZH[level],
    used: used.map(u => ({...u, normalizedWeight: u.weight / sumW, contribution: u.weight * u.level / sumW})),
    sumW: Number(sumW.toFixed(3)),
  };
}

/**
 * 相关盘聚类加权：同一簇的合计权重若超过 cap，按比例压回 cap，避免时间盘或西/印本命重复计票。
 * clusters: [{ keys: string[], cap: number }]
 */
export function clusteredWeightedOf(signals, weights, clusters = []) {
  const wmap = { ...(weights && typeof weights === 'object' ? weights : {}) };
  for (const cl of clusters) {
    const keys = (cl.keys || []).filter((k) => Number(wmap[k]) > 0);
    const sum = keys.reduce((a, k) => a + Number(wmap[k]), 0);
    const cap = Number(cl.cap);
    if (sum > cap && cap > 0) {
      const scale = cap / sum;
      for (const k of keys) wmap[k] = Number(wmap[k]) * scale;
    }
  }
  const out = weightedOf(signals, wmap);
  return { ...out, weightsUsed: wmap };
}

/** 按维度分别加权。某盘该维为空则不参加该维。 */
export function dimensionWeightedOf(signals, weights, dimensions, clusters = []) {
  const dims = Array.isArray(dimensions) ? dimensions : [];
  const out = {};
  for (const d of dims) {
    const sliced = uniqueSignals(signals).map((s) => {
      const lv = s && s.dims ? s.dims[d.id] : undefined;
      if (!isVoting(s) || !isLevel(lv)) {
        return { ...s, ok: false, level: null, inconclusive: true };
      }
      return { ...s, level: lv, ok: true, inconclusive: false };
    });
    out[d.id] = clusteredWeightedOf(sliced, weights, clusters);
  }
  return out;
}

export function synthesize(signals, { weights, dimensions, clusters } = {}) {
  const weighted = clusters && clusters.length
    ? clusteredWeightedOf(signals, weights, clusters)
    : weightedOf(signals, weights);
  return {
    coverage: coverageOf(signals, Object.keys(weights || {})),
    consensus: consensusOf(signals),
    disagreements: disagreementsOf(signals),
    matrix: matrixOf(signals, dimensions),
    weighted,
    dimensions: dimensionWeightedOf(signals, weights, dimensions, clusters || []),
  };
}
