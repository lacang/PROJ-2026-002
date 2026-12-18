# 钦天监 · 工程 / Ops 审计报告（A4 · 第一轮）

- 审计员：A4（只做审计，未修改项目源码；本报告是唯一新增文件）
- 仓库：`/opt/data/work/qintianjian`
- HEAD：`78b86b1`（`main`，`origin/main` 同点）；写报告前 `git status --short` 为空
- 审计日期：2026-12-19
- 边界：仅做 Ops / 构建 / 发布 / 门禁 / 文档 / 依赖许可审计，不评审算法与视觉正确性；未运行任何需要 Chrome 的门禁

---

## 1. 覆盖清单

已读 / 已核对：

- 文档：`AGENTS.md`、`README.md`、`00_产品方向与路线图.md`、`CHANGELOG.md`（最近版本段）、`技术债.md`
- 工程入口：`tools/gates.sh`、`tools/release.sh`、`tools/deploy.sh`、`tools/bump-version.sh`、`tools/_bump_impl.py`、`tools/release-record.mjs`、`tools/test-core.sh`
- 其它工具：`tools/check-modules.mjs`、`tools/check-topics.mjs`、`tools/build-vendor.mjs`、`tools/check-vendor.mjs`、`tools/test-gates.mjs`、`tools/aipack-snapshot-check.mjs`、`tools/ai-pack-sample.mjs`、`tools/lib/browser.mjs`
- 测试入口：`v91_src/check_sharecode_v2.mjs`、`v91_src/check_tarot_data.mjs`、`v91_src/check_tarot_view.mjs`、`v91_src/check_tarot_v119.mjs`、`v91_src/check_tarot_v120.mjs`、`_lnsrc/ln_stub_test/build.sh`
- CI / 部署：`.github/workflows/gates.yml`、`.github/workflows/deploy-pages.yml`
- 包与构建：`liuyao-core/package.json`、`liuyao-core/package-lock.json`、`liuyao-core/tsup.config.ts`；仓库根**没有** `package.json`
- 发布证据：`releases/v121.json` … `releases/v128.json`、`releases/v126-candidate.sha256.json`
- 历史审计：`audit2/r1_time.md`、`audit2/r3_vedic.md`、`audit2/r4_bazi.md`、`audit2/fix_bazi.md`、`audit2/fix_bundle.md`、`audit2/fix_time.md`、`audit3/r4_errors.md`、`audit3/r6_compat.md`
- 当前产物与线上：`app/sw.js`、`app/index.html`、GitHub repo/Pages/API、当前 git 远端与 Actions 运行摘要
- 工程卫生：`.gitignore`、tracked 文件体积、`node_modules`/`dist` 跟踪状态、常见 token/私钥模式扫描

未深读：核心算法正确性、UI 交互与视觉、`tools/score-verify*` 全部证据文件、`audit2/audit3` 全部逐条结论（只核对与 Ops / 发布 / 未关闭项相关的部分）。

---

## 2. 命令 / 测试基线

以下结果均为本轮在本机实跑（用户提示「本机无 Chrome」，`CHROME_PATH` 为空，`google-chrome`/`chromium` 等均不存在；浏览器门禁未跑）：

| 命令 | 结果 | 关键输出 |
|---|---|---|
| `git status --short` | 空 | 工作树干净 |
| `git log -5 --oneline` | 正常 | `78b86b1 更新线上入口与当前版本号`；前有 v133–v136 提交 |
| 版本号 | v136 | `app/sw.js:12` = `qintian-v136`；`app/index.html` = `?v=136`；`app` 下 `?v=136` 共 259 处；README 当前版本 v136 |
| `node tools/check-modules.mjs` | PASS (0) | 83 个文件；202 条相对 import，0 断链 / 0 缺导出 |
| `node tools/test-classic.mjs` | PASS (0) | 76 项 |
| `node tools/test-classic-feed.mjs` | PASS (0) | 45 项 |
| `node tools/build-vendor.mjs --check`（两次） | PASS (0) | locale 裁剪正常；`check-vendor` 580 次调用 / 29 个函数 / 20 个紫微命例 / 109,464 个叶子字段一致；两次生成的 raw bundle `sha256=006de0d90ce92e0fb732c3560da70b50f3903a4352c579fdbaa01cda8022a2ed` 相同 |
| `cd liuyao-core && npm test` | PASS (0) | 32 个测试文件、**619** 个用例通过 |
| `node tools/check-topics.mjs` | FAIL (1) | `✗ 找不到 _build/topics.json`（源数据在仓库外） |
| `node v91_src/check_sharecode_v2.mjs` | FAIL (1) | `meihua 版本=2` 得到 3；仍断言 `QT1-`；`d.geo` 为 undefined，脚本在 `:204` 崩溃 |
| `node v91_src/check_tarot_data.mjs` | FAIL (1) | `ERR_MODULE_NOT_FOUND: /Coze/Drive/编程专家/每日六爻/app/vendor/liuyao-core.js` |
| `node v91_src/check_tarot_view.mjs` | FAIL (1) | `ENOENT: /Coze/Drive/编程专家/每日六爻/app/js/tarotview.js` |
| `node v91_src/check_tarot_v120.mjs` | FAIL (1) | `ERR_MODULE_NOT_FOUND`（来自同一硬编码根目录） |
| `node tools/aipack-snapshot-check.mjs` | FAIL (1) | 10 个文件与冻结快照不一致；文件集/逐字节之外的三层断言通过 |
| Chrome 可用性 | 不可用 | `google-chrome` / `google-chrome-stable` / `chromium` / `chromium-browser` / `chrome` 均未找到；`CHROME_PATH` 为空 |
| 线上 `https://lacang.github.io/qintianjian/sw.js` | 404 | 返回 9,115 字节 HTML 错误页 |
| 线上 `https://lacang.github.io/PROJ-2026-002/sw.js` | 200 | `qintian-v136`；`index.html` `?v=136` |
| 本地 vs 线上 `sw.js` | 一致 | 本地和远端 `sha256` 均为 `1f4363502e9f0e1c47945ba5ca678f9da74ed995cdedf3acd5d7af00ae415245` |
| GitHub API `/repos/lacang/PROJ-2026-002` | 公开 | `visibility=public`、`private=false`、`license=null` |
| GitHub Actions API | 运行成功 | `门禁`：78b86b1 success、4adb092 success；`Deploy PWA`：4adb092 success |
| 密钥模式扫描（tracked 文件） | 未命中 | `ghp_` / `github_pat_` / `sk-` / `AKIA` / 私钥头 / `xox*` 均无命中；仓库无 `.env`/`.npmrc` 等敏感文件跟踪 |
| 仓库体积 | — | tracked 约 136M；git pack 约 85M；最大单文件 `content/classics/raw/commentary/index/commentary-index.json` 19,323,512 字节；`liuyao-core/node_modules` 约 246M，未跟踪 |

