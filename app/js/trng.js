// trng.js — 钦天监纯物理真随机引擎（TRNG）
// 职责：为全站抽选（摇卦/洗牌/掷骰/撒点/正逆位）提供无偏真随机，并留下可核对的熵源审计。
// 底本/来源：
//   · 在线：ANU 量子随机数（优先）→ RANDOM.ORG 大气噪声（自然物理噪声，CORS 开放）
//   · 本地：Web Crypto 硬件熵 crypto.getRandomValues + DeviceMotion 传感器低位噪声
//           + 指针/触摸微秒时序与轨迹（performance.now）
//   · 原生钩子 window.__QINTIANJIAN_NATIVE_TRNG__：iOS Secure Enclave + CoreMotion 注入
// 对外接口：randomBytes / randomInt / tossCoin / tossCoins / shuffle / getLastAudit /
//           auditBadgeHTML / requestMotionPermission / configure / prefetch
// 副作用：启动后采集交互与传感器熵、后台预取在线物理源；绝不回退 Math.random()。
// 同时挂到 window.QintianjianTRNG，并提供 CommonJS 导出以便桩测/原生桥接。

const te = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

const POOL_TARGET = 1024;
const ONLINE_TIMEOUT_MS = 1800;
const ANU_URL = 'https://qrng.anu.edu.au/API/jsonI.php?length=1024&type=uint8';
const RANDOM_ORG_URL = 'https://www.random.org/integers/?num=1024&min=0&max=255&col=1&base=10&format=plain&rnd=new';

// 桩测也会伪造 window/document；只有真实页面才有 location.protocol，避免测试里误发网络请求
const IS_BROWSER = typeof window !== 'undefined'
  && typeof document !== 'undefined'
  && typeof window.location !== 'undefined'
  && /^https?:$/.test(String(window.location.protocol || ''));

const state = {
  allowOnline: IS_BROWSER,
  fetchImpl: typeof fetch === 'function' ? fetch.bind(globalThis) : null,
  quantumPool: [],
  noisePool: [],
  nativePool: [],
  sensorBytes: [],
  interactBytes: [],
  lastAudit: null,
  prefetching: null,
  collectorsOn: false,
  lastOnlineError: '',
  drawCount: 0,
};

/* ============================ SHA-256（同步 conditioning） ============================ */
// 抽选路径必须同步，不能等 crypto.subtle；这里用标准 SHA-256 做熵混合与去偏。
const SHA_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }

