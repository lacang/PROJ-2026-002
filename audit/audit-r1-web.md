# 钦天监 · Web / PWA 审计（R1）

- 审计员：A3（只读审计，不修代码）
- 项目根：`/opt/data/work/qintianjian`
- 版本：`app/sw.js CACHE = qintian-v136`、`index.html ?v=136`（与 `README.md` 的 v136 一致）
- 日期：2026-12-19
- 方法：关键路径源码通读 + 静态资源/版本/ASSETS 一致性脚本 + 仅 Node 可跑的检查。未运行需要 Chrome 的脚本（本机无 Chrome）。
- 限制：本报告为中途交付版；浏览器交互、真机、完整 a11y/对比度/性能测量未完成，见 §4。

---

## 1. 覆盖清单

| 范围 | 状态 | 说明 |
|---|---|---|
| `app/index.html` | 已读 | 全文件已读；页面壳、tabbar、弹层、启动兜底、nomodule/noscript |
| `app/sw.js` | 已读 | 全文件已读；CACHE、ASSETS、install/activate/fetch 策略 |
| `app/js/main.js` | 已读 | 全文件已读；路由、懒加载、时间条、复现码、案例、绑定、启动 |
| `app/js/state.js` | 已读 | 全文件已读；BIRTH、cfg、localStorage、时间口径入口 |
| `app/js/geo.js` | 已读 | 全文件已读；地点中心、定位、城市检索 |
| `app/js/solartime.js` | 已读 | 全文件已读；真太阳时/日出日落/行星时 |
| `app/js/ritual.js` | 已读 | 全文件已读；三幕式 GATES |
| `app/js/cast.js` | 已读 | 全文件已读；摇钱/天机/手录、真太阳时开关、四柱回显 |
| `app/js/sharecode.js` | 已读 | 全文件已读；QT1/QT2 码、配置标志、时区快照 |
| `app/js/cases.js` | 已读 | 全文件已读；案例存取、导入导出、限额 |
| `app/js/errors.js` | 已读 | 全文件已读；错误边界、全局捕获、loading |
| `app/js/boot.js` | 已读 | 全文件已读；启动 watchdog |
| `app/js/force-refresh.js` | 已读 | 全文件已读；版本读取、清缓存、强刷 |
| `app/js/placeui.js` | 已读 | 全文件已读；地点胶囊与选点弹层 |
| `app/js/qintian.js` | 部分已读 | 已读首页计算与天时卦、重量任务调度；其余未逐行 |
| `app/js/classic/classicview.js` | 已读 | 全文件已读；四入口、八步阅读、手记、详情、事件 |
| `app/js/classic/feed.js` / `feed-state.js` | 已读 | 全文件已读；遇见面板、手势、标记迁移 |
| `app/js/classic/classic-core.js` / `classic-schema.js` / `classic-registry.js` | 部分已读 | 读接口清单、schema 契约、注册；核心实现与 `reading.js` 未逐行 |
| `app/js/classic/lunyu-data.js` | 抽样 | 134KB 生成数据，抽查 meta/debates/topics/corrections |
| `app/js/tarotview.js` | 已读 | 全文件已读；牌桌、落位、复现码、图鉴、结果页 |
| `app/js/tarotdeck-sb.js` / `tarotdeck-hist.js` | 已读 | 全文件已读；牌组注册与资源目录 |
| `app/js/baziview.js` / `qimenview.js` / 其他约 40 个 view | 未逐行 | 仅通过 import 图/静态检查与 grep 抽查；未做逐页浏览器验证 |
| `app/css/*.css` | 抽样 | 读全局变量、部分 media query、faint 色与 focus 规则；未做完整视觉/对比度测量 |
| `app/manifest.webmanifest` / `icons/` | 已测（静态） | 图标存在（192/512/1024）；start_url/scope 为相对路径 |
| `app/assets/` | 已测（静态） | 6 套塔罗目录张数 78/78/78/78/73/22，与注册逻辑一致；coin/moon 存在；共 78MB |
| `app/vendor/` | 已测（静态） | `liuyao-core.js` 2.63MB；`three.module.js` 1.27MB；均存在；版本 import 命中 |
| `tools/check-modules.mjs` | 已测 | PASS：83 文件 / 202 条相对 import / 0 断链 / 0 缺导出 |
| `tools/test-classic.mjs` | 已测 | PASS：76 项 |
| `tools/test-classic-feed.mjs` | 已测 | PASS：45 项 |
| `tools/check-topics.mjs` | 已测 | FAIL：缺少外部 `../论语思想单元候选库/_build/topics.json` |
| `tools/score-regression.mjs` | 已测 | FAIL：5,088 / 393,216 逐盘不一致，断言失败 0 |
| Chrome 脚本（`test-classic-ui`、`test-classic-feed-ui`、`test-force-refresh-ui`、`verify-browser`、`verify-offline`） | 未测 | 本机无 Chrome；按任务要求不运行 |
| 移动端真机 / iOS Safari / 微信内置浏览器 | 未测 | 无真机与环境 |