说明：`gates.sh` 第 5 步入口是 `tools/test-core.sh`，本轮没有单独执行它；`npm test` 与其同为 `vitest run`，上述 619 用例结果作为内核测试基线。所有需要 Chrome 的门禁（真实浏览器、离线、经典/遇见交互、强制刷新、`test-gates` 的 D/E/F/K/J、H 的完整部署路径）都没有在本机执行，详见 §4。

---

## 3. 发现列表

### 3.1 速览

| ID | 严重度 | 标题 |
|---|---|---|
| A4-01 | P0 | 塔罗 4 道门禁硬编码旧机器绝对路径，干净 clone 必红、且可能测错目录 |
| A4-02 | P0 | 复现码 e2e 门禁仍是 v2/QT1 断言，当前产物已是 v3/QT2，步骤 15 必红 |
| A4-03 | P0 | AI 资料包冻结快照漂移 10 个文件，步骤 20 必红；样例还硬编码 v123 |
| A4-04 | P1 | 主题标签门禁依赖仓库外数据，缺失时静默跳过；所谓 20 步实为 19 步 |
| A4-05 | P0 | 唯一部署脚本 / 发布脚本 / AGENTS 的线上地址仍是已 404 的 `/qintianjian/` |
| A4-06 | P1 | v129–v136 没有发布记录，CHANGELOG 停在 v128；线上已是 v136 |
| A4-07 | P1 | `release.sh` 在提交/部署前写记录、未接部署报告，且提供跳过门禁/记录的开关 |
| A4-08 | P1 | `test-gates` 只覆盖约 4/20 道门禁且未接入任何入口，「每道门禁都能拦住」不成立 |
| A4-09 | P1 | CI 只覆盖门禁子集，Pages 部署完全不依赖门禁；CI 绿 + 部署成功仍可带着红门禁上线 |
| A4-10 | P2 | AGENTS §5.0 的门禁清单 / `--quick` / `--no-tests` / CI 步数声明与实现不符 |
| A4-11 | P2 | README 的发版顺序写成「部署 → 比对 md5 → 提交」，与可执行流程相反 |
| A4-12 | P2 | README 称「未开源」「自有代码 MIT」但仓库公开、无 LICENSE；产品铁律也与 AGENTS 冲突 |
| A4-13 | P2 | 依赖里存在 10 个 ISC、5 个 BSD 包，与「只用 MIT/Apache」的声明不一致；无 GPL/AGPL/Swiss |
| A4-14 | P2 | 门禁脚本声明环境缺失时退出 3，实际把所有非零返回都压成 1 |
| A4-15 | P2 | 技术债 TD-001 仍未关闭；修复在未合并分支，登记的文件路径也已失效 |
| A4-16 | P3 | 文档中的测试数、bump 数量、文档大小、真太阳时描述均已过期 |
| A4-17 | P3 | bump 只覆盖 app 资源；README / CHANGELOG / AI 样例 / 发布记录不受版本一致性门禁保护 |

---

### A4-01 [P0] 塔罗 4 道门禁硬编码旧机器绝对路径，干净 clone 必红、且可能测错目录

- **文件:行**：`v91_src/check_tarot_data.mjs:2-3,20`；`v91_src/check_tarot_view.mjs:15`；`v91_src/check_tarot_v119.mjs:100`；`v91_src/check_tarot_v120.mjs:7`；调用入口 `tools/gates.sh:137-140`
- **证据/复现**：
  - 这些脚本使用 `const APP = '/Coze/Drive/编程专家/每日六爻/app/'`，并直接 `import` 该目录下的 `app/vendor/liuyao-core.js`、`app/js/tarotval_rws.js`。
  - 本机 `/Coze/Drive/...` 不存在。实跑：
    - `node v91_src/check_tarot_data.mjs` → `ERR_MODULE_NOT_FOUND: Cannot find module '/Coze/Drive/编程专家/每日六爻/app/vendor/liuyao-core.js'`，RC=1；
    - `node v91_src/check_tarot_view.mjs` → `ENOENT: .../app/js/tarotview.js`，RC=1；
    - `node v91_src/check_tarot_v120.mjs` → 同样是硬编码根目录导致模块解析失败，RC=1。
  - 静态检查：`grep -n '/Coze/' v91_src/check_tarot_*.mjs` 命中上述四处；`check_tarot_v119.mjs:100` 连 `tarot.css` 也读同一绝对路径。
  - 这些测试正是 `gates.sh` 第 16–19 步；在作者机器上它们读的是 `/Coze/...` 那份 checkout，而不是当前 clone。
- **影响**：在任何没有该绝对路径的机器/CI/新 clone 上，完整门禁在第 16–19 步必然失败；即使在作者机器上通过，也不能证明当前工作目录的产物正确，属于「测了别的 checkout」。与 A4-02、A4-03 一起意味着 `gates.sh` 的「20 步全绿」在当前 HEAD 不可复现。
- **修复建议**：所有测试从自身位置推导仓库根（如 `path.resolve(import.meta.dirname, '..')`），或在测试入口显式传 `--root`；禁止任何 `/Coze/`、`/Users/`、`/home/` 绝对路径；临时目录允许使用 `os.tmpdir()`。
- **建议归属**：ops
- **验证方法**：在没有 `/Coze` 路径的全新 clone 上分别执行四个脚本，以及 `QT_CHROME` 可用的完整 `bash tools/gates.sh`；四个脚本应全部读取当前 clone 的 `app/`。

---

### A4-02 [P0] 复现码 e2e 门禁仍是 v2/QT1 断言，当前产物已是 v3/QT2，步骤 15 必红

- **文件:行**：`v91_src/check_sharecode_v2.mjs:40,45,55,126,204-205`；当前实现 `app/js/sharecode.js:25,35`；调用入口 `tools/gates.sh:133-134`
- **证据/复现**：
  - 当前 `app/js/sharecode.js` 明确写着 `PREFIX = 'QT2-'`、`LEGACY_PREFIX = 'QT1-'`、`RULE_VERSION = 2`；注释说明 v3 (QT2-) 才是当前结构。
  - 实跑 `node v91_src/check_sharecode_v2.mjs`：
    ```
    ✗ meihua 版本=2  得到 3  期望 2
    ✗ 前缀仍为 QT1-
    ✗ 观测地经纬度 得到 undefined 期望 {"lon":123.43,"lat":41.81}
    ✗ v1 不报规则过期（无此信息） 得到 true 期望 false
    TypeError: Cannot read properties of undefined (reading 'lon')
        at check_sharecode_v2.mjs:204
    ```
    RC=1。
  - 对照：`cd liuyao-core && npm test` 619 个用例全部通过，测试输出包含 QT2 / 跨时区用例，说明需要更新的是这个旧的 v91 脚本，而不是当前 sharecode 实现。
