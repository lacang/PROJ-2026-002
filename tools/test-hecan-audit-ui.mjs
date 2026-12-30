#!/usr/bin/env node
/** 真实浏览器检查用户入口，D01/02/03 A02/03/05/06。依赖本项目 CDP 短测试库。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {startStaticServer} from './lib/static-server.mjs';
import {findChrome} from './lib/browser.mjs';
import {openPage} from './lib/cdp.mjs';
const app=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../app');
const chrome=findChrome();
if(!chrome){console.error('Chrome 不可用');process.exit(3)}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hecan-audit-ui-'));
const offline=path.join(tmp,'offline');
const oldApp=process.env.QT_HECAN_OLD_APP;
const servedApp=oldApp ? path.join(tmp,'served-app') : app;
if(oldApp)fs.cpSync(oldApp,servedApp,{recursive:true});
const srv=await startStaticServer(servedApp,{offlineFile:offline});
let sess;
let checks=0;
const verify=(cond,label)=>{assert.ok(cond,label);checks++;console.log('OK',label)};
const ev=async expr=>{const r=await sess.evaluate(expr);if(r.error)throw Error(r.error);return r.value};
const until=async expr=>{const r=await sess.waitFor(expr,Boolean,20000);if(!r.ok){console.error('待验页面状态',await ev(`({booted:window.__QT_BOOTED,active:document.querySelector('.view.active')?.id,body:document.querySelector('#duopan-body')?.textContent?.slice(0,500),fatal:document.body.innerText.slice(0,300)})`));console.error('cache keys',await ev('caches.keys()'));console.error('worker',await ev('(async()=>{const r=await navigator.serviceWorker.getRegistration();return {controller:navigator.serviceWorker.controller?.state,active:r?.active?.state,waiting:r?.waiting?.state,installing:r?.installing?.state}})()'));console.error('exceptions',sess.exceptions,'errors',sess.consoleErrors.slice(-5),'failed',sess.loadFailed.slice(-6));}assert.ok(r.ok,expr+' '+r.value)};
const click=async selector=>ev(`document.querySelector(${JSON.stringify(selector)}).click()`);
const set=async (selector,value)=>ev(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));})()`);
async function start(){sess=await openPage({chrome,profile:path.join(tmp,'profile'),extraArgs:['--disk-cache-size=1','--window-size=390,844']});await sess.goto(srv.url+'/');await until("window.__QT_BOOTED === true && !!document.querySelector('#home-duopan-row button') && !!navigator.serviceWorker.controller")}
async function open(){await click('[data-open="duopan"]');await until("!!document.querySelector('#dp-go')")}
try {
 await start();
 if(oldApp){
   await open(); await click('.dp-tab[data-mode="omen"]'); await set('#dp-q','测试旧版归档');await click('#dp-go');
   verify(await ev("JSON.parse(localStorage.getItem('qintian.hecan.v1')||'[]').some(r=>r.result.input?.question==='测试旧版归档')"),'S02 v137 真实界面写入历史记录');
   await sess.close();sess=null;fs.cpSync(app,servedApp,{recursive:true});await start();
   await until("document.querySelector('script[type=module][src*=boot]')?.src.includes('v=139') && window.__QT_BOOTED");
   await ev("(async()=>{const reg=await navigator.serviceWorker.getRegistration();try{await reg.update()}catch(e){console.warn('测试升级检查失败',String(e))}})()");
   await until(`(async()=>{const c=navigator.serviceWorker.controller;if(!c)return false;return await new Promise(resolve=>{const ch=new MessageChannel();const t=setTimeout(()=>resolve(false),500);ch.port1.onmessage=e=>{clearTimeout(t);resolve(e.data==='qintian-v139')};c.postMessage('QINTIAN_SW_VERSION',[ch.port2]);})})()`);
   verify(await ev("(async()=> (await caches.keys()).includes('qintian-v139'))()"),'S02 v139 实际 Worker 接管同版本缓存');
   verify(await ev("JSON.parse(localStorage.getItem('qintian.hecan.v1')||'[]').some(r=>r.result.input?.question==='测试旧版归档')"),'S02 v137 联网更新至 v139 保留旧存档');
 }
 await ev(`localStorage.setItem('qintian.hecan.v1',JSON.stringify([...JSON.parse(localStorage.getItem('qintian.hecan.v1')||'[]'),{id:'old-snapshot',at:1,mode:'omen',result:{mode:'omen',input:{question:'旧版样例',local:'2026-12-29 10:30',place:'测试地'},charts:[],synthesis:{consensus:{label:'旧档'}}}}]))`);
 // 断网前未进入和参，必须靠预缓存模块闭包而非 Runtime cache。
 await until("(async()=>{const keys=await (await caches.open('qintian-v139')).keys();return keys.some(k=>k.url.includes('hecan/view.js?v=139'))&&keys.some(k=>k.url.includes('hecan/instrument.js?v=139'))})()");
 await sess.close();sess=null;fs.writeFileSync(offline,'1');
 const before=srv.stats.served;await start();await open();
 verify(srv.stats.served===before,'S02 断网首开未访问过的和参模块');
 if(oldApp)verify(await ev("document.querySelector('#dp-hist')?.textContent.includes('测试旧版归档')"),'S02 断网回看真实 v137 记录仍可见');
 await click('[data-hid="old-snapshot"]');
 verify(await ev("document.querySelector('.bh-verdict').textContent.includes('旧版快照') && document.querySelector('#dp-result-owner').textContent.includes('旧版样例')"),'D03 旧历史快照未复算');
 verify(await ev("document.querySelector('#dp-pack').value.includes('originalSnapshot')"),'D03 旧历史原始数据可导出');
 await click('.dp-tab[data-mode="natal"]');await set('#dp-birth-mode','custom');
 await set('#dp-name','测试人物'); await set('#dp-year','2024');await set('#dp-month','2');await set('#dp-day','29');
 await set('#dp-hour','');await click('#dp-go');
 verify(await ev("document.querySelector('#dp-hour').getAttribute('aria-invalid')==='true' && !document.querySelector('#dp-copy')"),'A03 空小时字段标错');
 await set('#dp-hour','11');await set('#dp-city','测试地');await set('#dp-lat','41.8');await set('#dp-lon','123.4');
 await click('#dp-go');
 verify(await ev("document.querySelector('#dp-result-owner').textContent.includes('测试人物') && document.querySelector('#dp-result-owner').textContent.includes('测试地')"),'A02 结果绑定人物和出生地');
 verify(await ev("document.querySelector('#dp-weight-detail').textContent.includes('有效覆盖') && document.querySelector('#dp-pack').value.includes('规则版本')"),'C04 解释与版本可用');
 await set('#dp-day','30');await click('#dp-go');
 verify(await ev("document.querySelector('#dp-day').getAttribute('aria-invalid')==='true' && !document.querySelector('#dp-copy')"),'D01 非法新输入不可导出旧结果');
 await click('.dp-tab[data-mode="omen"]');await set('#dp-q','换工作能否加薪，是否搬家');await click('#dp-go');
 verify(await ev("document.querySelector('#dp-tip').textContent.includes('多个领域') && !document.querySelector('#dp-copy')"),'A05 未确认复合题不起盘');
 await set('#dp-domain','career'); await set('#dp-q','接受调岗');
 await ev("window.__oldSet = Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(k==='qintian.hecan.v1')throw new Error('quota');return window.__oldSet.call(this,k,v)}");
 await click('#dp-go');
 verify(await ev("!!document.querySelector('#dp-retry-save') && document.querySelector('#dp-result-owner').textContent.includes('接受调岗') && !!document.querySelector('#dp-down')"),'D02 存储失败仍显示和导出本次结果');
 verify(await ev("document.querySelector('.bh-action').textContent.includes('不能区分互斥选项')"),'A06 不给互斥选项行动推断');
 const pack=await ev("document.querySelector('#dp-pack').value");
 await ev('Storage.prototype.setItem=window.__oldSet');await click('#dp-retry-save');
 verify(await ev("!document.querySelector('#dp-retry-save') && document.querySelector('#dp-pack').value==="+JSON.stringify(pack)),'D02 仅重试保存不重抽');
 verify(await ev("JSON.parse(localStorage.getItem('qintian.hecan.v1')).filter(r=>r.result.input?.question==='接受调岗').length===1"),'D02 不重复写历史');
 if(sess.exceptions.length)console.error(JSON.stringify(sess.exceptions,null,2));
 verify(sess.exceptions.length===0,'无未捕获浏览器异常');
 console.log('[test-hecan-audit-ui]',checks,'通过');
}finally{if(sess)await sess.close();await srv.close();fs.rmSync(tmp,{recursive:true,force:true})}