---

## 2. 测试基线

```text
node tools/check-modules.mjs
  [check-modules] 83 个文件 ESM 语法通过；202 条相对 import 全部命中（0 断链 / 0 缺导出）
  PASS (exit 0)

node tools/test-classic.mjs
  经典板块自测全部通过（76 项）
  PASS (exit 0)

node tools/test-classic-feed.mjs
  遇见板块自测全部通过（45 项）
  PASS (exit 0)

node tools/check-topics.mjs
  主题标签正式数据校验
    ✗ 找不到 _build/topics.json
  FAIL (exit 1)

node tools/score-regression.mjs
  扫描：合法盘 49152，判读 393216 条
  逐盘对齐：388128 通过 / 5088 不一致
  断言 435460 条，失败 0 条
  RESULT: FAIL (exit 1)
```

静态一致性补充：

- 版本号：`app/index.html` 8 处 `?v=136`；`app/js/**` + `app/css/**` 共 291 处 `?v=136`；`app/sw.js:12` 为 `qintian-v136`；未发现 `?v=135` 等旧版本残留。
- SW ASSETS 实体存在性：所有 `./...` 条目在磁盘上存在。
- 塔罗资源张数：`cards` 78、`cards-sb` 78、`cards-marseille` 78、`cards-vieville` 78、`cards-visconti` 73、`cards-wirth` 22，与 `tarotdeck-hist.js:62-84` 的过滤规则一致。
- manifest 相对路径、图标引用存在。

---

## 3. 发现列表

### A3-01 · P1 · 「真太阳时」开关不驱动实际排盘，界面状态与实际结果脱节

- **文件:行**：`app/js/cast.js:121-155`（点击开关只写 `cfg.apparentSolarTime`）、`app/js/cast.js:174-181`（`applyTst()` 被调用但返回值被忽略）、`app/js/state.js:260-268`（实际排盘入口 `panTimeArgs()` 读取的是 `cfg.trueSolarTime`）、`app/js/state.js:18`/`app/js/main.js:450-454,515-516`（配置与复现码仍走 `apparentSolarTime`）。
- **证据/复现**：
  - 全仓 grep：`cfg.trueSolarTime` 只在 `state.js` 读取，没有任何赋值入口；`cfg.apparentSolarTime` 由起卦页开关写入，但 `panTimeArgs()` 不使用它。
  - 实际排盘链路：`main.js:899-908`（`goPan`）→ `panTimeArgs(d)` → `cfg.trueSolarTime !== false`（恒 true）；天机/手录回显 `cast.js:185-195` 也走 `panTimeArgs()`，同样不读 `apparentSolarTime`。
  - 因此用户点「关：按钟表北京时间」后，开关只改变 UI 文案与 `cfg.apparentSolarTime`，盘面仍按真太阳时折算；点「开」也不会改变盘面。