- **影响**：完整门禁在步骤 15 就会失败，`release.sh` 无法走到写记录；同时该脚本的断言已不再测试当前产物。若有人为了绕过它而删掉或跳过该门，旧的 `QT1-`/v1 兼容路径又会失去保护。
- **修复建议**：把脚本更新为 QT2/v3 断言，或直接复用 `liuyao-core` 中已有的 QT2 测试与 app 侧行为测试；保留 v1 向后兼容段时，明确用 `LEGACY_PREFIX` 构造历史码，不要把旧格式当作当前格式。
- **建议归属**：ops（必要时 app 配合确认 QT2 行为）
- **验证方法**：`node v91_src/check_sharecode_v2.mjs` 退出 0；`bash tools/gates.sh` 第 15 步通过；再跑一次旧码/新码往返对照。

---

### A4-03 [P0] AI 资料包冻结快照漂移 10 个文件，步骤 20 必红；样例还硬编码 v123

- **文件:行**：`tools/aipack-snapshot-check.mjs:36-41,79-89`；`tools/ai-pack-sample.mjs:84,124,160`；`aipack-samples/index.html:68`；调用入口 `tools/gates.sh:143`
- **证据/复现**：
  - `node tools/aipack-snapshot-check.mjs` 输出：文件集一致，但 `[2/4]` 有 **10 个文件**与冻结快照不一致：`index.html`、`liuyao-{quick,classic,research}.{html,json,txt}`；RC=1。
  - 将当前生成器输出到 `/tmp/aipack-current` 后 diff（未改仓库）可见实质差异，例如：
    - `卦身`：`辰` → `戌`
    - `羊刃`：`亥` → `丑`
    - 规则来源条目从旧的「四时旺相章」变为「生旺墓绝章」等。
  - `tools/ai-pack-sample.mjs:84,124,160` 硬编码 `appVersion: 'v123'` 与页面说明「钦天监 v123」；当前 app 已是 v136。冻结样例 `aipack-samples/index.html:68` 也写 v123。
- **影响**：完整门禁在步骤 20 失败；AI 资料包样例是公开仓库中的交付物，仍停留在旧版本号与旧事实（卦身、羊刃等）。如果这些差异是有意的算法修复，说明冻结快照未按流程重建/复核，发布证据链缺失。
- **修复建议**：人工确认上面 10 个文件的改动是否为 v133–v136 的有意修复；确认后重跑 `node tools/ai-pack-sample.mjs` 更新 `aipack-samples/`，并把 `appVersion` 改为从当前 app/sw 版本读取或作为参数传入；在发版流程中保留快照 diff 的复核记录。
- **建议归属**：ops（AI 样例与门禁）；core（如果卦身/羊刃修正确实是有意行为，需在 CHANGELOG 记录）
- **验证方法**：再次运行 `node tools/aipack-snapshot-check.mjs` 全绿；`grep -n 'v123' aipack-samples` 为 0；样例中含 `v136` 或当前版本。

---

### A4-04 [P1] 主题标签门禁依赖仓库外数据，缺失时静默跳过；所谓 20 步实为 19 步

- **文件:行**：`tools/gates.sh:113-115`；`tools/check-topics.mjs:25-26,36-40`；`AGENTS.md:59`；`releases/v125.json` / `releases/v128.json`；`CHANGELOG.md:31`
- **证据/复现**：
  - `tools/check-topics.mjs:25-26` 读取 `../论语思想单元候选库/_build/topics.json` 与同目录 `archive/topics-candidate-v0.2.json`，两者都不在本仓库。
  - 本机 `ls ../论语思想单元候选库` 不存在；直接运行 `node tools/check-topics.mjs` 输出 `✗ 找不到 _build/topics.json`，RC=1。
  - `tools/gates.sh:113` 用 `if [ -f ../论语思想单元候选库/_build/topics.json ]; then ... fi` 包住该步骤；条件不成立时**直接不记录步骤**、不报错。
  - `releases/v128.json` 的 `gates.steps` 只有 19 项（`mode=full`），缺少「主题标签正式数据合规」；`CHANGELOG.md:31` 却写「`gates.sh` 20 步全绿」。`releases/v125.json` 有该步骤（17 步），证明它确实依赖外部目录是否存在。
- **影响**：32 项标签合规检查在干净 clone、CI、新机器上永远不执行；文档继续宣称 20 步，历史发布记录也存在 19/20 不一致。这是一个「静默跳过」的门禁，违反「门禁只认退出码 / 不许假绿」的设计原则。
- **修复建议**：把 `topics.json` 与 archive 纳入本仓库可追踪的测试 fixture（或放入 `content/` 的正式数据），`check-topics.mjs` 从仓库内读取；源数据缺失时应**硬失败**而不是跳过。若确实无法入库，则删除这一步并把文档改为 19 步，同时在 CI/发版说明中明确该项不可验证。
- **建议归属**：ops（门禁）；core / 内容负责人（数据 fixture）
- **验证方法**：在干净 clone 上 `node tools/check-topics.mjs` 应能跑完并给出一致的通过/失败结果；`gates.sh` 在 `MODE=full` 下始终输出第 10 步，报告中的步骤数恒为 20（或文档改成 19）。

---

### A4-05 [P0] 唯一部署脚本 / 发布脚本 / AGENTS 的线上地址仍是已 404 的 `/qintianjian/`

