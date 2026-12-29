#!/usr/bin/env node
/**
 * 纯物理真随机引擎自测：
 * 熵混合、拒绝采样无偏、洗牌完整性、离线硬件降级、原生钩子、SHA-256、零 Math.random。
 */
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const STAGE = mkdtempSync(path.join(os.tmpdir(), 'qtj-trng-'));
writeFileSync(path.join(STAGE, 'trng.mjs'), readFileSync(path.join(ROOT, 'app/js/trng.js')));

let err = 0, pass = 0;
const chk = (c, m) => { if (!c) { console.log('❌', m); err++; } else { console.log('✓', m); pass++; } };

const mathRandom = Math.random;
let mathHits = 0;
Math.random = () => { mathHits++; return mathRandom(); };

const T = await import(pathToFileURL(path.join(STAGE, 'trng.mjs')).href);
T.configure({ allowOnline: false, reset: true });

console.log('— ① SHA-256 与 Node 对拍 —');
const samples = ['', 'abc', '钦天监', 'a'.repeat(1000)];
for (const s of samples) {
  const mine = Buffer.from(T.sha256Bytes(new TextEncoder().encode(s))).toString('hex');
  const node = createHash('sha256').update(s).digest('hex');
  chk(mine === node, `SHA-256(${JSON.stringify(s).slice(0, 20)}) 与 Node 一致`);
}

console.log('\n— ② 全局接口与审计 —');
chk(typeof globalThis.QintianjianTRNG === 'object', 'globalThis.QintianjianTRNG 已挂载');
chk(typeof T.randomInt === 'function' && typeof T.shuffle === 'function', '导出 randomInt / shuffle');
chk(typeof T.tossCoin === 'function' && typeof T.tossCoins === 'function', '导出掷硬币');
chk(typeof T.getLastAudit === 'function', '导出 getLastAudit');

const v = T.randomInt(6);
const audit = T.getLastAudit();
chk(v >= 0 && v < 6, `randomInt(6)=${v} 落在区间`);
chk(audit && audit.sourceLabel && audit.timestamp && audit.digestPrefix, '抽选后有审计：来源/时间/摘要');
chk(/本地硬件熵/.test(audit.sourceLabel), `离线来源含本地硬件熵：${audit.sourceLabel}`);
chk(!/量子/.test(audit.sourceLabel), '离线未宣称量子源');
chk(/^[0-9a-f]{16}$/.test(audit.digestPrefix), `摘要前缀 16 hex：${audit.digestPrefix}`);
const badge = T.auditBadgeHTML(audit);
chk(badge.includes('物理熵源') && badge.includes(audit.digestPrefix), '审计徽章含来源与摘要');

console.log('\n— ③ 拒绝采样无偏（卡方） —');
function chiSquare(counts, n) {
  const k = counts.length;
  const exp = n / k;
  return counts.reduce((s, c) => s + ((c - exp) ** 2) / exp, 0);
}
const N = 12000;
const c6 = Array(6).fill(0);
for (let i = 0; i < N; i++) c6[T.randomInt(6)]++;
const x6 = chiSquare(c6, N);
chk(x6 < 25, `randomInt(6) 卡方 ${x6.toFixed(2)} < 25（n=${N}，df=5）`);

const c2 = [0, 0];
for (let i = 0; i < N; i++) c2[T.tossCoin()]++;
const x2 = chiSquare(c2, N);
chk(x2 < 16, `tossCoin 卡方 ${x2.toFixed(2)} < 16（n=${N}，df=1）`);

const coins = T.tossCoins(3);
chk(coins.length === 3 && coins.every((x) => x === 0 || x === 1), `tossCoins(3)=${coins.join(',')}`);

console.log('\n— ④ 洗牌完整性 —');
const src = Array.from({ length: 78 }, (_, i) => i);
let permOk = true;
let changed = 0;
for (let t = 0; t < 40; t++) {
  const sh = T.shuffle(src);
  if (sh.length !== 78) permOk = false;
  const seen = new Set(sh);
  if (seen.size !== 78) permOk = false;
  for (let i = 0; i < 78; i++) if (!seen.has(i)) permOk = false;
  if (sh.join() !== src.join()) changed++;
}
chk(src.join() === Array.from({ length: 78 }, (_, i) => i).join(), 'shuffle 不改入参');
chk(permOk, '40 次 78 张洗牌均为完整排列');
chk(changed >= 38, `洗牌几乎总会改变顺序（${changed}/40）`);

console.log('\n— ⑤ 离线硬件降级：fetch 失败仍可抽 —');
T.configure({
  allowOnline: true,
  fetchImpl: async () => { throw new Error('offline-simulated'); },
});
await T.prefetch();
const st = T.getPoolStatus();
chk(st.quantum === 0 && st.noise === 0, '在线源失败后池为空');
const off = T.randomInt(10);
const aOff = T.getLastAudit();
chk(off >= 0 && off < 10, '离线降级后仍能抽出区间整数');
chk(/本地硬件熵/.test(aOff.sourceLabel), `离线审计：${aOff.sourceLabel}`);

console.log('\n— ⑥ 在线池注入后审计标签切换 —');
T.configure({ allowOnline: false, reset: true });
T.injectOnlinePool('quantum', Array.from({ length: 128 }, (_, i) => i & 0xff));
T.randomInt(8);
const aq = T.getLastAudit();
chk(/量子物理真随机/.test(aq.sourceLabel) && /本地硬件熵/.test(aq.sourceLabel),
  `量子池命中标签：${aq.sourceLabel}`);

T.configure({ reset: true });
T.injectOnlinePool('noise', Array.from({ length: 128 }, (_, i) => (i * 3) & 0xff));
T.randomInt(8);
const an = T.getLastAudit();
chk(/自然噪声真随机/.test(an.sourceLabel), `自然噪声池命中标签：${an.sourceLabel}`);

console.log('\n— ⑦ 原生钩子优先混入 —');
T.configure({ reset: true });
let nativeCalls = 0;
globalThis.__QINTIANJIAN_NATIVE_TRNG__ = {
  fillSync(buf) {
    nativeCalls++;
    for (let i = 0; i < buf.length; i++) buf[i] = (i * 17 + 9) & 0xff;
  },
};
T.randomInt(4);
const aNat = T.getLastAudit();
chk(nativeCalls > 0, `原生 fillSync 被调用 ${nativeCalls} 次`);
chk(/原生硬件物理真随机/.test(aNat.sourceLabel), `原生钩子标签：${aNat.sourceLabel}`);
delete globalThis.__QINTIANJIAN_NATIVE_TRNG__;

console.log('\n— ⑧ 抽选过程零 Math.random —');
chk(mathHits === 0, `Math.random 调用次数 ${mathHits}`);

Math.random = mathRandom;
console.log(err ? `\n❌ 失败 ${err} 项` : `\n✓ 全通过（共 ${pass} 项）`);
process.exit(err ? 1 : 0);