- **影响**：用户以为关闭了真太阳时，实际六爻/梅花等「时刻类」排盘仍按真太阳时计算；同一时刻在开关两态下得到相同盘，但界面文案与时间口径说明可能互相矛盾。复现码携带的 `apparentSolarTime` 也不能代表真正参与计算的配置。
- **修复建议**（建议归属 app）：统一为一个开关（若保留 `cfg.apparentSolarTime`，则 `panTimeArgs()`/`binaryArgs()` 必须读它；若以 `cfg.trueSolarTime` 为准，则起卦页开关应写它并删掉 `applyTst` 死路径），复现码随之编码同一个字段。
- **验证方法**：浏览器内选一个已知时刻，分别开/关「真太阳时」，记录 `timeBasis(ts)` 与天机回显四柱、六爻盘面；关后应显示「未折真太阳时」且与未校正钟面一致；补一条断言 `panTimeArgs()` 在 `apparentSolarTime=false` 时返回 `trueSolarTime:false` 的 Node 测试。

### A3-02 · P1 · SW 核心 ASSETS 缺 3 个首屏依赖；networkFirst 对 JS/CSS 也回退 index.html；install 静默吞 404

- **文件:行**：`app/js/qintian.js:11-13`（静态 import `todaycard.js`、`rhythmview.js`、`tianxiangcalendar.js`）、`app/sw.js:15-57`（ASSETS 无这三项）、`app/sw.js:88`（`caches.match(e.request).then(hit => hit || caches.match('./index.html'))` 对非导航请求同样回退）、`app/sw.js:59-65`（`c.add(u).catch(() => null)` 逐条吞错）。
- **证据/复现**：
  - 自写 Node import 闭包检查（从 `boot.js/main.js/errors.js/state.js/qintian.js/skyview.js` 出发）得到 16 个首屏文件，其中 `js/rhythmview.js`、`js/tianxiangcalendar.js`、`js/todaycard.js` 不在 ASSETS；其余均在。
  - `sw.js` 注释称「核心壳能画出首页 + 起一卦 + 打开案例库 + 天象条所必需的文件」，与实际不符：这三个文件是首页 `qintian.js` 的静态依赖，缺任一则首页启动模块图断裂。
  - `networkFirst` 在缓存未命中时对 `.js` / `.css` 也返回 `index.html`；离线或缓存缺失时，JS 请求会拿到 HTML（模块 MIME/语法错误），而不是正确的网络错误/友好提示。
  - `install` 用逐条 `add().catch(() => null)`，某个 ASSETS 404 时 SW 仍安装成功、无任何用户可见信号；这与 `AGENTS.md` §6「SW 预缓存 all-or-nothing」的既有门禁约定相反。
- **影响**：离线承诺依赖运行期 `networkFirst` 的偶然缓存；首次安装未预热、SW 升级边界或上述 3 个文件未被成功缓存时，首页启动会出现模块加载失败/白屏类错误。更严重时，缓存缺项会被静默掩盖，直到离线才暴露。
- **修复建议**（建议归属 app/ops）：把 `todaycard.js`、`rhythmview.js`、`tianxiangcalendar.js` 纳入 ASSETS，或改为构建脚本从静态 import 闭包自动生成 ASSETS；`networkFirst` 只对 `request.mode === 'navigate'` 回退 `index.html`，其余返回错误响应；install 至少记录失败项（本地自用可在控制台/扩展诊断暴露），并让离线门禁断言 import 闭包 ⊆ ASSETS。
- **验证方法**：`node tools/check-modules.mjs` 之外再跑 import 闭包 vs ASSETS 的脚本；无 Chrome 环境可用静态断言；有 Chrome 时在清空 CacheStorage、仅完成 SW install 后断网重载，断言首页模块全加载。

### A3-03 · P2 · 导入案例保留任意 `id`，历史列表 `data-id` 未转义（XSS 入口）；损坏案例数组可击穿历史页