export function sha256Bytes(input) {
  const src = input instanceof Uint8Array ? input : Uint8Array.from(input || []);
  const bitLen = src.length * 8;
  const padLen = ((src.length + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(padLen);
  buf.set(src);
  buf[src.length] = 0x80;
  const view = new DataView(buf.buffer);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA_K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  const out = new Uint8Array(32);
  const ov = new DataView(out.buffer);
  ov.setUint32(0, h0, false); ov.setUint32(4, h1, false); ov.setUint32(8, h2, false); ov.setUint32(12, h3, false);
  ov.setUint32(16, h4, false); ov.setUint32(20, h5, false); ov.setUint32(24, h6, false); ov.setUint32(28, h7, false);
  return out;
}

function hexPrefix(bytes, n = 8) {
  let s = '';
  const m = Math.min(n, bytes.length);
  for (let i = 0; i < m; i++) s += bytes[i].toString(16).padStart(2, '0');
  return s;
}

function concatBytes(parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function pushPool(pool, bytes) {
  for (let i = 0; i < bytes.length; i++) pool.push(bytes[i] & 0xff);
  if (pool.length > POOL_TARGET * 4) pool.splice(0, pool.length - POOL_TARGET * 2);
}

function takePool(pool, n) {
  if (!pool.length) return new Uint8Array(0);
  const m = Math.min(n, pool.length);
  const out = new Uint8Array(m);
  for (let i = 0; i < m; i++) out[i] = pool.shift();
  return out;
}

function hardwareBytes(n) {
  const c = globalThis.crypto;
  if (!c || typeof c.getRandomValues !== 'function') {
    throw new Error('物理真随机不可用：缺少 crypto.getRandomValues，拒绝回退伪随机');
  }
  const out = new Uint8Array(n);
  c.getRandomValues(out);
  return out;
}

function nowStamp() {
  const t = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, t, false);
  return new Uint8Array(buf);
}

function nativeHook() {
  const hook = (typeof window !== 'undefined' && window.__QINTIANJIAN_NATIVE_TRNG__)
    || globalThis.__QINTIANJIAN_NATIVE_TRNG__
    || null;
  return hook && typeof hook === 'object' ? hook : null;
}

function readNativeBytes(n) {
  const hook = nativeHook();
  if (!hook) return new Uint8Array(0);
  try {
    if (typeof hook.fillSync === 'function') {
      const buf = new Uint8Array(n);
      hook.fillSync(buf);
      return buf;
    }
    if (typeof hook.getRandomBytes === 'function') {
      const got = hook.getRandomBytes(n);
      if (got && typeof got.then === 'function') return new Uint8Array(0); // 异步结果只进预取池
      if (got instanceof Uint8Array) return got;
      if (Array.isArray(got)) return Uint8Array.from(got);
    }
  } catch { /* 原生钩子失败则跳过，不阻断本地硬件熵 */ }
  return new Uint8Array(0);
}

async function prefetchNative() {
  const hook = nativeHook();
  if (!hook || typeof hook.getRandomBytes !== 'function') return;
  try {
    const got = await hook.getRandomBytes(256);
    if (got instanceof Uint8Array) pushPool(state.nativePool, got);
    else if (Array.isArray(got)) pushPool(state.nativePool, Uint8Array.from(got));
  } catch { /* ignore */ }
}

function collectNative() {
  const fresh = readNativeBytes(64);
  if (fresh.length) pushPool(state.nativePool, fresh);
  return takePool(state.nativePool, 64);
}

function sourceLabel(flags) {
  const bits = [];
  if (flags.native) bits.push('原生硬件物理真随机');
  if (flags.quantum) bits.push('量子物理真随机');
  else if (flags.noise) bits.push('自然噪声真随机');
  bits.push('本地硬件熵');
  if (flags.sensor || flags.interact) bits.push('物理交互熵');
  return bits.join(' + ');
}

function snapshotAudit(flags, digest) {
  const audit = {
    sourceLabel: sourceLabel(flags),
    sources: {
      native: !!flags.native,
      quantum: !!flags.quantum,
      noise: !!flags.noise,
      hardware: true,
      sensor: !!flags.sensor,
      interact: !!flags.interact,
    },
    timestamp: new Date().toISOString(),
    digestPrefix: hexPrefix(digest, 8),
    drawCount: state.drawCount,
  };
  state.lastAudit = audit;
  return audit;
}

function mixEntropy() {
  state.drawCount += 1;
  const native = collectNative();
  const quantum = takePool(state.quantumPool, 64);
  const noise = quantum.length ? new Uint8Array(0) : takePool(state.noisePool, 64);
  const hardware = hardwareBytes(64);
  const sensor = takePool(state.sensorBytes, 64);
  const interact = takePool(state.interactBytes, 64);
  const stamp = nowStamp();
  const counter = new Uint8Array(4);
  new DataView(counter.buffer).setUint32(0, state.drawCount >>> 0, false);

  const mixed = concatBytes([native, quantum, noise, hardware, sensor, interact, stamp, counter]);
  const digest = sha256Bytes(mixed);
  // 再扩一轮，避免单次摘要字节被直接当抽选输出的全部材料
  const block1 = sha256Bytes(concatBytes([digest, hardwareBytes(16), new Uint8Array([1])]));
  const block2 = sha256Bytes(concatBytes([digest, hardwareBytes(16), new Uint8Array([2])]));
  const stream = concatBytes([digest, block1, block2]);

  const flags = {
    native: native.length > 0,
    quantum: quantum.length > 0,
    noise: noise.length > 0,
    sensor: sensor.length > 0,
    interact: interact.length > 0,
  };
  return { stream, audit: snapshotAudit(flags, digest), flags };
}

function makeReader(stream) {
  let off = 0;
  let cur = stream;
  const refill = () => { cur = mixEntropy().stream; off = 0; };
  return {
    nextU32() {
      if (off + 4 > cur.length) refill();
      const v = ((cur[off] << 24) | (cur[off + 1] << 16) | (cur[off + 2] << 8) | cur[off + 3]) >>> 0;
      off += 4;
      return v;
    },
    nextByte() {
      if (off >= cur.length) refill();
      return cur[off++];
    },
  };
}

function assertMax(max) {
  if (!Number.isInteger(max) || max <= 0 || max > 0x100000000) {
    throw new Error(`randomInt 要求 1..2^32 的正整数，收到 ${max}`);
  }
}

/** 无偏区间整数 [0, max)，拒绝采样消除模偏差 */
export function randomInt(max) {
  assertMax(max);
  if (max === 1) {
    mixEntropy();
    return 0;
  }
  const reader = makeReader(mixEntropy().stream);
  const limit = Math.floor(0x100000000 / max) * max;
  let v;
  do { v = reader.nextU32(); } while (v >= limit);
  return v % max;
}

export function randomIntWithAudit(max) {
  const value = randomInt(max);
  return { value, audit: getLastAudit() };
}

/** 无偏随机字节 */
export function randomBytes(n) {
  if (!Number.isInteger(n) || n < 0) throw new Error(`randomBytes 要求非负整数，收到 ${n}`);
  const out = new Uint8Array(n);
  if (n === 0) return out;
  const reader = makeReader(mixEntropy().stream);
  for (let i = 0; i < n; i++) out[i] = reader.nextByte();
  return out;
}

/** 无偏硬币：0=字 1=背 */
export function tossCoin() {
  return randomInt(2);
}

export function tossCoins(count = 3) {
  if (!Number.isInteger(count) || count <= 0) throw new Error('tossCoins 要求正整数枚数');
  const coins = [];
  const { stream, audit } = mixEntropy();
  const reader = makeReader(stream);
  for (let i = 0; i < count; i++) {
    // 1 bit 已无模偏差；仍走拒绝采样口径，保持接口一致
    coins.push(reader.nextByte() & 1);
  }
  state.lastAudit = audit;
  return coins;
}

/** Fisher–Yates 无偏洗牌，返回新数组 */
export function shuffle(items) {
  const a = Array.from(items);
  if (a.length <= 1) {
    mixEntropy();
    return a;
  }
  const { stream, audit } = mixEntropy();
  const reader = makeReader(stream);
  for (let i = a.length - 1; i > 0; i--) {
    const max = i + 1;
    const limit = Math.floor(0x100000000 / max) * max;
    let v;
    do { v = reader.nextU32(); } while (v >= limit);
    const j = v % max;
    const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
  }
  state.lastAudit = audit;
  return a;
}

/** [0,1) 浮点，供视觉抖动；仍走物理熵，但不覆盖抽选审计 */
export function visualFloat() {
  const prev = state.lastAudit;
  const b = randomBytes(4);
  state.lastAudit = prev;
  const v = ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
  return v / 4294967296;
}

export function getLastAudit() {
  return state.lastAudit ? { ...state.lastAudit, sources: { ...state.lastAudit.sources } } : null;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function auditBadgeHTML(audit = getLastAudit()) {
  if (!audit) return '';
  const t = audit.timestamp ? audit.timestamp.replace('T', ' ').replace('Z', ' UTC') : '';
  return `<p class="trng-audit" data-trng-audit="1">物理熵源：${esc(audit.sourceLabel)} · ${esc(t)} · 摘要 ${esc(audit.digestPrefix)}</p>`;
}

export function requestMotionPermission() {
  try {
    const D = typeof DeviceMotionEvent !== 'undefined' ? DeviceMotionEvent : null;
    if (D && typeof D.requestPermission === 'function') return D.requestPermission();
  } catch { /* 无权限接口则静默，传感器不是抽选的必要条件 */ }
  return Promise.resolve('unsupported');
}

function onMotion(ev) {
  const a = ev.accelerationIncludingGravity || ev.acceleration || {};
  const r = ev.rotationRate || {};
  const vals = [a.x, a.y, a.z, r.alpha, r.beta, r.gamma];
  const buf = new Uint8Array(vals.length * 2);
  for (let i = 0; i < vals.length; i++) {
    const x = Number(vals[i]);
    if (!Number.isFinite(x)) continue;
    // 取 IEEE 低位：传感器热噪声主要落在尾数低字节
    const dv = new DataView(new ArrayBuffer(8));
    dv.setFloat64(0, x, false);
    buf[i * 2] = dv.getUint8(6);
    buf[i * 2 + 1] = dv.getUint8(7);
  }
  pushPool(state.sensorBytes, buf);
}

function onPointer(ev) {
  const t = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
  const x = ev.clientX || 0;
  const y = ev.clientY || 0;
  const buf = new ArrayBuffer(16);
  const dv = new DataView(buf);
  dv.setFloat64(0, t, false);
  dv.setFloat32(8, x, false);
  dv.setFloat32(12, y, false);
  pushPool(state.interactBytes, new Uint8Array(buf));
}

export function startCollectors() {
  if (state.collectorsOn || !IS_BROWSER) return;
  state.collectorsOn = true;
  try { window.addEventListener('devicemotion', onMotion, { passive: true }); } catch { /* */ }
  try {
    window.addEventListener('pointerdown', onPointer, { passive: true, capture: true });
    window.addEventListener('pointermove', onPointer, { passive: true, capture: true });
    window.addEventListener('touchstart', onPointer, { passive: true, capture: true });
    window.addEventListener('touchmove', onPointer, { passive: true, capture: true });
  } catch { /* */ }
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function fetchAnu() {
  const res = await withTimeout(state.fetchImpl(ANU_URL, { cache: 'no-store' }), ONLINE_TIMEOUT_MS);
  if (!res.ok) throw new Error(`ANU HTTP ${res.status}`);
  const json = await res.json();
  if (!json || json.success === false || !Array.isArray(json.data) || !json.data.length) {
    throw new Error('ANU 返回空数据');
  }
  return Uint8Array.from(json.data.map((x) => x & 0xff));
}

async function fetchRandomOrg() {
  const res = await withTimeout(state.fetchImpl(RANDOM_ORG_URL, { cache: 'no-store' }), ONLINE_TIMEOUT_MS);
  if (!res.ok) throw new Error(`RANDOM.ORG HTTP ${res.status}`);
  const text = await res.text();
  const nums = text.trim().split(/\s+/).map((s) => Number(s)).filter((n) => Number.isInteger(n) && n >= 0 && n <= 255);
  if (nums.length < 16) throw new Error('RANDOM.ORG 返回不足');
  return Uint8Array.from(nums);
}

export async function prefetch() {
  if (state.prefetching) return state.prefetching;
  state.prefetching = (async () => {
    await prefetchNative();
    if (!state.allowOnline || !state.fetchImpl) return getPoolStatus();
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return getPoolStatus();
    try {
      const q = await fetchAnu();
      pushPool(state.quantumPool, q);
      state.lastOnlineError = '';
    } catch (e) {
      state.lastOnlineError = String(e && e.message || e);
      try {
        const n = await fetchRandomOrg();
        pushPool(state.noisePool, n);
        state.lastOnlineError = '';
      } catch (e2) {
        state.lastOnlineError = String(e2 && e2.message || e2);
      }
    }
    return getPoolStatus();
  })().finally(() => { state.prefetching = null; });
  return state.prefetching;
}

export function getPoolStatus() {
  return {
    quantum: state.quantumPool.length,
    noise: state.noisePool.length,
    native: state.nativePool.length,
    sensor: state.sensorBytes.length,
    interact: state.interactBytes.length,
    lastOnlineError: state.lastOnlineError,
    allowOnline: state.allowOnline,
  };
}

export function configure(opts = {}) {
  if (typeof opts.allowOnline === 'boolean') state.allowOnline = opts.allowOnline;
  if (typeof opts.fetchImpl === 'function') state.fetchImpl = opts.fetchImpl;
  if (opts.reset) {
    state.quantumPool = [];
    state.noisePool = [];
    state.nativePool = [];
    state.sensorBytes = [];
    state.interactBytes = [];
    state.lastAudit = null;
    state.drawCount = 0;
    state.lastOnlineError = '';
  }
  return getPoolStatus();
}

/** 测试用：直接向在线池注入字节，模拟预取成功 */
export function injectOnlinePool(kind, bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : Uint8Array.from(bytes || []);
  if (kind === 'quantum') pushPool(state.quantumPool, arr);
  else if (kind === 'noise') pushPool(state.noisePool, arr);
  else if (kind === 'native') pushPool(state.nativePool, arr);
}

const api = {
  randomBytes,
  randomInt,
  randomIntWithAudit,
  tossCoin,
  tossCoins,
  shuffle,
  visualFloat,
  getLastAudit,
  auditBadgeHTML,
  requestMotionPermission,
  startCollectors,
  prefetch,
  configure,
  getPoolStatus,
  injectOnlinePool,
  sha256Bytes,
};

function installGlobal() {
  const g = globalThis;
  g.QintianjianTRNG = api;
  if (typeof window !== 'undefined') window.QintianjianTRNG = api;
}

installGlobal();
if (IS_BROWSER) {
  startCollectors();
  prefetch().catch(() => { /* 在线源失败则保持本地硬件熵 */ });
}

export default api;

// CommonJS 互操作：不直接写 `module` 标识符，避免 esbuild 把 ESM 当 CJS 告警。
try {
  const cjs = globalThis.module;
  if (cjs && typeof cjs === 'object' && 'exports' in cjs) cjs.exports = api;
} catch { /* ESM 浏览器环境无 module */ }