- **文件:行**：`tools/deploy.sh:32,167-207`；`tools/release.sh:87`；`AGENTS.md:254,263,264,299`；`README.md:7`；当前远端 `git remote -v`
- **证据/复现**：
  - `git remote -v` 的 `origin` 是 `https://github.com/lacang/PROJ-2026-002.git`；GitHub API 返回 `full_name=lacang/PROJ-2026-002`、`visibility=public`。
  - 线上实测：
    - `https://lacang.github.io/qintianjian/sw.js` → **HTTP 404**（9,115 字节 HTML 错误页）
    - `https://lacang.github.io/PROJ-2026-002/sw.js` → **HTTP 200**，`qintian-v136`；`index.html` `?v=136`
    - 线上与本地 `app/sw.js` 的 `sha256` 均为 `1f4363502e9f0e1c47945ba5ca678f9da74ed995cdedf3acd5d7af00ae415245`
  - `tools/deploy.sh:32` 的 `GH_URL` 仍是 `https://lacang.github.io/qintianjian/`；`check_site` 对该地址做普通 GET 后比对 sw.js 字节。由于 `/qintianjian/` 返回的是 404 HTML 而不是空内容，脚本会连续判断「不一致」，重试 18 次（约 3 分钟）后以 RC=1 退出。
  - `tools/release.sh:87` 每次写发布记录都仍写入 `https://8xjmbcxsf9.page.coze.site` 和 `/qintianjian/` 两个旧地址，后者今天 404；AGENTS 还写「线上地址」「gh run --repo lacang/qintianjian」等。
  - 旧 clone URL `https://github.com/lacang/qintianjian.git` 仍可被 GitHub 重定向，所以 `git clone` 不一定暴露问题；但 **Pages 路径不会重定向**，这是部署核验的硬失败点。
- **影响**：按 AGENTS 走 `tools/deploy.sh` 的合法发布流程会在线上核验阶段失败，且可能让人误以为门禁/Pages 有问题；发布记录和交接文档持续指向死地址。README 已改为正确地址，但 AGENTS 和脚本没有同步。
- **修复建议**：把线上 URL/仓库名收敛为单一来源（如由 `git remote get-url origin` 推导，或一个环境变量/配置文件），`deploy.sh`、`release.sh`、`release-record.mjs`、文档统一读取；更新所有历史记录说明或保留旧 URL 仅作历史；去掉 release.sh 中已停用的 coze URL（AGENTS:262 已声明不再依赖扣子）。
- **建议归属**：ops
- **验证方法**：`curl -sI` 两个地址确认；`bash tools/deploy.sh --verify-only` 应在当前 Pages 地址通过；`grep -R 'qintianjian' tools AGENTS.md` 无当前动作路径。

---

### A4-06 [P1] v129–v136 没有发布记录，CHANGELOG 停在 v128；线上已是 v136

- **文件:行**：`releases/`（仅 v121–v128）；`app/sw.js:12`；`README.md:8`；`CHANGELOG.md:11`；`releases/v126.json:126-132`；`releases/v128.json`；git 历史 `492c478`、`32dda57`、`a5a8906`、`4f276a5`、`4adb092`
- **证据/复现**：
  - `ls releases` → `v121.json … v128.json` 与 `v126-candidate.sha256.json`，**没有 v129–v136**。
  - 当前 `app/sw.js:12` 是 `qintian-v136`；README:8 写 v136。
  - `grep '^## ' CHANGELOG.md` 的最高版本是 `## v128`（`CHANGELOG.md:11`）。
  - `git log --oneline --all` 可见 `v132`、`v133`、`v134`、`v135`、`v136` 多个提交，其中 `4adb092` 的提交说明还专门记录「v136 版本号统一」。
  - GitHub Actions API 显示 `Deploy PWA to GitHub Pages` 在 `4adb092` 上成功，`门禁` 在 `4adb092` / `78b86b1` 上成功；线上已返回 v136。
  - 已有记录本身也有不一致：`releases/v126.json:126-132` 的 `deploy` 段缺 `version` / `remote_check`（虽然后面另有 `online_verify`，见 :138）；`releases/v128.json` 的 gates 只有 19 步，而 `CHANGELOG.md:31` 写 20 步。
- **影响**：v129–v136 共 8 个版本没有任何 `releases/vNNN.json`，违反「每次发版必须留下发布记录」的硬约定；出问题无法从仓库回答「当时发了什么、门禁跑了哪几步、部署到哪」。v136 已经在线上，却无法在仓库内还原其发布证据。
- **修复建议**：按下表回填 v129–v136 记录（若当时门禁 JSON 已丢失，至少记录 commit、部署/在线核验、可确认的测试结果，并注明「缺门禁明细」）；为 v129–v136 补 CHANGELOG 小节或明确标记「审计修复批次」；今后把「release record + changelog 必须存在」作为发版/合并的阻断条件。
- **建议归属**：ops
- **验证方法**：`for v in 121..136; do test -f releases/v$v.json; done` 全部成立；`grep '^## v129' CHANGELOG.md` 等均有记录；每条记录的 commit 能在完整 git 历史中对应到当时版本。

---

### A4-07 [P1] `release.sh` 在提交/部署前写记录、未接部署报告，且提供跳过门禁/记录的开关

- **文件:行**：`tools/release.sh:54-55,82-88,93-101`；`tools/deploy.sh:234-252`；`tools/release-record.mjs:59-64`；`CHANGELOG.md:49,128`
- **证据/复现**：
  - `tools/release.sh` 的阶段顺序：起点门禁 → bump → 终点门禁 → **阶段 4 写 `releases/v$NEW.json`** → 打印「下一步：`git add -A && git commit`、`bash tools/deploy.sh`」。也就是说写记录时还没有本次提交，更没有部署。
  - `tools/release-record.mjs:60-64` 取的是当前 `HEAD` 并计算 `git status --porcelain` 的 `dirty`；在本流程下，bump 产生的改动一定尚未提交，所以记录会写旧 HEAD 且 `dirty=true`，不能代表实际发布代码。
  - `tools/deploy.sh:234-252` 只在设置 `QT_DEPLOY_REPORT` 时写部署 JSON；`release.sh` 没有任何地方调用 deploy 或导出该环境变量。因此 release.sh 生成的记录默认只含门禁，不含部署；脚本却写「deploy.sh 会自动核对线上 sw.js 版本号并写进 releases/v$NEW.json」，后半句不成立（deploy.sh 只在 `QT_DEPLOY_REPORT` 存在时写，且并不自动更新 release 记录）。
  - `CHANGELOG.md:49` 记录 v127 的 `deploy` 段先是 `null`、靠手工 `release-record --deploy-report` 补写；`CHANGELOG.md:128` 记录 v123 首次生成时 `deploy=null`、`git.commit` 停在旧 HEAD，靠手工重建。当前脚本并未修复这两个问题。
  - 开关：`--skip-tests` 在 `release.sh:55` 把起点门禁改成 `--quick`（只跳过 1–3 的旧文档描述，实际 quick 流程仍会跑到前面多步）；`--no-record` 在 `:83-84` 允许跳过记录；`:95-96` 仍打印「双远端」和 `git add -A`，与 `AGENTS.md:254-257`（唯一 GitHub 远端、禁止 `git add -A`）冲突。