- **文件:行**：`app/js/cases.js:219-229`（导入时 `id: String(item.id || '')`）、`app/js/main.js:854-855`（`<div class="h-item ..." data-id="${c.id}">`）、`app/js/cases.js:31-36`（`read()` 仅检查 `Array.isArray`）、`app/js/main.js:845-868`（`loadCases()` 使用）。
- **证据/复现**：
  - `inspectBundle()` 对 `kind`/`code` 有校验，但 `id` 原样保留；导入文件 `cases:[{id:'x" onmouseover="alert(1)', kind:'liuyao', code:'...' }]` 后进入「案例」页，`c.id` 直接插入双引号属性，会逃逸 `data-id` 属性。
  - 同一入口也被 localStorage 污染面影响：`qintian.cases.v2` 写入 `[null]` 时，`loadCases()` 的 `sort((a,b)=>(b.createdAt||0)-...)` 对 `null.createdAt` 抛 TypeError，导致案例页渲染失败（全局错误捕获只会给顶部错误条，页面仍不可用）。
  - 已确认 `title` / `note` / `sub` 在渲染时经过 `escapeHtml`，问题集中在 `id` 与顶层数组形状校验。
- **影响**：用户导入一份被篡改的案例 JSON（或同源脚本污染 localStorage）可在点击/悬停时执行脚本；损坏数据会让案例页不可用。自用项目威胁面有限，但属于用户可见输入路径的注入/边界校验缺口。
- **修复建议**（建议归属 app）：导入时对 `id` 做白名单/长度/字符校验（或丢弃后重新生成）；渲染层对 `data-id` 也做属性转义；`read()` 过滤非对象条目并补齐 `id/kind/code` 形状。
- **验证方法**：Node 单测 `inspectBundle` 拒绝含引号的 id，或 `renderHistory` 输出中 `data-id` 被转义；浏览器导入恶意 JSON 后元素属性值为字面量；localStorage 注入 `[null]` 后案例页仍能显示错误提示且不抛未捕获异常。

### A3-04 · P2 · 观心错误边界的容器目标写错，渲染异常后页面可能永久卡在错误态

- **文件:行**：`app/js/classic/classicview.js:1130-1131`（`guard(__renderClassic, ..., '#view-classic')`、`guard(__renderClassicDetail, ..., '#view-classic')`）、`app/js/main.js:292-300`（切换到 classic 时的重渲染逻辑）。
- **证据/复现**：
  - `guard(fn, title, sel)` 在 `errors.js:246-260` 中抛错时会把 `sel` 指向元素 `innerHTML` 替换为错误块。`renderClassicDetail` 的容器本应是 `#classic-detail-body`（或 `#view-classic-detail`），现在却替换整个 `#view-classic`。
  - 渲染主视图抛错时，`#view-classic` 被整体替换，`#classic-body` 被移除；`guard` 返回的 HTML 又被 `main.js:294` 赋给已经脱离文档的 `b`，用户看到的是错误块。
  - 之后再次切到观心：`main.js:293-300` 中 `$('#classic-body')` 为 null；`VM.classic` 已存在，因此既不执行 `b.innerHTML = ...`，也不走 `loadView('classic')` 重载路径；观心页无法恢复，只能整页刷新。
  - 同理，详情页渲染异常会错误清空观心主视图。
- **影响**：任何一次观心渲染异常（数据异常/运行时异常）后，观心入口进入不可恢复的错误态；不会白屏整个应用，但该模块在刷新前不可用。
- **修复建议**（建议归属 app）：`renderClassic` 的目标改为 `#classic-body`（或保留 `#view-classic` 但失败后要允许下一次 `loadView` 重建）；`renderClassicDetail` 的目标改为 `#classic-detail-body` / `#view-classic-detail`。并让 `switchView` 在 `#classic-body` 缺失时重新创建/重载模块。
- **验证方法**：在 Node/browser 中让 `renderClassic`/`renderClassicDetail` 抛错后切走再切回，断言容器存在且二次渲染成功；或直接检查 `guard` 的 selector 与容器 ID 一致。

