#!/usr/bin/env node
/**
 * 多盘和参自测（纯 Node，无需浏览器）
 *
 * 覆盖：TRNG 优先与 crypto 拒绝采样、共识/分歧/矩阵/加权、
 * 命盘与一事一占聚合、AI 解盘包、本地历史、新增代码禁用 Math.random。
 *
 * 用法：node tools/test-hecan.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'app');

let pass = 0;
const fails = [];
function ok(cond, name, extra = '') {
  if (cond) { pass += 1; return; }
  fails.push(`${name}${extra ? ' — ' + extra : ''}`);
}

function memStore() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(k); },
    clear: () => { m.clear(); },
  };
}

function copyStrip(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const e of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const s = path.join(srcDir, e.name);
    const d = path.join(dstDir, e.name);
    if (e.isDirectory()) copyStrip(s, d);
    else if (e.name.endsWith('.js')) {
      const txt = fs.readFileSync(s, 'utf8').replace(/\?v=\d+/g, '');
      fs.writeFileSync(d, txt);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'qt-hecan-'));
copyStrip(path.join(APP, 'js'), path.join(tmp, 'js'));
copyStrip(path.join(APP, 'vendor'), path.join(tmp, 'vendor'));

globalThis.localStorage = memStore();
if (!globalThis.crypto || typeof globalThis.crypto.getRandomValues !== 'function') {
  const { webcrypto } = await import('node:crypto');
  globalThis.crypto = webcrypto;
}

const load = (rel) => import(pathToFileURL(path.join(tmp, rel)).href);

const trng = await load('js/hecan/trng.js');
const consensus = await load('js/hecan/consensus.js');
const pack = await load('js/hecan/pack.js');
const history = await load('js/hecan/history.js');
const natal = await load('js/hecan/natal.js');
const omen = await load('js/hecan/omen.js');
const intent = await load('js/hecan/intent.js');

// ---------- 源码红线 ----------
const hecanDir = path.join(APP, 'js/hecan');
for (const name of fs.readdirSync(hecanDir)) {
  if (!name.endsWith('.js')) continue;
  const src = fs.readFileSync(path.join(hecanDir, name), 'utf8');
  ok(!src.includes('Math.random'), `hecan/${name} 不含 Math.random`);
}

// ---------- TRNG ----------
{
  const calls = [];
  const root = {
    crypto: globalThis.crypto,
    QintianjianTRNG: {
      randomInt(max) { calls.push(max); return 0; },
    },
  };
  const probe = trng.probeTrng(root);
  ok(probe.ok && probe.method === 'randomInt', '探测到 QintianjianTRNG.randomInt');
  ok(trng.randomInt(6, root) === 0 && calls[0] === 6, '优先调用 QintianjianTRNG.randomInt');
  ok(trng.trngSource(root).source === 'QintianjianTRNG', '有接口时来源记为 QintianjianTRNG');
}

{
  const root = {
    crypto: globalThis.crypto,
    QintianjianTRNG: { randomInt() { return 99; } },
  };
  const n = trng.randomInt(4, root);
  ok(n >= 0 && n < 4, 'TRNG 返回越界时降级到 crypto，不把坏值送进起卦', `got ${n}`);
}

{
  const root = { crypto: globalThis.crypto };
  ok(!trng.probeTrng(root).ok, '无接口时探测失败');
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) seen.add(trng.randomInt(5, root));
  ok([...seen].every((n) => n >= 0 && n < 5), 'crypto 兜底落在 [0,max)');
  ok(trng.trngSource(root).source === 'crypto.getRandomValues', '无接口时来源为 crypto 拒绝采样');
}

{
  // 拒绝采样：先吐出落在拒绝区的值，再吐出合法值
  let step = 0;
  const root = {
    crypto: {
      getRandomValues(buf) {
        step += 1;
        buf[0] = step === 1 ? 0xffffffff : 3;
        return buf;
      },
    },
  };
  const n = trng.randomInt(10, root);
  ok(n === 3 && step >= 2, '拒绝采样会丢掉越界样本再重抽', `n=${n} step=${step}`);
}

{
  let threw = false;
  try { trng.randomInt(3, { crypto: null }); } catch { threw = true; }
  ok(threw, '既无 TRNG 也无 crypto 时显式失败，不退回 Math.random');
}

{
  const a = trng.shuffle([1, 2, 3, 4, 5]);
  ok(a.length === 5 && new Set(a).size === 5, '洗牌保持元素集合');
  const toss = trng.coinToss();
  ok(toss.length === 3 && toss.every((x) => x === 0 || x === 1), '铜钱一次三枚且只出 0/1');
}

// ---------- 共识 / 分歧 / 矩阵 / 加权 ----------
{
  const sigs = [
    { key: 'a', name: '甲', level: 1, ok: true },
    { key: 'b', name: '乙', level: 2, ok: true },
    { key: 'c', name: '丙', level: -1, ok: true },
  ];
  const c = consensus.consensusOf(sigs);
  ok(c.stance === 'yes' && c.n === 3, '两顺一阻形成顺向多数共识');
  const d = consensus.disagreementsOf(sigs);
  ok(d.count === 2, '顺与阻两两构成分歧', `count=${d.count}`);
}

{
  const sigs = [
    { key: 'a', name: '甲', level: 1, ok: true },
    { key: 'b', name: '乙', level: -1, ok: true },
  ];
  const c = consensus.consensusOf(sigs);
  ok(c.stance === 'unknown', '两盘对打不形成多数共识');
}

{
  ok(consensus.stanceOf(9) === 'unknown', '非法档位返回 unknown，不兜底成平');
  const c = consensus.consensusOf([{ key: 'x', name: 'X', level: 9, ok: true }]);
  ok(c.ok === false, '全部非法档位时共识不可用');
}

{
  const sigs = [
    { key: 'bazi', name: '八字', level: 1, ok: true, dims: { career: 1, wealth: 0 } },
    { key: 'ziwei', name: '紫微', level: -1, ok: true, dims: { career: -1, wealth: 2 } },
  ];
  const m = consensus.matrixOf(sigs, [{ id: 'career', name: '事业' }, { id: 'wealth', name: '财运' }]);
  ok(m.rows.length === 2 && m.rows[0].cells.length === 2, '对照矩阵按维度×盘展开');
  ok(m.rows[0].cells[0].text === '吉倾向', '矩阵格子用合法档位文案');
  const miss = consensus.matrixOf([{ key: 'a', name: '甲', dims: {} }], [{ id: 'career', name: '事业' }]);
  ok(miss.rows[0].cells[0].level == null, '缺维度不猜一个档位');
}

{
  const sigs = [
    { key: 'bazi', name: '八字', level: 2, ok: true },
    { key: 'ziwei', name: '紫微', level: 0, ok: true },
  ];
  const w = consensus.weightedOf(sigs, { bazi: 0.75, ziwei: 0.25 });
  ok(w.ok && w.score === 1.5 && w.level === 2, '加权综合按显式权重计算', JSON.stringify(w));
  const bad = consensus.weightedOf(sigs, {});
  ok(bad.ok === false, '没有权重时加权失败，不私自平均');
}

// ---------- 解盘包 ----------
{
  const fake = {
    mode: 'natal',
    input: { topic: 'career' },
    charts: [{ key: 'bazi', name: '八字', ok: true, level: 1, stance: 'yes', headline: '日主偏旺', facts: ['四柱'] }],
    synthesis: consensus.synthesize(
      [{ key: 'bazi', name: '八字', level: 1, ok: true, dims: { career: 1 } }],
      { weights: { bazi: 1 }, dimensions: [{ id: 'career', name: '事业' }] },
    ),
    warnings: [],
    advice: ['只看格局'],
  };
  const p = pack.buildHeCanPack(fake);
  ok(p.kind === 'qintian.hecan.pack' && p.schema === 2, '解盘包带 schema 与 kind');
  const text = pack.renderPackText(p);
  ok(text.includes('八字') && text.includes('命盘和参'), '解盘包文本含模式与盘名');
  ok(text.includes('给外部模型的读法') && p.prompt, '解盘包含多维综合提示');
  const json = pack.renderPackJson(p);
  ok(JSON.parse(json).charts[0].key === 'bazi', '解盘包 JSON 可回读');
  let threw = false;
  try { pack.buildHeCanPack({}); } catch { threw = true; }
  ok(threw, '不完整结果拒绝生成解盘包');
}

// ---------- 历史 ----------
{
  const root = { localStorage: memStore() };
  const rec = {
    id: 'hc-test-1', mode: 'omen', at: 100, result: { mode: 'omen', charts: [] },
  };
  history.saveHistory(rec, root);
  ok(history.listHistory(root).length === 1, '历史可写入并列出');
  ok(history.getHistory('hc-test-1', root).mode === 'omen', '历史可按 id 回看');
  root.localStorage.setItem(history.HISTORY_KEY, JSON.stringify([{ id: 1 }, rec, null]));
  ok(history.listHistory(root).length === 1, '坏记录被过滤，不进入回看列表');
  let threw = false;
  try { history.saveHistory({ id: 'x' }, root); } catch { threw = true; }
  ok(threw, '非法结构拒绝写入历史');
  history.removeHistory('hc-test-1', root);
  ok(history.listHistory(root).length === 0, '历史可删除');
}

// ---------- 命盘聚合 ----------
{
  const birth = {
    year: 1994, month: 8, day: 1, hour: 11, minute: 45,
    gender: '男', longitude: 123.4328, latitude: 41.8057, city: '沈阳', place: '辽宁沈阳',
  };
  const a = natal.runNatalHeCan(birth, 'career');
  const b = natal.runNatalHeCan(birth, 'career');
  ok(a.mode === 'natal', '命盘模式标记正确');
  ok(a.charts.length === 4, '命盘接入八字/紫微/西方/吠陀四盘', `n=${a.charts.length}`);
  ok(a.charts.every((c) => c.ok), '四张命盘都排出', a.charts.filter((c) => !c.ok).map((c) => c.name + ':' + (c.facts || [])[0]).join('; '));
  ok(a.synthesis.consensus && a.synthesis.matrix && a.synthesis.weighted, '命盘输出共识/矩阵/加权');
  ok(JSON.stringify(a.charts.map((c) => c.level)) === JSON.stringify(b.charts.map((c) => c.level)), '同一出生与议题，命盘和参确定');
  const packN = pack.buildHeCanPack(a);
  ok(packN.charts.length === 4, '命盘结果可导出解盘包');
  ok(a.reading && a.reading.headline, '命盘给出综合断语');
  ok(a.synthesis.matrix.rows.map((r) => r.id).join(',') === 'innate,topic,luck', '命盘三维度：先天/领域/运势');
  const vedic = a.charts.find((c) => c.key === 'vedic');
  const vedicFacts = (vedic && vedic.facts || []).join(' ');
  ok(vedicFacts.includes('罗睺') && !/当前大运 太阳/.test(vedicFacts), '1994-08-01 在 2026 当前大运不是出生大运太阳', vedicFacts);
  const zw = a.charts.find((c) => c.key === 'ziwei');
  ok(zw && /事业|官禄/.test(zw.headline || ''), '紫微事业卡摘要对准官禄，不套命宫总评', zw && zw.headline);
}

// ---------- 问意分类 ----------
{
  ok(intent.domainOf('其他事情怎么办').domain === '其他', '「其他事情怎么办」不因「他」误判感情');
  ok(intent.domainOf('我心情不好能缓解吗').domain !== '感情', '「心情不好」不因「情」误判感情');
  ok(intent.domainOf('夫妻关系会变好吗').domain === '感情', '「夫妻关系会变好吗」判感情');
  ok(intent.domainOf('这周内这笔款能不能到账').domain === '财运', '到账问句判财运');
}

// ---------- 一事一占聚合 ----------
{
  const at = new Date(2026, 11, 29, 10, 30, 0);
  const geo = { city: '沈阳', place: '辽宁沈阳', lat: 41.8057, lonEast: 123.4328, longitude: 123.4328, latitude: 41.8057 };
  let threw = false;
  try { omen.runOmenHeCan({ question: '', at, geo }); } catch { threw = true; }
  ok(threw, '空问题不起占');

  const r1 = omen.runOmenHeCan({ question: '这周内这笔款能不能到账', at, geo, gender: '男' });
  ok(r1.mode === 'omen', '问事模式标记正确');
  const keys = r1.charts.map((c) => c.key).sort().join(',');
  ok(keys === 'daliuren,geomancy,liuyao,meihua,qimen,tarot,tibet,xiaoliuren', '问事接入八盘', keys);
  ok(r1.charts.filter((c) => c.ok).length >= 6, '问事至少六盘成功', r1.charts.filter((c) => !c.ok).map((c) => `${c.key}:${(c.facts || [])[0]}`).join(' | '));
  ok(r1.synthesis.consensus && r1.warnings, '问事输出共识与预警字段');
  ok(r1.trng && r1.trng.source, '问事记录随机源');

  const r2 = omen.runOmenHeCan({ question: '这周内这笔款能不能到账', at, geo, gender: '男' });
  const timeKeys = ['qimen', 'meihua', 'xiaoliuren', 'daliuren'];
  for (const k of timeKeys) {
    const a = r1.charts.find((c) => c.key === k);
    const b = r2.charts.find((c) => c.key === k);
    ok(a && b && a.headline === b.headline, `同一锁定时刻，${k} 时间盘确定`);
  }
  const packO = pack.buildHeCanPack(r1);
  ok(pack.renderPackText(packO).includes('一事一占'), '问事结果可导出解盘包');
  ok(r1.reading && r1.reading.headline, '问事给出综合断语');
  ok(r1.synthesis.matrix.rows.map((row) => row.id).join(',') === 'outcome,obstacle,action,timing', '问事四维度：成败/阻碍/动守/应期');
}

// ---------- 六爻用神实读：30+ 抽不得全平 ----------
{
  const at = new Date(2026, 11, 29, 10, 30, 0);
  const geo = { city: '沈阳', place: '辽宁沈阳', lat: 41.8057, lonEast: 123.4328, longitude: 123.4328, latitude: 41.8057 };
  const levels = [];
  let readYong = 0;
  for (let i = 0; i < 32; i += 1) {
    const r = omen.runOmenHeCan({ question: '这周内这笔款能不能到账', at, geo, gender: '男' });
    const ly = r.charts.find((c) => c.key === 'liuyao');
    if (ly && ly.ok && ly.level != null) levels.push(ly.level);
    if (ly && (ly.facts || []).some((f) => /用神/.test(f))) readYong += 1;
  }
  ok(levels.length >= 30, '六爻至少 30 次给出有效档', `n=${levels.length}`);
  ok(levels.some((lv) => lv !== 0), '六爻 30+ 抽不得全是平', `levels=${levels.join(',')}`);
  ok(readYong >= 30, '六爻事实层读到用神', `readYong=${readYong}`);
}

// ---------- 无结论不参加投票 ----------
{
  const sigs = [
    { key: 'a', name: '甲', level: 1, ok: true },
    { key: 'b', name: '乙', level: 2, ok: true },
    { key: 'c', name: '丙', level: 0, ok: false, inconclusive: true },
    { key: 'd', name: '丁', level: null, ok: false, inconclusive: true },
  ];
  const c = consensus.consensusOf(sigs);
  ok(c.n === 2 && c.stance === 'yes', '无结论盘不计入共识人数', JSON.stringify(c));
  const w = consensus.weightedOf(sigs, { a: 0.5, b: 0.5, c: 0.5, d: 0.5 });
  ok(w.ok && w.used.length === 2 && w.used.every((u) => u.key === 'a' || u.key === 'b'), '无结论盘不参加加权', JSON.stringify(w.used));
}

fs.rmSync(tmp, { recursive: true, force: true });

if (fails.length) {
  console.error(`[test-hecan] ${pass} 通过，${fails.length} 失败`);
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log(`[test-hecan] ${pass} 通过`);