- **影响**：发布记录在时间上不可能包含本次提交与部署；依赖手工补写才能形成可用记录。任何一次发版都可能只用 quick 门禁、不写记录、使用 `git add -A`，与「唯一入口、不可绕过」的承诺冲突。
- **修复建议**：重排流程为「bump → 全量门禁 → 提交/推送 → 记录 commit → 部署并设置 `QT_DEPLOY_REPORT` → 用 `release-record --commit <commit> --deploy-report <json>` 收尾」；或让 release.sh 生成待提交记录后由 commit/push/deploy 后再次补全。删除/收紧 `--no-record`；`--skip-tests` 不应跳过终点全量门禁，若保留必须显式标记为紧急且审计可行。更新提示文案，禁止 `git add -A`。
- **建议归属**：ops
- **验证方法**：在临时分支执行一次完整 `release.sh`（不推送），检查记录中的 `git.commit` 等于实际发布提交、`dirty=false`、`deploy` 非 null；删除/禁用 `--no-record` 后验证无法跳过。

---

### A4-08 [P1] `test-gates` 只覆盖约 4/20 道门禁且未接入任何入口，「每道门禁都能拦住」不成立

- **文件:行**：`tools/test-gates.mjs:75-226`；`AGENTS.md:70,170,212`；调用搜索
- **证据/复现**：
  - 用例 A–C 注入 `check-modules`，D/E/K 注入 `verify-browser`，F 注入 `verify-offline`，G 注入 `build-vendor`，H/I/J 测 deploy/release 行为。也就是说真正被故障注入的门禁步骤只有 1、4、6、11（约 4/20）。
  - 没有覆盖：`test-classic`、`test-classic-feed`、`test-core`、`test-classic-ui`、`test-classic-feed-ui`、`test-force-refresh-ui`、`check-topics`、桩测 bundle 重建、塔罗冒烟、v111 桩测、复现码 e2e、塔罗数据/视图/v119/v120、AI 资料包快照。
  - `grep -n 'test-gates' tools/gates.sh .github/workflows/gates.yml tools/release.sh` 均无命中；它不在门禁、CI、发版入口中。AGENTS:212 说「任何一次门禁全绿的结论，都要以这个自测为前提」但流程并不执行它。
  - 对齐问题：用例 J 是「无故障时 deploy dry-run 必须放行」，它会调用 `deploy.sh` 的完整门禁；在干净 clone 上完整门禁先被 A4-01/A4-02/A4-03 挡住，因此 J 也不会通过。AGENTS:170 要求接手时「11/11」，当前环境加当前 HEAD 不可满足。
- **影响**：门禁自测提供的是虚假保证。A4-02、A4-03 这类「门禁本身已红/测试过时」的问题没有任何自测捕获，CI 也不会捕获。
- **修复建议**：为 20 步中每道可注入的门禁补失败用例，或明确文档只声称覆盖哪 4 类；把 `test-gates` 挂入发版前检查（以及可跑部分进 CI）；修复 A4-01/A4-02/A4-03 后再让 J 对照组通过。
- **建议归属**：ops
- **验证方法**：`node tools/test-gates.mjs`（需要 Chrome）在干净 clone 上全绿；`grep -n 'test-gates' tools/release.sh` 命中；CI 至少执行可无浏览器的用例。

---

### A4-09 [P1] CI 只覆盖门禁子集，Pages 部署完全不依赖门禁；CI 绿 + 部署成功仍可带着红门禁上线

- **文件:行**：`.github/workflows/gates.yml:34-52,65-72`；`.github/workflows/deploy-pages.yml:3-10,29-43`；`AGENTS.md:59`
- **证据/复现**：
  - `gates.yml` 的 static 作业：版本一致性检查（index `?v=` vs sw `qintian-v`，这不是 gates.sh 的一步）+ `check-modules` + `test-classic` + `test-classic-feed`；core 作业：`npm ci` + `build-vendor --check` + `test-core`。覆盖 gates.sh 第 1–5 步，合计 5 个门禁步骤 + 1 个额外检查，不是文档所称的「6 个不依赖浏览器门禁步骤」。
  - 未在 CI 运行且不依赖浏览器的步骤包括：第 10 步（主题标签）、第 12–20 步（桩测 bundle、塔罗冒烟、v111、复现码 e2e、塔罗四步、AI 资料包）。其中第 15–20 步当前正好是红的。
  - `deploy-pages.yml` 与 `gates.yml` 都在 `push main` 时触发；`deploy-pages.yml` 没有任何 `needs` / `workflow_run` 依赖门禁，直接 `upload-pages-artifact ./app` 然后 deploy。
  - GitHub Actions API 当前显示：`门禁` 在 `78b86b1`、`4adb092` 成功；`Deploy PWA` 在 `4adb092` 成功；线上为 v136。与此同 HEAD 上可验证的完整门禁子步骤是红的。
- **影响**：CI 绿并不覆盖多数无浏览器门禁；任何破坏静态之外契约的改动可以直接部署到 Pages。这里的 v136 就是实际例证：门禁记录缺失、完整门禁不可通过，但线上已经更新。若主分支保护不额外要求本地门禁/完整证据，发布纪律只能靠自觉。
- **修复建议**：让 `deploy-pages` 依赖 `gates` 成功（`workflow_run` + conclusion 判断或在 deploy job 内执行门禁子集），失败则禁止上传 Pages；把剩余无浏览器门禁（修好 A4-01/A4-02/A4-03 后）接入 CI；更新 AGENTS/工作流注释，明确 CI 覆盖范围。
- **建议归属**：ops
- **验证方法**：在测试分支提交一个会触发门禁失败、但仅改 `app/**` 的 commit，确认 `Deploy PWA` 被阻断或跳过；在 CI 日志核对实际执行的 gate 步骤清单。

---

### A4-10 [P2] AGENTS §5.0 的门禁清单 / `--quick` / `--no-tests` / CI 步数声明与实现不符