### A3-05 · P2 · Node 测试基线为红：score-regression 基线过期；check-topics 依赖仓外路径

- **文件:行**：`tools/score-verify-v2/legacy/verdict.orig.mjs:37-38`（旧六冲/六合名单）、`app/js/verdict.js:41-42`（当前名单，含「天雷无妄/雷天大壮」及修正后的六合名单）、`tools/score-regression.mjs:24-32,183-184`；`tools/check-topics.mjs:27-28,35-40`。
- **证据/复现**：
  - `node tools/score-regression.mjs`：`逐盘对齐：388128 通过 / 5088 不一致`、`断言 435460 条，失败 0 条`、`RESULT: FAIL`（exit 1）；样例全部为 `domainId: love`。生产 `verdict.js` 已使用 v122 修正的十卦六冲名单，而 `verdict.orig.mjs` 仍只有八纯卦旧名单，测试的「原版信号 + 共享去重」基线与生产规则不再同口径，属于基线过期/未随 v122 更新。
  - `node tools/check-topics.mjs` 在仓库根下查找 `../论语思想单元候选库/_build/topics.json`（`tools/check-topics.mjs:27`），本机/当前工作区只有项目根，没有该同级目录，故直接 `exit 1`，32 项校验未执行。
- **影响**：这两个 Node 检查不能作为「当前产品数据/评分基线通过」的证据；AGENTS 中把 `check-topics` 列为合规门禁，但当前环境无法运行；`score-regression` 不接入 `gates.sh`，其红则长期不被发现。
- **修复建议**（建议归属 core/ops）：把 `verdict.orig.mjs` 的名单同步到 v122 口径并在测试注释中记录基线更新时间；或将 `score-regression` 的基线改为从当前规则生成的可验证快照。`check-topics` 改用仓内路径/带出处的数据源，或明确标记为「需候选库工作区」的 non-CI 检查并在缺目录时给出可操作的 skip 说明。
- **验证方法**：同步名单后重跑 `node tools/score-regression.mjs` 应 PASS；在具备候选库的目录跑 `node tools/check-topics.mjs` 32 项通过；在 CI 环境固定不依赖外部目录的路径。

### A3-06 · P2 · 塔罗「自由牌阵」保存的复现码退化为内建牌阵，无法还原自由落位

- **文件:行**：`app/js/tarotview.js:57-71`（`spreadObj()`：`state.spread === 'free'` 时 `id:'free'`、`count: state.freeCount`）、`app/js/tarotview.js:691-707`（`tarotCodeInfo()`：`const si = Math.max(0, TAROT_SPREADS.indexOf(sp))`）、`app/js/tarotview.js:710-716`（`restoreTarot()`：只认 `TAROT_SPREADS[spreadIndex]`，并要求 `cardsArr.length === sp.count`）。
- **证据/复现**：
  - `FREE_ID='free'` 不在 `TAROT_SPREADS`（`tarotview.js:52` 从 `BUILTIN_SPREADS` 筛选），`indexOf(sp)` 为 -1，经 `Math.max(0, -1)` 变成 `0`，即复现码把自由牌阵写成第一个内建牌阵。
  - `liuyao-core/src/cards/spreads.ts:12-14` 的第一个牌阵为 `single`（`count: 1`）；默认 `state.freeCount = 3`（`tarotview.js:88-89`），`restoreTarot` 因 `cardsArr.length(3) !== sp.count(1)` 返回 `false`，`main.js:779-780` 弹「牌局还原失败」。若自由牌阵恰好 1 张，则会恢复成「单张日抽」，自由落位的坐标/牌阵身份丢失。
  - 自动留档走同一 `tarotCodeInfo()`（`main.js:528-540`），所以自由牌阵的案例也无法从案例库重新打开。
