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
  ok(p.kind === 'qintian.hecan.pack' && p.schema === 1, '解盘包带 schema 与 kind');
  const text = pack.renderPackText(p);
  ok(text.includes('八字') && text.includes('命盘和参'), '解盘包文本含模式与盘名');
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
}

// ---------- 2026-12-30 audit regressions C01/C03/C04/C07/B06/A02/A03/A04/A05/A06 ----------
{
  const sigs = Object.keys(omen.OMEN_WEIGHTS).map((key) => ({ key, name:key, level: ['liuyao','qimen','daliuren'].includes(key) ? -2 : 1, ok:true, dims:{trend:1} }));
  const opts = {weights:omen.OMEN_WEIGHTS,dimensions:[{id:'trend',name:'趋势'}]};
  const a = consensus.synthesize(sigs,opts);
  ok(a.consensus.n===8 && a.consensus.counts.yes===5 && a.consensus.stance==='yes' && a.weighted.score===-0.62 && a.weighted.stance==='no','C04 W 权重原样保留 5/8 顺、-0.62 阻');
  ok(Math.abs(a.weighted.used.reduce((sum,x)=>sum+x.contribution,0)+0.62)<1e-9,'C04 贡献可独立复算');
  ok(a.disagreements.count===15,'C04 保留十五对细节');
  const one = consensus.synthesize([sigs[0]],opts);
  ok(!one.consensus.ok && one.consensus.stance==='unknown' && one.coverage.valid===1 && one.coverage.total===8 && one.coverage.excluded.length===7,'C01 单盘非共识，缺项 7/8');
  const zero = consensus.synthesize([],opts);
  ok(!zero.consensus.ok && !zero.weighted.ok && zero.coverage.valid===0 && zero.coverage.total===8,'C01 无盘不合参');
  const fail = {...sigs[0],ok:false,level:1,dims:{trend:2}};
  const f = consensus.synthesize([fail,sigs[1]],opts);
  ok(f.consensus.n===1 && f.matrix.rows[0].cells.find(c=>c.key===fail.key).level===null && !f.weighted.used.some(c=>c.key===fail.key),'C03 失败盘 stale dims 不计票、矩阵、权重');
  const inc = {...sigs[0],inconclusive:true,level:1};
  ok(consensus.synthesize([inc],opts).coverage.valid===0,'C03 inconclusive 亦排除');
  const dup = consensus.synthesize([...sigs,sigs[0]],opts);
  const rev = consensus.synthesize([...sigs].reverse(),opts);
  ok(dup.consensus.n===a.consensus.n && dup.weighted.score===a.weighted.score && rev.weighted.score===a.weighted.score,'C07 重复和重排不重复计权');
  const collision = consensus.synthesize([...sigs,{...sigs[0],level:2}],opts);
  ok(collision.coverage.valid===7 && collision.coverage.excluded.some(c=>c.key===sigs[0].key),'C07 重复冲突不静默选盘');
  const invalid = consensus.synthesize([{key:'liuyao',level:9,ok:true,dims:{trend:2}}],opts);
  ok(invalid.matrix.rows[0].cells[0].level===null && invalid.coverage.valid===0,'C03 非法档位不进入矩阵');
}
{
  const yong = (lingTai, hidden=false) => ({ yongshen:{ 财运:{absent:false,occurrences:[{hidden,state:{lingTai},shi:false}]}}});
  ok(omen.liuyaoLevel(yong('旺'),'财运')===1 && omen.liuyaoLevel(yong('死'),'财运')===-1,'B06 六爻按领域读取真实 yongshen');
  ok(omen.liuyaoLevel({yongshen:{财运:{absent:true}}},'财运')===null && omen.liuyaoLevel({},'财运')===null && omen.liuyaoLevel(yong('旺'),'疾病')===null,'B06 缺用神／缺领域不投平票');
  ok(omen.xiaoLiuRenLevel('非法')===null && omen.xiaoLiuRenLevel('大凶')===-2,'B06 未知落宫不是平');
  ok(omen.domainOf('他明天去医院复查').domain==='疾病' && omen.domainOf('她出行').domain==='行人','A04 单字他她不误判感情');
  ok(omen.domainOf('换工作能否加薪，是否搬家').needsConfirmation && !omen.domainOf('换工作能否加薪，是否搬家','事业').needsConfirmation,'A05 复合问题明确确认主问领域');
  ok(omen.domainOf('接受调岗').choice && omen.domainOf('拒绝调岗').choice,'A06 互斥选择识别为能力边界');
  const at = new Date('2026-12-29T02:30:00Z');
  const geo = {city:'沈阳',place:'辽宁沈阳',lat:41.8057,lonEast:123.4328,longitude:123.4328,latitude:41.8057};
  let four = 0;
  const root = {crypto:globalThis.crypto,QintianjianTRNG:{randomInt(max){ return max===4 ? ([0,1,1,0][four++] ?? 0) : 0; }}};
  const draw = omen.runOmenHeCan({question:'接受调岗',at,geo,gender:'男',root});
  const tibet = draw.charts.find(c=>c.key==='tibet');
  ok(tibet.headline.includes('2-2-1') && !tibet.ok && tibet.level===null && !draw.synthesis.weighted.used.some(c=>c.key==='tibet'),'B06 注入固定藏占缺失骰 2-2-1 不投票',JSON.stringify(tibet));
  ok(draw.input.optionPolarityUnsupported && draw.warnings.some(x=>x.includes('互斥')),'A06 能力边界写入结果与导出');
  ok(draw.charts.filter(c=>c.ok).every(c=>c.dims.action===null),'B07 未经独立行动规则不能复制趋势');
  let refused = false;
  try { omen.runOmenHeCan({question:'换工作能否加薪，是否搬家',at,geo,root}); } catch(e) { refused=/多个目标/.test(e.message); }
  ok(refused,'A05 未确认复合问题不消耗随机或出盘');
}
{
  const birth={year:1994,month:8,day:1,hour:11,minute:45,gender:'男',longitude:123.4328,latitude:41.8057,city:'沈阳',place:'辽宁沈阳',person:'审计夹具'};
  const asOf=new Date('2026-12-29T02:30:00Z');
  for (const [patch,field] of [[{hour:''},'hour'],[{minute:''},'minute'],[{month:2,day:30},'day'],[{hour:24},'hour'],[{longitude:''},'longitude'],[{city:'',place:''},'place']]) {
    let e;try{natal.normalizeBirth({...birth,...patch})}catch(err){e=err}
    ok(e?.field===field,'A02/A03 非法出生字段明确拒绝：'+field);
  }
  ok(natal.normalizeBirth({...birth,year:2000,month:2,day:29,hour:0,minute:0}).hour===0,'A03 合法闰日、明确零点通过');
  const current = natal.runNatalHeCan(birth,'health',asOf);
  ok(current.input.birth.person==='审计夹具' && current.input.birth.place==='辽宁沈阳','A02 人物地点随结果');
  ok(current.charts.find(c=>c.key==='bazi').level===null && !current.charts.find(c=>c.key==='bazi').ok,'B05 八字健康缺专项规则不借综合');
  ok(current.charts.find(c=>c.key==='vedic').facts.some(x=>x.includes('当前大运 罗睺')),'P0-08 固定日期当前大运罗睺');
  const seq={vimshottari:{sequence:[{startYear:0,endYear:3.337,name:'甲'},{startYear:3.337,endYear:10,name:'乙'}]}};
  ok(natal.currentDasha(seq,3.336).name==='甲' && natal.currentDasha(seq,3.337).name==='乙' && natal.currentDasha(seq,10)===null,'P0-08 小数岁界限与序列外不冒充末运');
  ok(Math.abs(natal.elapsedAgeYears(0,3.337*365.2425*86400000)-3.337)<1e-9,'P0-08 实际经过时间按声明日数计算连续年');
}

fs.rmSync(tmp, { recursive: true, force: true });

if (fails.length) {
  console.error(`[test-hecan] ${pass} 通过，${fails.length} 失败`);
  for (const f of fails) console.error('  ✗ ' + f);
  process.exit(1);
}
console.log(`[test-hecan] ${pass} 通过`);
