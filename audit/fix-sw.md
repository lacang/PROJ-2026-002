# 修复：SW 注册挂在 load 事件上，动态入口下永不执行

- 日期：2026-12-19
- 范围：仅改 `app/js/main.js`（本次未改 `app/js/boot.js`、`app/sw.js`、未改版本号、未改产品其他逻辑；未提交/推送/部署）
- 症状：完整门禁第 11 步 `verify-offline.mjs` 失败：`sw-not-active (hasReg=false)`、`sw-not-controlling`、38 项预缓存全缺、离线页未接管。

## 根因

`app/js/main.js` 的 SW 注册写在 `window.addEventListener('load', ...)` 回调里（原 1362 行）。但入口是 `app/js/boot.js:41` 的**动态** `import('./main.js?v=136')`，`boot()` 在 `import` 完成后才异步执行；等执行到 main.js 的 `boot()` 走到 SW 注册这段时，页面的 `load` 事件往往已经触发过，`load` 监听器永远不会再回调，`navigator.serviceWorker.register('./sw.js', ...)` 从未被调用，因此 `hasReg=false`，后续 active / controlling / 预缓存 / 离线接管全部连锁失败。手工在页面里执行 `navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})` 可以成功注册，进一步印证问题只在注册调用时机。

## 改动

| 文件:行 | 改动 |
|---|---|
| `app/js/main.js:1362-1373` | 把原 `window.addEventListener('load', ...)` 内的注册逻辑抽成 `registerServiceWorker()`：保留 `register('./sw.js', { updateViaCache: 'none' })`、`.then(reg => reg.update())`，`.catch` 由静默改为 `console.warn('[sw] 注册失败', err)`（留痕，不再假死）。注册时机改为：`document.readyState === 'complete'` 时立即调用；否则 `window.addEventListener('load', registerServiceWorker, { once: true })`。 |

未动部分：`controllerchange` 自动 reload、`shouldSkipAutoReload()` 判断、`reloaded` 防连刷、`reload()` 逻辑全部保留（`app/js/main.js:1353-1361`）；本次未改 `app/sw.js` 的 ASSETS/缓存策略。注意工作区在本次修复前已有他人对 `app/sw.js` 的未提交改动（ASSETS 增 3 个首屏依赖、安装失败 warn、离线回退只对导航请求回退 index.html），非本次修改，未回滚；当前全部门禁通过。

## 验证（Chrome 路径：`/opt/hermes/tools/chromium-1208/chrome-linux64/chrome`）

1. `cp app/js/main.js /tmp/main-check.mjs && node --check /tmp/main-check.mjs`
   - 结果：通过，退出码 0（按仓库纪律用 `.mjs` 副本，避免 `node --check` 对 `.js` 按 CommonJS 解析的假绿灯）。
2. `QT_CHROME=/opt/hermes/tools/chromium-1208/chrome-linux64/chrome node tools/verify-offline.mjs`
   - 结果：**PASS**，退出码 0；`v136，预缓存 38 项`。
   - 证据：在线预热 SW active=true / controller=true / 缓存 49 项，ASSETS 38 项全命中=true，等待 114ms；断网阶段请求 90 次全部被掐断、服务端送出 0 个文件，`controller=true`；离线首屏 DOM 62127B，`#home-sizhu="丙午年 庚子月 丁卯日 辛丑时"`。
3. `QT_CHROME=/opt/hermes/tools/chromium-1208/chrome-linux64/chrome node tools/verify-browser.mjs`
   - 结果：**PASS**，退出码 0；首页 675ms + 逐页巡检 12/12 页 + 复入 3 页（v136）；SW 已接管（28ms），页面不再被 controllerchange 重载。
4. `node tools/check-modules.mjs`
   - 结果：**PASS**，退出码 0；83 个文件 ESM 语法通过，203 条相对 import 全部命中（0 断链 / 0 缺导出）。

## 剩余问题

- `verify-browser` 仍提示 1 个 `qt-skeleton` 异步区块未完成（脚本明确仅提示不阻断）与 `favicon.ico` 404（浏览器自动请求、站点未提供，忽略）；均为修复前既有提示，与 SW 注册无关。
- `verify-offline` 在线预热阶段缓存共 49 项 > ASSETS 38 项，多出的条目应为历史版本遗留缓存；门禁只要求 `⊇ ASSETS 全集`，当前已满足，未做清理。
- 工作区修复前已有其他未提交改动（含 `app/js/main.js` 中与 SW 无关的 `applyCodeCfg`、`codeInfo`、`renderHistory` 等改动，以及 `app/sw.js` 的 ASSETS/缓存策略改动），本次未回滚、未触碰；本次只改 `app/js/main.js` 上述 1362-1373 行并新增本 note。
