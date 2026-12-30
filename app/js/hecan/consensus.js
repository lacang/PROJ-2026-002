// hecan/consensus.js — 多盘和参的共识 / 分歧 / 对照矩阵 / 加权综合
// 职责：只吃各盘已经给出的档位与维度分，做机械对照；不重算盘面、不编故事。
// 底本：各盘自己的古法直断档位（verdicts.js 的 -2..2）与本模块写明的自建权重惯例。
// 对外：stanceOf / consensusOf / disagreementsOf / matrixOf / weightedOf / synthesize。
// 副作用：无。未知档位一律不可展示（ok:false），不兜底成「平」。

export const LEVELS = Object.freeze([-2, -1, 0, 1, 2]);
export const LEVEL_ZH = Object.freeze({
  2: '大吉倾向', 1: '吉倾向', 0: '平', '-1': '谨慎', '-2': '宜避',
});
export const STANCE_ZH = Object.freeze({
  yes: '顺', no: '阻', flat: '平', unknown: '不明',
});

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
  return !!s && s.ok !== false && !s.inconclusive && isLevel(s.level);
}

// Exact repeated votes collapse; conflicting repeats are not authoritative.
export function uniqueSignals(signals) {
  const byKey = new Map();
  const signature = (s) => JSON.stringify([isVoting(s), s.level,
    Object.entries(s.dims || {}).sort(([a], [b]) => a.localeCompare(b))]);
  for (const s of Array.isArray(signals) ? signals : []) {
    if (!s || typeof s.key !== 'string' || !s.key.trim()) continue;
    if (!byKey.has(s.key)) byKey.set(s.key, s);
    else if (signature(byKey.get(s.key)) !== signature(s)) {
      byKey.set(s.key, { key: s.key, name: s.name || s.key, ok: false, inconclusive: true,
        level: null, dims: {}, headline: '重复盘记录冲突，暂不参与和参' });
    }
  }
  return [...byKey.values()];
}

function answered(signals) {
  return uniqueSignals(signals).filter(isVoting);
}

/**
 * 多盘共识：有效盘里同一方向占多数则记该方向；否则记「未形成共识」。
 * 平局（顺阻各半、或平票最多）也记未形成共识，不合成一个假方向。
 */
export function consensusOf(signals, expected = 0) {
  const list = answered(signals);
  const total = Math.max(expected, uniqueSignals(signals).length);
  const counts = { yes: 0, no: 0, flat: 0 };
  for (const s of list) counts[stanceOf(s.level)] += 1;
  const n = list.length;
  if (n < 2) {
    return { ok: false, stance: 'unknown', label: n ? '仅 1 盘有效，不能称共识' : '无有效盘',
      counts, n, total, ratio: 0, members: [] };
  }
  const ranked = ['yes', 'no', 'flat'].map((k) => ({ k, c: counts[k] })).sort((a, b) => b.c - a.c);
  const top = ranked[0];
  const tie = ranked[1] && ranked[1].c === top.c;
  const majority = !tie && top.c > n / 2;
  const members = list.filter((s) => stanceOf(s.level) === top.k).map((s) => s.name || s.key);
  if (!majority) {
    return {
      ok: true, stance: 'unknown', label: '未形成多数共识',
      counts, n, total, ratio: top.c / n, members: [],
      lead: top.k, leadCount: top.c,
    };
  }
  return {
    ok: true,
    stance: top.k,
    label: `${STANCE_ZH[top.k]}向共识（${top.c}/${n}）`,
    counts, n, total, ratio: top.c / n, members,
  };
}

/** 关键分歧：方向相反的盘对，以及同盘不同维度互相打架的条目。 */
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
 * dimensions: [{ id, name }]
 * 每盘 signal.dims[dimId] 必须是合法档位，否则该格记 null（不展示猜测值）。
 */
export function matrixOf(signals, dimensions) {
  const dims = Array.isArray(dimensions) ? dimensions : [];
  const list = uniqueSignals(signals);
  const rows = dims.map((d) => {
    const cells = list.map((s) => {
      const raw = isVoting(s) && s.dims ? s.dims[d.id] : undefined;
      const level = isLevel(raw) ? raw : null;
      return {
        key: s.key,
        name: s.name,
        level,
        stance: level == null ? 'unknown' : stanceOf(level),
        text: level == null ? '—' : LEVEL_ZH[level],
      };
    });
    const valid = cells.filter((c) => c.level != null);
    const cons = consensusOf(valid.map((c) => ({ key: c.key, name: c.name, level: c.level, ok: true })), list.length);
    return { id: d.id, name: d.name, cells, consensus: cons };
  });
  return { ok: dims.length > 0, dimensions: dims, charts: list.map((s) => ({ key: s.key, name: s.name })), rows };
}

/**
 * 加权综合。weights 必须显式给出且只含已知盘；缺权重的盘不参加加权。
 * 权重和为 0 或没有任何有效盘 → ok:false。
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
  if (!used.length || sumW <= 0) {
    return { ok: false, score: null, level: null, stance: 'unknown', used, sumW: 0 };
  }
  const score = sum / sumW;
  let level = 0;
  if (score >= 1.5) level = 2;
  else if (score >= 0.5) level = 1;
  else if (score <= -1.5) level = -2;
  else if (score <= -0.5) level = -1;
  return {
    ok: true,
    score: Number(score.toFixed(3)),
    level,
    stance: stanceOf(level),
    label: LEVEL_ZH[level],
    used: used.map((u) => ({ ...u, normalizedWeight: u.weight / sumW, contribution: u.weight * u.level / sumW })),
    sumW: Number(sumW.toFixed(3)),
  };
}

export function synthesize(signals, { weights, dimensions } = {}) {
  // Materialize an absent expected chart separately from an explicit neutral vote.
  const list = uniqueSignals(signals);
  for (const key of Object.keys(weights || {})) {
    if (!list.some(c=>c.key === key)) list.push({key,name:key,ok:false,inconclusive:true,level:null,dims:{},headline:'未得到此盘'});
  }
  return {
    consensus: consensusOf(list, Object.keys(weights || {}).length),
    disagreements: disagreementsOf(list),
    coverage: { valid: answered(list).length, total: list.length,
      excluded: list.filter((c) => !isVoting(c)).map((c) => ({ key: c.key, name: c.name || c.key, reason: c.headline || '无有效档位' })) },
    matrix: matrixOf(list, dimensions),
    weighted: weightedOf(list, weights),
  };
}
