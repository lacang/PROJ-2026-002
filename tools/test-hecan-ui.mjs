#!/usr/bin/env node
/**
 * 和参审计 UI：真实 Chromium、真实入口、浏览器 localStorage/SW 与输入事件。
 * 复用仓库 CDP 测试工具，禁止把源码检查当交互验收。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from './lib/static-server.mjs';
import { findChrome, readAppVersions } from './lib/browser.mjs';
import { openPage } from './lib/cdp.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const chrome = findChrome();
const {swVersion}=readAppVersions(path.join(root,'app'));
if (!swVersion) throw Error('未读到 SW 版本');
if (!chrome) { console.error('缺 Chromium，交互验收未执行'); process.exit(3); }
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'qt-hecan-ui-'));
const offlineFile = path.join(profile,'offline');
const srv=await startStaticServer(path.join(root,'app'),{offlineFile});
let sess;
let pass=0;
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function ok(value,label,detail='') {
  if(!value) throw new Error(label+' '+detail);
  ++pass; console.log('✓ '+label);
}
async function ev(code) {
  const r=await sess.evaluate(code);
  if(r.error) throw new Error(r.error);
  return r.value;
}
async function until(code,timeout=20000) {
  const r=await sess.waitFor(code,Boolean,timeout,150);
  if(!r.ok) throw new Error('等待 UI 超时 '+code+' : '+r.value);
  return r.value;
}
async function click(sel) { await ev('document.querySelector('+JSON.stringify(sel)+').click();true'); }
async function set(sel,value) { await ev('(()=>{const e=document.querySelector('+JSON.stringify(sel)+');e.value='+JSON.stringify(value)+';e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}));return true})()'); }
async function open() {
  await until('!!document.querySelector(\'#home-duopan-row [data-open="duopan"]\')');
  // Wait for possible service worker reload, then retry the real home button until the view mounts.
  for(let i=0;i<12;i++) {
    try {
      if(await ev('!!document.querySelector("#view-duopan.active #dp-go")')) return;
      await click('#home-duopan-row [data-open="duopan"]');
    } catch {}
    await sleep(400);
  }
  await until('!!document.querySelector("#view-duopan.active #dp-go")');
}

try {
  sess=await openPage({chrome,profile,extraArgs:['--disk-cache-size=1','--window-size=390,844']});
  await sess.cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await sess.goto(srv.url+'/');
  await until('navigator.serviceWorker.controller !== null');
  await until('caches.match("./js/hecan/view.js?v='+swVersion+'").then(Boolean)');
  await sleep(1500);
  await until('navigator.serviceWorker.controller !== null');
  // Cold hecan view, warm core SW. No origin bytes may be served after disconnect.
  fs.writeFileSync(offlineFile,'1');
  // Finish any already in-flight online resource reads before measuring the offline opening.
  await sleep(400);
  const served=srv.stats.served;
  await open();
  ok(srv.stats.served===served,'S02 首次打开和参已离线，无服务器新字节');
  await click('#dp-go');
  await until('!!document.querySelector("#duopan-merge")');
  ok(await ev('!!document.querySelector("#dp-copy") && !!document.querySelector("#dp-down")'),'S02 离线命盘起盘与导出入口');
  ok(await ev('document.querySelector("#duopan-merge h3").textContent==="本次结果"'),'A02 命盘结果归属');
  ok(await ev('document.querySelector("#duopan-merge p").textContent.includes("出生配置")'),'A02 保存人物地点显式展示');
  ok(await ev('document.querySelector("#view-duopan").scrollWidth<=390'),'D05 390px 视口矩阵不撑出整页');

  // D01: altering input invalidates copy/export immediately, not only at the next run.
  await set('#dp-birth-mode','custom');
  ok(await ev('!document.querySelector("#dp-copy") && !document.querySelector("#dp-down")'),'D01 切换人物立即失效旧导出');
  for(const [k,v] of Object.entries({person:'测试人物',place:'东京',year:'2000',month:'2',day:'30',hour:'',minute:'0',longitude:'139.69',latitude:'35.68',gender:'女'})) await set('#dp-'+k,v);
  await click('#dp-go');
  ok(await ev('document.querySelector("#dp-tip").textContent.includes("本次未起盘") && document.querySelector("[aria-invalid=true]")?.id==="dp-hour" && !document.querySelector("#dp-copy")'),'A03 空小时被明确拒绝');
  await set('#dp-hour','0');await click('#dp-go');
  ok(await ev('document.querySelector("[aria-invalid=true]")?.id==="dp-day" && !document.querySelector("#dp-copy")'),'A03 2月30日被标为字段错误');
  await set('#dp-day','29');await click('#dp-go');await until('!!document.querySelector("#dp-copy")');
  ok(await ev('document.querySelector("#duopan-merge p").textContent.includes("测试人物") && document.querySelector("#duopan-merge p").textContent.includes("东京") && document.querySelector("#dp-pack").value.includes("139.69")'),'A02 自定义人物、出生地、坐标与导出一致');
  ok(await ev('document.querySelector("#dp-hist").textContent.includes("测试人物") && document.querySelector("#dp-hist").textContent.includes("东京")'),'A02 历史标题与人物地点绑定');

  // D02: intentionally fail only the current history write and then restore it.
  await click('.dp-tab[data-mode="omen"]');
  await set('#dp-q','换工作能否加薪，是否搬家');await click('#dp-go');
  ok(await ev('document.querySelector("[aria-invalid=true]")?.id==="dp-domain" && !document.querySelector("#dp-copy")'),'A05 复合题确认字段且无假结果');
  await set('#dp-q','接受调岗');await set('#dp-at','2026-12-29T10:30');
  await ev('window.__set=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==="qintian.hecan.v1")throw Error("test storage disabled");return window.__set.call(this,k,v)};true');
  await click('#dp-go');await until('!!document.querySelector("#dp-save")');
  ok(await ev('document.querySelector("#dp-tip").textContent.includes("保存失败")&&document.querySelector("#dp-pack").value.includes("接受调岗")'),'D02 存储失败仍渲染本次问题');
  ok(await ev('document.querySelector("#duopan-merge").textContent.includes("互斥") && document.querySelector("#duopan-merge [data-coverage]")!==null'),'A06 不声称互斥择优，显示覆盖');
  const packBefore=await ev('document.querySelector("#dp-pack").value');
  await ev('Storage.prototype.setItem=window.__set;true');await click('#dp-save');
  ok(await ev('!document.querySelector("#dp-save") && document.querySelector("#dp-save-state").textContent.includes("已保存")'),'D02 同一记录重试保存成功');
  ok(await ev('document.querySelector("#dp-pack").value')===packBefore,'D02 重试不重抽，解盘包字节一致');
  ok(await ev('JSON.parse(localStorage.getItem("qintian.hecan.v1")).filter(x=>x.result.input.question==="接受调岗").length===1'),'D02 不重复保存同一结果');
  // Real export click invokes blob constructor; intercept only object URL to inspect its payload, no file download.
  await ev('window.__u=URL.createObjectURL;URL.createObjectURL=function(b){window.__download=b.text();return window.__u.call(this,b)};true');
  await click('#dp-down');
  const dl=JSON.parse(await ev('window.__download'));
  ok(dl.input.question==='接受调岗' && dl.coverage && dl.revision==='hecan-audit-v1','D02 下载 JSON 真实字节对应本次结果');
  await set('#dp-q','');await click('#dp-go');
  ok(await ev('!document.querySelector("#dp-copy") && !document.querySelector("#dp-down") && !document.querySelector("#duopan-merge")'),'D01 空新问题无旧结果和导出');
  // Preserve original legacy history, but prevent old uncorrected interpretation from passing as current.
  await ev('(()=>{const h=JSON.parse(localStorage.getItem("qintian.hecan.v1"));h.push({id:"legacy-audit-test",mode:"omen",at:1,result:{mode:"omen",input:{question:"旧快照",local:"2020-01-01 10:00"},charts:[],synthesis:{}}});localStorage.setItem("qintian.hecan.v1",JSON.stringify(h));return true})()');
  await click('.dp-tab[data-mode="natal"]');
  await click('[data-hid="legacy-audit-test"]');
  ok(await ev('!!document.querySelector("[data-snapshot=legacy]")&&!document.querySelector("#dp-copy")&&!document.querySelector("#dp-down")'),'D03 旧历史原始快照保留，不冒充修复后结果');
  const saved=await ev('JSON.parse(localStorage.getItem("qintian.hecan.v1")).find(x=>x.result.input.question==="接受调岗").id');
  await click('[data-hid="'+saved+'"]');
  ok(await ev('!!document.querySelector("[data-snapshot=history]")&&document.querySelector("#dp-pack").value.includes("接受调岗")'),'D03 新历史回看同一锁定盘，保留问题归属');
  // Inject deterministic C04 as a history snapshot using production aggregation.
  await ev('Promise.all([import("./js/hecan/consensus.js?v='+swVersion+'"),import("./js/hecan/omen.js?v='+swVersion+'")]).then(([c,o])=>{const charts=Object.keys(o.OMEN_WEIGHTS).map(key=>({key,name:key,ok:true,level:["liuyao","qimen","daliuren"].includes(key)?-2:1,dims:{trend:1},facts:[]}));const h=JSON.parse(localStorage.getItem("qintian.hecan.v1"));h.push({id:"c04-audit-test",mode:"omen",at:2,result:{mode:"omen",input:{question:"C04 审计夹具",local:"2026-12-29 10:30"},revision:"hecan-audit-v1",charts,synthesis:c.synthesize(charts,{weights:o.OMEN_WEIGHTS,dimensions:o.OMEN_DIMS})}});localStorage.setItem("qintian.hecan.v1",JSON.stringify(h));return true})');
  await click('.dp-tab[data-mode="natal"]');
  await click('[data-hid="c04-audit-test"]');
  ok(await ev('document.querySelector("[data-coverage]").getAttribute("data-coverage")==="8/8" && document.querySelector("#duopan-merge").textContent.includes("-0.62") && document.querySelector("#duopan-merge").textContent.includes("多数票和加权方向相反")'),'C04 首屏票数、贡献差异与加权明确解释');
  ok(await ev('!![...document.querySelectorAll("#duopan-merge details:not([open])")].find(x=>x.querySelector("summary")?.textContent.includes("15 对"))'),'C08 15 对冲突默认收起，可展开');
  await ev('Object.defineProperty(navigator,"clipboard",{configurable:true,value:{writeText:async t=>{window.__copied=t}}});true');
  await click('#dp-copy');
  await until('typeof window.__copied==="string"');
  ok(await ev('window.__copied.includes("C04 审计夹具") && document.querySelector("#dp-copy").textContent.includes("已复制")'),'D02 复制按钮真实路径与反馈对应快照');
  ok(sess.exceptions.length===0,'页面无未捕获运行异常',JSON.stringify(sess.exceptions));
  console.log('[test-hecan-ui] '+pass+' 通过');
} catch(e) {
  console.error('[test-hecan-ui] '+pass+' 通过后失败',e);
  process.exitCode=1;
} finally {
  if(sess) await sess.close();
  await srv.close();
  fs.rmSync(profile,{recursive:true,force:true});
}
