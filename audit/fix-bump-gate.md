# 修复：release 阶段 2 的 gate 3 按旧设计检查，与 v134+ 核心壳预缓存设计不一致

- 日期：2026-12-19
- 范围：仅改 `app/sw.js`（ASSETS 补 5 条核心壳静态依赖）与 `tools/_bump_impl.py`（gate 3 重写）；未改 `tools/bump-version.sh` 参数/其他闸门，未改产品代码，未改版本号，未提交/推送/部署。
- 症状：`bash tools/release.sh 136 137` 阶段 2 失败，`gate 3` 报「import 闭包不在 sw.js 预缓存」。实际是 v134+ 起 SW 设计为「核心壳预缓存、视图模块按需加载/运行时缓存」，而 gate 3 仍要求所有 `app/js` 文件（含懒加载视图）都在 ASSETS。

## 根因

1. SW 侧：`main.js` 的 `CORE_KEYS` 动态加载了 `classical.js`、`reading.js`，`panview.js` 静态 import 了 `jingzhuanview.js` / `readingview.js` / `najiaview.js`，但 5 个文件都没进 ASSETS，核心壳闭包实际上缺口（不只是门禁口径问题）。
2. 门禁侧：旧 gate 3 用 `re.findall(r"['\"](\.[^'\"]+)['\"]", sw)` 从 **整个 sw.js** 抓相对字符串当 ASSETS，再遍历 `app/js` 下**所有** .js（含 lazy 视图）要求其所有 import（连动态 `import()`）都在 ASSETS。既混入了 ASSETS 块以外的字符串，也把懒加载设计判成错误。

## 改动

| 文件:行 | 改动 |
|---|---|
| `app/sw.js:46-50` | ASSETS 增 5 条（版本 137）：`classical.js`、`reading.js`、`jingzhuanview.js`、`readingview.js`、`najiaview.js`；仅此 5 行，未加注释。未改 SW 其他策略/CACHE/安装逻辑。 |
| `tools/_bump_impl.py:57-235` | gate 3 重写为「核心壳 import 闭包」：① `_array_block` 按括号配对只取 `const ASSETS = [...]` 数组块（跳过字符串/注释里的括号与相对字符串）；② `_array_block` 取 `js/main.js` 的 `CORE_KEYS` 数组，要求每个 `js/<key>` 在 ASSETS；③ 只对 ASSETS 内的 `.js` 检查**静态** `import/export ... from` 与 `import '...'`（正则允许跨多行，先 `_js_code_without_comments` 去注释防误判），目标必须也在 ASSETS；④ 不再检查懒加载视图，也不再要求动态 `import()` 目标进 ASSETS；⑤ 任一项缺失仍 `fail.append` → `exit 1`，报错标明「核心壳 CORE_KEYS 模块未进入 sw.js 预缓存」/「核心壳 import 闭包不在 sw.js 预缓存」并列出缺失文件。 |

未动：`bump-version.sh`、其余闸门、参数语义、卫生闸与语法自检；旧版为 `python3 _bump_impl.py <APP_DIR> <OLD> <NEW>`，本次仍按该接口使用。

## 验证（均实际执行）

1. `python3 tools/_bump_impl.py app 136 137`
   - 结果：**通过，退出码 0**。`[bump] 改写 0 个文件 v136 -> v137`（当前已是 137，无 136 残留）；`[gate3] 核心壳 import 闭包校验通过（SW ASSETS 44 条，CORE_KEYS 19 项，静态 import 0 缺项）`；`[all gates] 三闸门 + 卫生 + 语法全部通过，可以部署`。
2. 独立 Node 复核脚本（`/tmp/check-core-closure.mjs`，不依赖 Python 实现）：解析 ASSETS 数组块与 CORE_KEYS，扫描 ASSETS 内 JS 的静态 import（含多行），动态 `import()` 不强制
   - 结果：**退出码 0**。`ASSETS 条目: 44；JS 文件: 36`、`CORE_KEYS: 19 项；缺失: 0`、`静态 import 检查: 68 条；缺失: 0`。
3. 故障注入（临时目录 `/tmp/qt-gate-test`，未触碰仓库代码）
   - 动态 `import('./lazy.js')` 且 lazy.js 不在 ASSETS：**PASS，退出码 0**（按设计不强制）。
   - `a.js` 静态 `import './b.js'` 且 b.js 不在 ASSETS + CORE_KEYS 含未预缓存的 `c.js`：**FAIL，退出码 1**，两条错误分别列出 `js/c.js` 与 `js/a.js -> js/b.js`。
4. `node tools/check-modules.mjs`
   - 结果：**PASS，退出码 0**；83 个文件 ESM 语法通过；203 条相对 import 全部命中（0 断链 / 0 缺导出）。
5. `QT_CHROME=/opt/hermes/tools/chromium-1208/chrome-linux64/chrome node tools/verify-offline.mjs`
   - 结果：**PASS，退出码 0**；`v137，预缓存 43 项`。在线预热 SW active=true / controller=true / 缓存 49 项，ASSETS 43 项全命中=true，等待 97ms；在线首屏 DOM 56530B、服务端送出 134 个文件；断网阶段请求 90 次全部被掐断、服务端送出 0 个文件，controller=true；离线首屏 DOM 62127B，`#home-sizhu="丙午年 庚子月 丁卯日 辛丑时"`。
   - 条目数说明：修前 38 项、修后 43 项（新增 5 项）；脚本 `readSwAssets()` 只匹配 `'./'` 后有内容的路径，`./` 空路径被过滤，所以显示 43 而 ASSETS 数组实际 44 条。**断言未变化，无条目数断言失败**。

## 风险与边界

- ASSETS 增加 5 个核心模块，首访预缓存体积略增；这是补齐真正核心壳闭包所必需，未新增预缓存策略。
- gate 3 只保证「ASSETS 内文件及其静态 import」与「CORE_KEYS 入口」完整；**懒加载视图自身**的静态依赖仍不在门禁范围内（按设计离线需先在线打开一次），若以后有视图被改为静态 import 进核心壳，门禁会因 ASSETS 内静态 import 缺失而红。
- 未来 bump 时 `_bump_impl.py` 仍会全量替换 `?v=OLD`，5 条新条目会随版本一起更新；ASSETS 块解析基于 `const ASSETS = [...]` 与括号配对，若有人改成非数组字面量（如 `new Set`）门禁会显式报「未找到」并硬失败。
- 未运行完整的 `tools/release.sh` / `tools/gates.sh`，未提交/推送/部署；工作区在本次修改前已有大量其他未提交改动，本次仅改上述两文件的指定位置并新增本 note。
