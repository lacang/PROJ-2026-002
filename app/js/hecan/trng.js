// hecan/trng.js — 多盘和参的随机源适配
// 职责：摇卦 / 抽牌 / 撒点只从这里取无偏整数。
// 底本：并行分支约定的全局接口 window.QintianjianTRNG；本分支尚未合入时，
//       用 Web Crypto 的 crypto.getRandomValues + 拒绝采样作无偏兜底。
// 对外：probeTrng / randomInt / randomBit / shuffle / coinToss / trngSource。
// 副作用：无。本模块不使用伪随机全局函数。

const TRNG_INT_METHODS = ['randomInt', 'randBelow', 'nextInt', 'uniformInt', 'below'];

function asInt(v) {
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}

function cryptoObj(root) {
  const c = root && root.crypto;
  if (c && typeof c.getRandomValues === 'function') return c;
  return null;
}

/** 探测并行分支的 TRNG 接口。拿不到合法能力就返回 ok:false，由调用方走兜底。 */
export function probeTrng(root = globalThis) {
  const host = root || globalThis;
  const api = host.QintianjianTRNG
    || (host.window && host.window.QintianjianTRNG)
    || null;
  if (!api || (typeof api !== 'object' && typeof api !== 'function')) {
    return { ok: false, source: 'absent', method: null, api: null };
  }
  for (const method of TRNG_INT_METHODS) {
    if (typeof api[method] === 'function') {
      return { ok: true, source: 'QintianjianTRNG', method, api };
    }
  }
  if (typeof api.getRandomValues === 'function') {
    return { ok: true, source: 'QintianjianTRNG', method: 'getRandomValues', api };
  }
  if (typeof api.fill === 'function') {
    return { ok: true, source: 'QintianjianTRNG', method: 'fill', api };
  }
  if (typeof api.randomBytes === 'function') {
    return { ok: true, source: 'QintianjianTRNG', method: 'randomBytes', api };
  }
  return { ok: false, source: 'unusable', method: null, api };
}

function fillBytes(buf, probe, crypto) {
  if (probe.ok && probe.method === 'getRandomValues') {
    probe.api.getRandomValues(buf);
    return;
  }
  if (probe.ok && probe.method === 'fill') {
    probe.api.fill(buf);
    return;
  }
  if (probe.ok && probe.method === 'randomBytes') {
    const out = probe.api.randomBytes(buf.length);
    if (!out || out.length !== buf.length) throw new Error('QintianjianTRNG.randomBytes 返回长度不符');
    buf.set(out);
    return;
  }
  if (!crypto) throw new Error('无可用的加密随机源：QintianjianTRNG 与 crypto.getRandomValues 都不可用');
  crypto.getRandomValues(buf);
}

function cryptoRandomInt(max, fill) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error(`randomInt 要求正整数上限，收到 ${max}`);
  }
  if (max === 1) return 0;
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let v;
  do {
    fill(buf);
    v = buf[0];
  } while (v >= limit);
  return v % max;
}

function tryTrngInt(probe, max) {
  if (!probe.ok) return null;
  if (TRNG_INT_METHODS.includes(probe.method)) {
    const n = asInt(probe.api[probe.method](max));
    if (n == null || n < 0 || n >= max) return null;
    return n;
  }
  return null;
}

/**
 * 取 [0, max) 的无偏整数。
 * 优先 QintianjianTRNG；接口缺失、抛错或返回越界时，改走 crypto 拒绝采样。
 */
export function randomInt(max, root = globalThis) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error(`randomInt 要求正整数上限，收到 ${max}`);
  }
  const probe = probeTrng(root);
  try {
    const hit = tryTrngInt(probe, max);
    if (hit != null) return hit;
  } catch { /* 接口抛错则降级，不把坏值送进起卦 */ }

  const crypto = cryptoObj(root);
  const fill = (buf) => fillBytes(buf, probe.ok && !TRNG_INT_METHODS.includes(probe.method) ? probe : { ok: false }, crypto);
  return cryptoRandomInt(max, fill);
}

export function randomBit(root = globalThis) {
  return randomInt(2, root);
}

/** Fisher–Yates。返回新数组，不改入参。 */
export function shuffle(items, root = globalThis) {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i -= 1) {
    const j = randomInt(i + 1, root);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 三枚铜钱一次：每枚 0 字 / 1 背。 */
export function coinToss(root = globalThis) {
  return [randomBit(root), randomBit(root), randomBit(root)];
}

export function trngSource(root = globalThis) {
  const probe = probeTrng(root);
  if (probe.ok) return { source: probe.source, method: probe.method };
  if (cryptoObj(root)) return { source: 'crypto.getRandomValues', method: 'rejection-sampling' };
  return { source: 'unavailable', method: null };
}
