# 修复：CDP 启动时 `/json/list` page target 竞态

- 日期：2026-12-19
- 范围：仅改 `tools/lib/cdp.mjs`（未改产品代码、`tools/lib/browser.mjs`、未提交/推送/部署）
- 症状：门禁第 6 步偶发 `CDP /json/list 里没有 page target`，重跑 `node tools/verify-browser.mjs` 可过。

## 改动

| 文件:行 | 改动 |
|---|---|
| `tools/lib/cdp.mjs:40-51` | 新增竞态说明与常量：page target 总等待 15s、轮询间隔 100ms、单次 `/json/list` 请求上限 2s（并受剩余总预算约束）。 |
| `tools/lib/cdp.mjs:54-91` | 新增内部 `waitForPageTarget()`：循环请求 `/json/list`，直到出现 `type === 'page'` 且带 `webSocketDebuggerUrl` 的 target；单次请求失败继续重试，但记录最近错误与最近一次成功读取的 target 列表。超时抛出的错误包含：等待秒数、轮询次数、最近一次 HTTP/连接错误、最近一次 target 摘要（空数组 / 非数组 / 各 target 的 type 及是否缺 `webSocketDebuggerUrl`），并保留 `cause`。 |
| `tools/lib/cdp.mjs:186-198` | `openPage()` 改用 `waitForPageTarget()`；失败时先优雅关闭已启动的 Chrome、附上 `stderr` 尾部 800 字符，再抛错，避免残留子进程。`launchChromeCdp`、`CDP` 的公共接口与语义未变。 |

说明：Chrome 未启动仍由 `launchChromeCdp` 的 `error`/`readyTimeoutMs` 直接拒绝；DevTools 端口始终无响应的错误文本会进入最终超时错误，不会被吞掉。

## 验证（Chrome 路径：`/opt/hermes/tools/chromium-1208/chrome-linux64/chrome`）

1. `node --check tools/lib/cdp.mjs`
   - 结果：通过（无输出，退出码 0）。
2. `QT_CHROME=/opt/hermes/tools/chromium-1208/chrome-linux64/chrome node tools/verify-browser.mjs`（第 1 次）
   - 结果：`PASS`，退出码 0；首页 568ms，逐页巡检 12/12 页 + 复入 3 页（v136）。
   - 备注：输出仍提示「SW 未在 12s 内接管」（验收脚本把它记为提示、不阻断；见下方离线项）。
3. 同上命令（第 2 次）
   - 结果：`PASS`，退出码 0；首页 580ms，逐页巡检 12/12 页 + 复入 3 页（v136）。
4. `QT_CHROME=/opt/hermes/tools/chromium-1208/chrome-linux64/chrome node tools/verify-offline.mjs`
   - 结果：`FAIL`，退出码 1，10 项失败；**不是本次 CDP 竞态错误**（没有 `page target` 报错，`openPage` 两次都成功连上）。
   - 主要失败：`sw-not-active`（hasReg=false, active=false）、`sw-not-controlling`、`precache-missing`（38 项未进缓存，缓存共 0 项）、断网阶段 `offline-not-controlled` 及关键区块为空。
   - 判断：该脚本在同一环境中无法让 Service Worker 注册/激活；与本文件只改的 page target 等待无关（`verify-browser` 用同一 `openPage` 两次通过，且其同样提示 SW 未接管）。本次未据此修产品代码或 SW，留待单独排查。
5. `node tools/check-modules.mjs`
   - 结果：`PASS`，退出码 0；83 个文件 ESM 语法通过，202 条相对 import 全部命中（0 断链 / 0 缺导出）。

## 结论

启动竞态已消除：`openPage` 在 Chrome 打印 DevTools 端点后轮询 `/json/list`，等到可用 page target 才连接；超时路径保留端口错误、target 列表与 Chrome stderr 诊断。`verify-browser` 连续 2 次通过，静态模块检查通过；`verify-offline` 因本机 SW 未激活而失败，已如实记录。