- **文件:行**：`AGENTS.md:59,70,170,195-206,208,212`；`tools/gates.sh:117,126`
- **证据/复现**：
  - `AGENTS.md:59` 的架构地图列出了 20 项，顺序与 `gates.sh` 基本一致；但 §5.0 的门禁表（结尾 `AGENTS.md:206` 为「答案 9–12 = 塔罗数据/视图/v119/v120」）仍是旧的 12 步编号，完全漏掉 `test-classic`、`test-classic-feed`、`test-core`、`test-classic-ui`、`test-classic-feed-ui`、`test-force-refresh-ui`、`check-topics`、`aipack-snapshot` 等步骤。
  - `--quick` 的文档说「只跑 1–3」；实际 `gates.sh:117` 的 quick return 在静态、经典纯函数、遇见纯函数、vendor、核心测试、真实浏览器、经典交互、遇见交互、强制刷新、主题标签（若存在）之后，也就是至少第 1–9 步。
  - `--no-tests` 的文档说「跑 1–4」；实际 `gates.sh:126` 的 gates return 在 SW 离线之后，即至少第 1–11 步。
  - `AGENTS.md:59` 说 CI 只跑「其中不依赖浏览器的 6 步」；CI 实际覆盖 gates.sh 第 1–5 步，另加一项版本一致性检查（见 A4-09）。
  - `AGENTS.md:70,212` 说 `test-gates` 对「每道门禁」注入；实际见 A4-08。AGENTS:170 要求接手时 11/11。
- **影响**：接手者按文档会误判 `--quick`/`--no-tests` 的覆盖范围，误以为 CI 已跑完所有无浏览器门禁，误以为每道门禁都经过故障注入。文档作为唯一正式契约不可信。
- **修复建议**：由 gates.sh 的 `step` 清单生成文档表格，或人工同步并加一个文档/脚本一致性检查；修正 quick/no-tests 描述；明确 CI 实际覆盖的 5 步 + 版本检查，以及 `test-gates` 实际覆盖范围。
- **建议归属**：ops
- **验证方法**：对比 `grep 'step "' tools/gates.sh` 与 AGENTS 表格；执行 `bash tools/gates.sh --quick`、`--no-tests` 观察实际执行的 step 名。

---

### A4-11 [P2] README 的发版顺序写成「部署 → 比对 md5 → 提交」，与可执行流程相反

- **文件:行**：`README.md:58-59`；`tools/deploy.sh:66-72,163`；`tools/release.sh:82-100`
- **证据/复现**：
  - README:59 写「测试全绿 → 构建 → 部署 → **比对线上 md5** → 提交 → 写交付报告」。
  - `deploy.sh:66-72` 明确要求工作区干净，`:93-99` 要求本地 HEAD 等于 `origin/main`，即必须先 `git commit && git push`，不可能在提交之前部署。
  - `deploy.sh:163` 用 `sha256sum app/sw.js` 与远端比对，不是 md5；release.sh 也是 sha256 语义。
- **影响**：照 README 操作会在「部署」一步被脏工作区/未推送 HEAD 拒绝；即使绕过，md5 的核验口径也与实际 sha256 不同。文档无法执行。
- **修复建议**：把 README 发版段替换为指向 `tools/release.sh`、`tools/deploy.sh` 的正确顺序（bump → 门禁 → commit/push → deploy → sha256 在线核验），删除 md5 和「部署在提交前」。
- **建议归属**：ops
- **验证方法**：按 README 与按 AGENTS 各走一次空跑；以 `deploy.sh` 的拒绝输出为准。

---

### A4-12 [P2] README 称「未开源」「自有代码 MIT」但仓库公开、无 LICENSE；产品铁律也与 AGENTS 冲突

- **文件:行**：`README.md:5,9,66`；`AGENTS.md` §1.8；GitHub API；根目录无 `LICENSE*`
- **证据/复现**：
  - GitHub API `GET /repos/lacang/PROJ-2026-002`：`visibility=public`、`private=false`、`license=null`。
  - `ls LICENSE*` 无文件；README:9 同时写「未开源（许可：自有代码 MIT，运行时依赖全 MIT/Apache-2.0）」。
  - README:5 与 :66 写「只排盘面事实，不下吉凶断语」「只排事实，不下断语」；`AGENTS.md` 产品铁律第 8 条（v106 改规则）明确「古法直断可以给倾向（允许断吉凶、给倾向）」。
- **影响**：公开仓库却没有 LICENSE 文件，README 的 MIT 声明不构成清晰的开源许可；「未开源」与公开状态矛盾。产品规则两份文档相反，新模型/新人无法判断应以哪条为准（按 AGENTS 开头「以本文件为准」，则 README 已过期）。
- **修复建议**：先明确仓库是公开可读还是开源；若开源，新增根 `LICENSE`（若坚持 MIT/Apache 声明则写清楚版权方）；若不是开源，改为「公开可读、保留所有权利」，不要写 MIT。同步 README 的产品铁律与 AGENTS §1.8（允许倾向、古法直断）保持一致。
- **建议归属**：ops（仓库治理/文档）；app（产品口径）
- **验证方法**：`curl` API 查 `license`；`ls LICENSE*`；对照 `README.md` / `AGENTS.md` 相关段落。

---

### A4-13 [P2] 依赖里存在 10 个 ISC、5 个 BSD 包，与「只用 MIT/Apache」的声明不一致；无 GPL/AGPL/Swiss

- **文件:行**：`liuyao-core/package.json:29-43`；`liuyao-core/package-lock.json:1745`（fast-uri BSD-3）、`:2011`/`:2041`/`:2357`/`:2741`/`:3746`/`:3778`/`:3793`（ISC）、`:2084`（json-schema-typed BSD-2）、`:2551`（qs BSD-3）等；`README.md:9,44`；`AGENTS.md` §1.5
- **证据/复现**：
  - 扫 `liuyao-core/package-lock.json` 的 `license` 字段：MIT 245、Apache-2.0 6、BSD-3-Clause 4、BSD-2-Clause 1、ISC 10；无 GPL/AGPL/SSPL/Swiss Ephemeris；lock 中无 `swisseph` 类包。
  - 非 MIT/Apache 的 15 个包及行号见上；其中 `fast-uri`、`inherits`、`isexe`、`once`、`qs`、`setprototypeof`、`which`、`wrappy`、`zod-to-json-schema` 等为 prod，`picocolors`、`siginfo`、`solarlunar`、`source-map`、`source-map-js` 为 dev。直接列在 `package.json` 的 6 个运行时依赖（astronomy-engine、auseklis、caelus、iztro、lunar-javascript、mingpan）均为 MIT 或 Apache-2.0。
  - `app/vendor/liuyao-core.js` 实际包含 MIT/ISC/BSD 许可注释（grep 可见 `MIT License`、`ISC`、`BSD` 等），但 README:44 仍写「第三方库全部 MIT/Apache-2.0」。
