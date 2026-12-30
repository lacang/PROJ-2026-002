#!/usr/bin/env node
/**
 * S02: use the actual audited W v137 base, install and save, then upgrade the
 * same origin/profile to the current candidate, disconnect and check history.
 * QT_OLD_APP may select an independently checked-out copy of the fixed base.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { openPage } from './lib/cdp.mjs';
import { findChrome, readAppVersions } from './lib/browser.mjs';
import { startStaticServer } from './lib/static-server.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const base='819cb14c0281e95c9dd21356054a67937feacdfe';
const chrome=findChrome();
if (!chrome) { console.error('找不到 Chromium：升级验收未执行');process.exit(3); }
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'qt-hecan-upgrade-'));
const profile=path.join(tmp,'profile'), servedApp=path.join(tmp,'app-serve'), offline=path.join(tmp,'offline');
const candidate=path.join(root,'app');
const current=readAppVersions(candidate).swVersion;
let old=process.env.QT_OLD_APP;
if (!old) {
  const tar=path.join(tmp,'old.tar');
  execFileSync('git',['archive','--format=tar','--output='+tar,base,'app'],{cwd:root});
  execFileSync('tar',['-xf',tar,'-C',tmp]);old=path.join(tmp,'app');
}
if (readAppVersions(old).swVersion!=='137' || !current || Number(current)<=137) throw Error('升级夹具必须是审计旧版 v137 与已升版候选');
fs.symlinkSync(old,servedApp,'dir');
const srv=await startStaticServer(servedApp,{offlineFile:offline});
let sess, passed=0;
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function ok(v,label){if(!v)throw Error(label);passed++;console.log('✓ '+label);}
async function ev(code){const r=await sess.evaluate(code);if(r.error)throw Error(r.error);return r.value;}
async function until(code,ms=30000){const r=await sess.waitFor(code,Boolean,ms,150);if(!r.ok)throw Error('等待失败 '+code+'：'+r.value);return r.value;}
async function click(sel){await ev('document.querySelector('+JSON.stringify(sel)+').click();true');}
async function open(){for(let n=0;n<25;n++){try{if(await ev('!!document.querySelector("#view-duopan.active #dp-go")'))return;await click('#home-duopan-row [data-open="duopan"]');}catch{}await sleep(250);}await until('!!document.querySelector("#view-duopan.active #dp-go")');}

try{
  sess=await openPage({chrome,profile,extraArgs:['--disk-cache-size=1','--window-size=390,844']});
  await sess.cdp.send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:2,mobile:true});
  await sess.goto(srv.url+'/');
  await until('navigator.serviceWorker.controller!==null');
  await until('document.querySelector("#hr-ver")?.textContent.trim()==="v137"');
  await sleep(1500);await open();await click('#dp-go');
  await until('JSON.parse(localStorage.getItem("qintian.hecan.v1")||"[]").length===1');
  const oldRecord=await ev('JSON.parse(localStorage.getItem("qintian.hecan.v1"))[0]');
  const oldData=await ev('localStorage.getItem("qintian.hecan.v1")');
  ok(oldRecord.result.mode==='natal'&&!oldRecord.result.revision,'真实 v137 旧版运行保存了未迁移的历史');
  ok(await ev('caches.keys().then(k=>k.includes("qintian-v137"))'),'升级前 v137 SW 缓存已安装');

  // Same browser origin and profile, change only the served version (no storage clearing).
  fs.unlinkSync(servedApp);fs.symlinkSync(candidate,servedApp,'dir');
  await ev('navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)').catch(()=>{});
  const expected='"qintian-v'+current+'"';
  await until('caches.keys().then(k=>k.includes('+expected+')&&!k.includes("qintian-v137"))',40000);
  await until('document.querySelector("#hr-ver")?.textContent.trim()==="v'+current+'"',40000);
  await until('navigator.serviceWorker.controller!==null');
  ok(await ev('localStorage.getItem("qintian.hecan.v1")')===oldData,'联网自动升级未改动旧历史字节');
  ok(await ev('caches.match("./js/hecan/view.js?v='+current+'").then(Boolean)'),'新版和参资源已预缓存');
  ok(await ev('caches.match("./js/hecan/view.js?v=137").then(x=>!x)'),'旧版和参资源已从 SW 缓存淘汰');

  fs.writeFileSync(offline,'1');await sleep(400);const count=srv.stats.served;
  await open();
  ok(srv.stats.served===count,'升级后断网首次开和参，无服务器新字节');
  await click('[data-hid="'+oldRecord.id+'"]');
  ok(await ev('!!document.querySelector("[data-snapshot=legacy]")&&!document.querySelector("#dp-copy")&&!document.querySelector("#dp-down")'),'旧记录可回看、明确旧版、不冒充新结论');
  await click('.dp-tab[data-mode="natal"]');
  await click('#dp-go');await until('!!document.querySelector("#dp-copy")');
  ok(await ev('document.querySelector("#dp-pack").value.includes("hecan-audit-v1")'),'升级后断网可用新引擎生成实际解盘包');
  const records=await ev('JSON.parse(localStorage.getItem("qintian.hecan.v1"))');
  ok(records.length===2&&JSON.stringify(records.find(r=>r.id===oldRecord.id))===JSON.stringify(oldRecord)&&records.some(r=>r.result.revision==='hecan-audit-v1'),'新旧记录无损共存，不重抽旧盘');
  ok(srv.stats.served===count,'升级后所有和参操作均离线运行');
  ok(sess.exceptions.length===0,'升级与离线操作无未捕获异常');
  console.log('[test-hecan-upgrade] '+passed+' 通过，v137 -> v'+current);
}catch(e){console.error('[test-hecan-upgrade] '+passed+' 通过后失败',e);process.exitCode=1;}
finally{if(sess)await sess.close();await srv.close();fs.rmSync(tmp,{recursive:true,force:true});}