- **影响**：v130 新增的自由牌阵无法通过复现码/案例库复现，用户精心摆放的位置与牌阵结构丢失；与产品「码=可复现」契约不符。
- **修复建议**（建议归属 app）：`tarotCodeInfo` 对 `state.spread === 'free'` 写入专用标记（如 `deckId` 之外增加 `free:true`、`freeCount`、牌位坐标），`restoreTarot` 识别并恢复 `state.spread='free'`、`freeCount` 与 `positions`；如暂不支持自由牌阵复现，至少禁止生成码/保存案例时显式提示，不能退化成另一个牌阵。
- **验证方法**：浏览器内自由牌阵放 3 张 → 复制复现码 → 清状态后粘贴，应还原 3 张及落位，而不是报「牌局还原失败」；自动留档的案例同样可打开。

---

## 4. 未验证 / 待验证项

1. **浏览器交互与真实渲染**：未运行 `test-classic-ui.mjs`、`test-classic-feed-ui.mjs`、`test-force-refresh-ui.mjs`、`verify-browser.mjs`、`verify-offline.mjs`；所有 DOM 行为、指针手势、SW 离线、二次进入均为静态推断。
2. **移动端布局与可访问性（本轮未完成完整审计）**：已静态看到 `index.html:5` 的 `maximum-scale=1.0, user-scalable=no`、多处 `outline:none` 与 `--ink-faint`（#6b747c）对背景 `#0e1113` 对比度约 3.98:1（低于普通文字 4.5:1）；但未做逐页视觉、键盘焦点、屏幕阅读器、触控区测量，未列为正式发现，待下一轮确认。
3. **`--ink-faint` / 朱砂等在具体组件上的使用与对比度**：只做了颜色对背景的近似计算，未结合字号/使用场景逐项判定。
4. **SW 离线实测**：A3-02 的 3 个缺失依赖在不同首访时序下是否一定导致用户可见故障，需 Chrome/CDP 实验确认；当前仅静态证明 ASSETS 不覆盖依赖闭包。
5. **真机（iOS Safari / 微信）**：PWA 安装、SW 更新、输入聚焦放大、键盘遮挡均未测。
6. **历史 audit2/audit3 结论**：本轮只把其当作线索，未逐条对照修复；v136 之后的新行为（如 `cfg.trueSolarTime` 与开关脱节、塔罗自由牌阵）未见于已有审计记录。
7. **性能测量**：未测首屏请求数、gzip 后体积、2.63MB vendor 解析耗时、1Hz `updateHome` 的耗电/内存；仅确认 `main.js` 首屏懒加载结构与 idle 预热存在，不能据此下性能结论。
8. **`app/js` 其余约 40 个 view 的逐行实现**：未逐页核对 XSS/undefined/监听器泄漏；有静态 import/版本检查通过，但这不等于实现正确。

---

## 5. 结论摘要（最高风险 3 条）

1. **A3-01（P1）真太阳时开关是“假开关”**：UI 写 `cfg.apparentSolarTime`，实际排盘读 `cfg.trueSolarTime` 且全仓无赋值入口；用户关闭后仍按真太阳时排盘，时间口径说明与实际计算不一致。
2. **A3-02（P1）离线核心壳名不副实**：`todaycard.js`/`rhythmview.js`/`tianxiangcalendar.js` 三个首屏静态依赖不在 SW ASSETS；`networkFirst` 还对 JS/CSS 回退 `index.html`，install 吞 404。正常在线预热可能掩盖问题，但离线/升级边界不可靠。
3. **A3-03 / A3-06（P2）用户输入与复现契约边界**：导入案例 `id` 未转义可导致 HTML 属性注入；塔罗自由牌阵复现码会退化成 `single` 牌阵，默认 3 张时直接还原失败。另 A3-05 的 Node 测试基线已红（score-regression 5088 条不一致、check-topics 缺外部数据），当前“全绿”不能作为基线证明。