- **影响**：任务给的白名单是 MIT / Apache / BSD；ISC 不在其中（虽为宽松许可、非 copyleft，风险性质与 GPL 不同）。README/AGENTS 的「只用 MIT/Apache」与事实不符，后续升级依赖时也没有明确的允许/禁止清单。
- **修复建议**：若政策接受 ISC，更新政策与 README 为「MIT / Apache-2.0 / BSD / ISC（均为宽松许可）」，并在 lock 或审计脚本里保留清单；若不接受，替换相应传递依赖或移除触发包。补一个可重复的依赖许可检查脚本，禁止 AGPL/GPL/Swiss。当前无 GPL/AGPL/Swiss 不构成违规。
- **建议归属**：ops（许可政策/检查）；core（依赖替换）
- **验证方法**：重跑许可扫描脚本，输出与政策一致；`grep` vendor 许可头；确认无 GPL/AGPL/Swiss。

---

### A4-14 [P2] 门禁脚本声明环境缺失时退出 3，实际把所有非零返回都压成 1

- **文件:行**：`tools/gates.sh:13,48,55-58,179`；`tools/verify-browser.mjs:97`；`tools/verify-offline.mjs:122`；`tools/test-classic-ui.mjs:44` 等
- **证据/复现**：
  - `gates.sh:13` 的退出码说明：`3 = 环境不具备（缺 Chrome 等）`。
  - 但 `step()`（`:48-58`）只记录 `rc` 是否等于 0；失败时统一设置 `FAILED` 并返回 1；脚本末尾 `:179` 固定 `exit 1`。整个脚本没有保留 `rc=3` 的分支。
  - `verify-browser.mjs:97`、`verify-offline.mjs:122`、`test-classic-ui.mjs:44`、`test-classic-feed-ui.mjs:53`、`test-force-refresh-ui.mjs:37` 等在缺 Chrome 时确实 `process.exit(3)`。
- **影响**：调用方无法区分「本机没有 Chrome」和「代码/测试真的坏了」。CI/自动化可能将环境缺口误判为代码红，或反之把可重试环境问题当硬失败；与脚本头部的三态契约不符。
- **修复建议**：让 `step` 记录并向上传递 `rc=3`，`run_all` 返回后若任何步骤为 3 且无真正失败则 `exit 3`；或明确删除 3 的承诺，文档和调用方统一为 0/1。建议保留三态，便于本地无 Chrome 时与 CI 区分。
- **建议归属**：ops
- **验证方法**：在无 Chrome 环境执行 `bash tools/gates.sh --quick`，应得到退出码 3；在有 Chrome 的机器上正常失败仍为 1。

---

### A4-15 [P2] 技术债 TD-001 仍未关闭；修复在未合并分支，登记的文件路径也已失效

- **文件:行**：`技术债.md:8-14,19`；`content/classics/_build/build_content.py:179,210,217`；git 分支 `hud/techdebt`
- **证据/复现**：
  - `技术债.md:8-14` 登记 `TD-001`，状态「待排期」、P2，说明 `meta.generated_at` 取 `date.today()` 破坏跨日可复现性；验收命令在 :41-45。
  - 当前 main 的 `content/classics/_build/build_content.py:179,210,217` 仍使用 `datetime.date.today().isoformat()`。
  - `git merge-base --is-ancestor 2bb110f main` 返回 1（不是 main 祖先）；`hud/techdebt` 分支上有 `2bb110f v136(技术债) TD-001: generated_at 改为继承源数据终审日期`、`857e5fd`、`fb6cb1d`、`359a82e` 等未合并提交。
  - `技术债.md:19` 写 `_build/build_content.py:215`，实际文件在 `content/classics/_build/build_content.py`，行号也已变为 179/210/217。
- **影响**：技术债登记与实际路径不符；修法已存在但未进 main、未进 CHANGELOG/发布记录。跨日重跑内容构建仍会让 `generated_at` 变化，违反 AGENTS §4.2 的构建确定性规范，也让「发布产物 sha256」链在跨日重建时断掉。
- **修复建议**：审阅 `hud/techdebt` 的 TD-001 修复，合并到 main 并补 CHANGELOG/发布记录；同时更新 `技术债.md` 的路径与状态（或标记关闭）。合并后按技术债给的验收命令跨日复跑两次。
- **建议归属**：core（内容构建）；ops（发布/登记）
- **验证方法**：`git merge-base --is-ancestor 2bb110f main` 为真；按 `技术债.md:41-45` 的 `cp -a ...` 命令跨两次日期运行并比较 `sha256`；`grep -n 'date.today' content/classics/_build/build_content.py` 不再命中。

---

### A4-16 [P3] 文档中的测试数、bump 数量、文档大小、真太阳时描述均已过期

- **文件:行**：`tools/gates.sh:80`；`AGENTS.md:58`；`README.md:19-23,76`；`app/js/state.js:9`
- **证据/复现**：
  - `gates.sh:80` 仍写「六爻核心正式测试（Vitest，209 例）」；实际 `npm test` 是 32 文件 / **619** 用例。
  - `AGENTS.md:58` 写 bump 覆盖「index.html 8 处、js import 164 处」；当前 `app` 下 `?v=136` 实际 259 处。
  - `README.md:19-23` 文档大小：00 路线图写 21 KB，实际约 44 K；AGENTS 写 22 KB，实际约 44 K；CHANGELOG 写 48 KB，实际约 96 K；01 部署手册写 7.3 KB，实际约 16 K。
  - `README.md:76` 仍写「真太阳时只做经度校正，未做均时差精修」；但 `app/js/state.js:9` 注明真太阳时默认包含「经度差 + 均时差」，且 `app/js/solartime.js`、`liuyao-core/src/timeContext.ts`、`timecast.ts` 均有均时差相关实现。
- **影响**：交接者会低估测试规模、误判已实现能力、误判文档体积；尤其「未做均时差精修」可能让人重复实现已有功能。
- **修复建议**：把随版本变化的数字从文档中移除或由脚本生成；更新 README 真太阳时说明（若「精修」另有更高精度验收标准，明确区分当前近似与未做部分）。
- **建议归属**：ops
- **验证方法**：`npm test` 计数、`grep -rhoE 'v=[0-9]+'` 计数、`du -h` 文档大小、`grep -rn '均时差' app/js liuyao-core/src` 对照。

---

### A4-17 [P3] bump 只覆盖 app 资源；README / CHANGELOG / AI 样例 / 发布记录不受版本一致性门禁保护

- **文件:行**：`tools/_bump_impl.py:14-20,31-58`；`tools/bump-version.sh:23`；`.github/workflows/gates.yml:34-43`；`tools/ai-pack-sample.mjs:84,124,160`；`README.md:8`
- **证据/复现**：
  - `_bump_impl.py` 只遍历 `APP` 下的 `.js/.css/.html`，替换 `qintian-vOLD` 与 `?v=OLD`；不触碰 README、CHANGELOG、release record、`aipack-samples`。
  - CI 的版本检查（`gates.yml:34-43`）只比较 `app/index.html` 的 `?v=` 与 `app/sw.js` 的 `qintian-v`。README 的「当前版本」靠手工更新（当前 v136 是正确的，由 `78b86b1` 手工提交）。
  - `tools/ai-pack-sample.mjs:84,124,160` 的样例版本仍硬编码 `v123`，当前 app 为 v136；AI 样例在 A4-03 中还与快照漂移。
- **影响**：bump 后文档、样例、发布记录可能仍停在旧版本；除了 index/sw 之外没有任何门禁检查「版本引用一致」。当前的 v136 README 正确不能证明未来版本不会漂移。
- **修复建议**：给 README/CHANGELOG/样例定义版本来源（从 `app/sw.js` 读取或作为参数），让 bump 或发版后检查同步；把 `ai-pack-sample` 的 appVersion 改为当前版本；在 CI/门禁中增加「关键文档/样例无旧版本号」检查。
- **建议归属**：ops
- **验证方法**：在临时分支执行 `bash tools/bump-version.sh 136 137`（不提交），检查 README/samples/CHANGELOG 是否仍为 136；补门禁后应失败或自动更新。

---

## 4. 未验证 / 待验证项

1. **Chrome 相关门禁全部未执行**：`verify-browser.mjs`、`verify-offline.mjs`、`test-classic-ui.mjs`、`test-classic-feed-ui.mjs`、`test-force-refresh-ui.mjs`；以及 `test-gates.mjs` 中依赖 Chrome 的 D/E/F/K/J 和会触发完整 deploy 门禁的 H。
   - 环境：`which google-chrome google-chrome-stable chromium chromium-browser chrome` 均无结果，`CHROME_PATH` 未设置。
   - 因此不能确认浏览器侧的实际通过情况，也不能在本机区分「环境缺口」与「门禁失败」（与 A4-14 相关）。
2. **完整 `bash tools/gates.sh` 未运行**：会先在 Chrome 依赖处中断；即使补上 Chrome，A4-01/A4-02/A4-03/A4-04 已足以让其不可全绿。
3. **`check-topics.mjs` 的 32 项断言未执行**：`../论语思想单元候选库/_build/topics.json` 不存在，无法核对标签正式数据是否仍满足约束。
4. **发布记录中的 commit 级核对未完成**：本仓库历史是浅克隆/grafted（`git log` 从 `46acff4 v132` 附近开始），`releases/v121.json`–`v128.json` 记录的 commit（如 `5552f09`、`db59724`）在当前对象库中不可达，无法核对「记录 commit 的 tree 版本 == 记录 version」。需要完整历史后再验证。
5. **`tools/deploy.sh` 未端到端执行**：只做了线上 URL 的 `curl` 与代码路径分析。按当前 `/qintianjian/` 404 与 18 次重试逻辑，预计会以 RC=1 结束，但未实际等待 3 分钟跑完。
6. **GitHub Actions 仅看了运行摘要**：通过 API 看到了「门禁」和「Deploy PWA」的成功状态，未拉取完整日志核对每一步实际输出了什么。
7. **`v91_src/check_tarot_v119.mjs` 未单独执行**：其硬编码路径由静态检查确认（`:100` 读 `/Coze/.../tarot.css`），未重复跑。
8. **`tools/test-core.sh` 未单独执行**：本轮用 `cd liuyao-core && npm test` 作为等价基线（同为 `vitest run`），未额外验证 shell 入口本身。
9. **历史审计结论未逐条复验**：`audit2`/`audit3` 的多数 P0/P1 看来在 v133–v136 提交中已处理（例如 sharecode QT2、全局错误提示、ES2020 `nomodule` 兜底、vendor locale 白名单）；但仓库没有 v129–v136 的 CHANGELOG/发布记录，无法逐项证明「全部关闭」。本轮只核对了与发布/门禁/未关闭承诺直接相关的部分。
10. **构建确定性只覆盖 vendor 与当前一次 AI 样例生成**：vendor 两次构建原始输出哈希一致；未对 `_build` Python 内容流水线和 AI 样例做多次跨日复跑（TD-001 相关，见 A4-15）。

---

## 5. 结论摘要（最高风险 3 条以内）

1. **完整门禁在当前 HEAD 不可通过，且「20 步」不可复现。** 第 15 步复现码 e2e 测试过期（A4-02）、第 16–19 步塔罗测试硬编码 `/Coze/...` 旧机器路径（A4-01）、第 20 步 AI 资料包快照漂移 10 文件（A4-03）、第 10 步主题标签门禁因外部数据缺失静默跳过（A4-04）。`gates.sh` 无法在干净 clone 上跑出全绿；`test-gates` 只覆盖约 4/20 步且从未接入流程（A4-08）。
2. **发布证据链与发布入口同时失效。** 线上 v136 已部署，但 `releases/` 只到 v128、CHANGELOG 最高 v128（A4-06）；`release.sh` 在提交/部署前写记录、未接部署报告，还允许 `--skip-tests` / `--no-record`（A4-07）；Pages 部署工作流不依赖门禁，CI 只覆盖 5 个门禁步骤（A4-09）。v129–v136 实际上是靠 CI 子集 + Pages 自动部署上线，缺少可复核的发布证据。
3. **唯一部署核验地址指向 404 的 `/qintianjian/`；文档与许可状态也互相矛盾。** 实际 Pages 是 `/PROJ-2026-002/`，本地/线上 sw.js 字节一致；`deploy.sh` 的线上核验逻辑会因 404 HTML 与本地哈希不匹配而硬失败（A4-05）。README 仍写「未开源 / MIT」「不下断语」，公开仓库无 LICENSE；依赖中存在 ISC/BSD 包但声明只用 MIT/Apache（A4-12、A4-13）。

**可靠的部分（避免只报忧）**：`check-modules` 83 文件/202 import 全通过；`test-classic` 76 项、`test-classic-feed` 45 项、内核 vitest 619 用例全通过；`build-vendor --check` 两次输出哈希一致且 580 次行为对拍通过；vendor/build 产物与 `app/sw.js` 的线上字节核验一致；tracked 文件未发现 token/密钥模式。当前工作树在写本报告前是干净的，本轮未修改任何项目源码。

**发现数：17 条（P0 4 条、P1 5 条、P2 6 条、P3 2 条）。**
