# 钦天监 · 全量审计报告（2026-12-19）

- 仓库：`/opt/data/work/qintianjian`（`main`，HEAD `78b86b1`，v136）
- 环境：Node v26.12.1；`TZ=Asia/Shanghai`；**本机没有 Chrome**，浏览器门禁未执行
- 执行方式：多路并行子智能体（2 路中式内核审计、1 路西式/牌类内核、1 路前端 PWA、1 路工程/文档、2 路内核修复、1 路前端修复）；AgentTeams 团队面板因会话工作区根目录 `/.agent-teams` 无写权限未能启动，改用同类分工的并行子智能体完成
- 详细分报告：
  - [`audit-r1-core-cn-a.md`](audit-r1-core-cn-a.md)（会话回报整理）
  - [`audit-r1-core-cn-b.md`](audit-r1-core-cn-b.md)
  - [`audit-r1-core-west.md`](audit-r1-core-west.md)
  - [`audit-r1-web.md`](audit-r1-web.md)
  - [`audit-r1-ops.md`](audit-r1-ops.md)

## 1. 总览

本轮原始发现 **47 条**（含重叠/上游线索）：

| 严重度 | 条数 | 主要来源 |
|---|---:|---|
| P0 | 4 | 门禁必红 / 地址 404（A4-01/02/03/05） |
| P1 | 12 | 时间层/大运/旺衰/推运/前端开关/SW/发布链 |
| P2 | 22 | 算法细节、测试缺口、文档/许可 |
| P3 | 9 | 边界/元数据/文案 |

**结论**：项目核心测试基线是绿的（修复后 34 文件 / 631 用例），但**完整门禁在当前 HEAD 不可全绿、发布证据链断裂**；本轮修掉了一批会直接算错盘/让 UI 失效/让门禁假红或假绿的问题，并新增回归测试。仍有一批 P2/P3 与工程治理问题未动（见 §4）。

## 2. 本轮已修复

### 2.1 内核正确性

| 发现 | 修复 | 回归 |
|---|---|---|
| A1a-01 `resolvePaipanTime` 节气换柱未用绝对时刻 | `timeSync.ts` 传 `jieqiBasis: eff.switchCivil` | `test/audit-fix-p1-a.test.ts`（乌鲁木齐小寒边界） |
| A1a-02 八字大运与年/月柱不同源 | `bazi.ts` 大运改用 `ecJq`（与 `lunarJq` 同源） | 同文件（立春后顺行、首步辛卯） |
| A1a-03 旺衰漏日支克耗、0 分档错 | `bazi-extra.ts` 三档同 verdicts 口径；更新 248 盘自证 | `bazi-extra.test.ts`、`audit-fix-p1-a` |
| A1a-05 公元 1–99 年节气区间被映射成 1900+ | `calendar.ts` 用 UTC 毫秒 + `utcMsOf` 重写日期步进 | `test/audit-fix-p1-b.test.ts` |
| A2-01 古典推运忽略城市/历史夏令时，默认 +8 | `astroTiming.ts` 扁平入参走 `resolveTime`，支持 city/place/DST | `audit-fix-p1-b`（纽约 -4、沈阳 1988 +9） |
| A1b-01 `ZiweiInput` 缺时间层字段 | 补 `city/place/lat/lon/utcOffsetHours/trueSolarTime/...` | typecheck + `audit-fix-p1-b` |
| A1b-02 `ziweiYunXian` 目标日期无校验 | `validateDateTime`（紫微 1900–2100 错误域，中文报错） | `audit-fix-p1-b`（13 月/0 月/2 月 31 日/越界年份） |

### 2.2 前端

| 发现 | 修复 | 验证 |
|---|---|---|
| A3-01 真太阳时开关不驱动实际排盘 | `state.js` 唯一口径 `cfg.trueSolarTime`；`cast.js` 开关/回显/提示同步；`main.js` 复现码还原/生成同步；`apparentSolarTime` 仅作兼容镜像 | 静态检查 + `check-modules` + 相关纯函数测试；浏览器交互待补 |
| A3-02 SW ASSETS 缺首屏依赖；非导航请求回退 HTML | 补 `todaycard/rhythmview/tianxiangcalendar`；`networkFirst` 仅 navigate 回退 `index.html`；install 失败项 `console.warn` | 静态 ASSETS 检查 + `check-modules`；离线实测待 Chrome |
| A3-03 导入案例 id 注入 / 坏数组击穿 | `cases.js` 过滤非对象、id 白名单；`main.js` `data-id` 属性转义 | 静态检查；浏览器导入恶意 JSON 待补 |
| A3-04 观心错误边界容器写错 | `classicview.js` 改为 `#classic-body` / `#classic-detail-body` | 静态检查；异常后恢复待浏览器验证 |
| A3-05 `score-regression` 基线过期 / `check-topics` 读仓外 | `verdict.orig.mjs` 同步 v122 六冲六合名单；`check-topics.mjs` 改读 `content/classics/_build/` | 两项命令均 PASS（见 §3） |

### 2.3 工程与门禁

| 发现 | 修复 |
|---|---|
| A4-01 塔罗 4 门禁硬编码 `/Coze` | 全部按脚本位置推导仓库 `app/`；补齐 `/tmp` 依赖复制；按当前 v129 落座流程更新断言 |
| A4-02 复现码 e2e 仍是 QT1/v2 断言 | 更新为 QT2/v3 断言，保留 QT1 旧码兼容断言（100 项 PASS） |
| A4-03 AI 资料包快照漂移 / v123 硬编码 | 生成器版本改读 `app/sw.js`；重生成六份样例；快照检查 19 文件逐字节一致 |
| A4-04 主题标签门禁隐藏 + 实际 19 步 | `check-topics` 改读仓内正式源与归档；`gates.sh` 无条件执行；文档改为 19 步 |
| A4-05 发布/部署/文档线上地址 404 | `deploy.sh`、`release.sh`、`AGENTS.md` 统一到 `lacang/PROJ-2026-002` |
| A4-14 门禁退出码 3 被压成 1 | 文档如实说明当前折成 1（未改实现行为） |
| A4-10 门禁文档与实现不符 | 更新 AGENTS 架构表、门禁表、quick/no-tests 说明、test-gates 覆盖范围；v119 退役 |
| A4-11 README 发版顺序相反 | 改为 release→提交推送→deploy→sha256 核验→补记录 |
| A4-09 CI 覆盖不足 | 本轮尝试把更多无浏览器门禁加入 CI，但推送凭据缺少 `workflow` scope，无法更新 `.github/workflows/gates.yml`，该改动已撤回；**CI 覆盖与 Pages 部署仍未依赖完整 gates**，未关闭 |

### 2.4 测试/样例

- 新增 `liuyao-core/test/audit-fix-p1-a.test.ts`（3 用例）、`audit-fix-p1-b.test.ts`（9 用例）。
- 更新 `bazi-extra.test.ts` 中固化旧公式的断言。
- 重生成 `aipack-samples/`（19 文件）并更新 README 标题。

## 3. 验证证据（本轮实跑）

| 命令 | 结果 |
|---|---|
| `cd liuyao-core && TZ=Asia/Shanghai npm run typecheck` | PASS（rc 0） |
| `cd liuyao-core && TZ=Asia/Shanghai npm test` | PASS：34 文件 / 631 用例 |
| `node tools/build-vendor.mjs --check` | PASS：159 导出 / 580 调用的对拍一致 |
| `node tools/check-modules.mjs` | PASS：83 文件 / 202 条相对 import 0 断链 |
| `node tools/test-classic.mjs` | PASS（76 项） |
| `node tools/test-classic-feed.mjs` | PASS（45 项） |
| `node tools/check-topics.mjs` | PASS（32 项） |
| `node v91_src/check_sharecode_v2.mjs` | PASS（100 项） |
| `node v91_src/check_tarot_data.mjs` | PASS |
| `node v91_src/check_tarot_view.mjs` | PASS |
| `node v91_src/check_tarot_v120.mjs` | PASS |
| `bash _lnsrc/ln_stub_test/build.sh` | PASS |
| `node _lnsrc/ln_stub_test/tarot_smoke.mjs` | PASS（77） |
| `node _lnsrc/ln_stub_test/v111_smoke.mjs` | PASS（40） |
| `node tools/aipack-snapshot-check.mjs` | PASS（19 文件逐字节一致） |
| `node tools/score-regression.mjs` | PASS（393216/0 逐盘，435460 断言 0 失败） |

**未运行（环境/风险）**：
- `verify-browser.mjs`、`verify-offline.mjs`、`test-classic-ui.mjs`、`test-classic-feed-ui.mjs`、`test-force-refresh-ui.mjs`：本机无 Chrome。
- `tools/test-gates.mjs`：需要 Chrome，且会 `git checkout --` 还原注入文件；当前工作区有未提交修复，未运行。
- 真机（iOS Safari / 微信）未测。

## 4. 仍待处理

### P0/P1
- **A4-06**：v129–v136 无 `releases/vNNN.json`、CHANGELOG 之前停在 v128；无法在本轮补造历史门禁证据，需主人决定是否按可确认事实回填并标注“缺明细”。
- **A4-07**：`release.sh` 仍在提交/部署前先写 preliminary 记录；建议按新提示在部署后执行 `release-record --version ... --deploy-report ...` 收尾，或重排脚本。
- **A4-08**：`test-gates` 仅覆盖约 4 类门禁且未接入 gates/CI。
- **A4-09**：Pages 部署工作流不依赖 gates 通过；CI 成功不代表完整门禁绿。
- **A1a-04**：`castByTime` 的 `Date` 语义（墙钟 vs 绝对时刻）待产品裁决；本轮未改，避免破坏前端手动起卦时间。
- **A3-06**：塔罗自由牌阵复现码仍会退化为内建牌阵（未改；需扩展码格式/还原逻辑）。

### P2/P3（未改，详见分报告）
- A2-02 ECT 中星经度数学错误；A2-03 值宿 UTC 日界；A2-04 月龄近似；A2-05 13/26 条《增删卜易》引文非连续；A2-06 三合水法缺八干；A2-07 阳宅命卦未计立春；A2-09 极端年份/参数无校验；A2-10 牌组元数据；A2-11 文案；A2-12 玄空金标准测试路径/缺金标准包；A2-13/14 语义与测试缺口。
- A1b-03 童限大限区间语义；A1b-05 紫微四化前端重复实现。
- A4-12 README 许可/仓库状态与无 LICENSE；A4-13 依赖含 ISC/BSD 与“只用 MIT/Apache”声明不一致；A4-15 TD-001 未关闭/修复在未合并分支；A4-16/17 文档计数与版本一致性覆盖缺口。

## 5. 建议下一步（按顺序）

1. 在带 Chrome 的环境跑 `bash tools/gates.sh`（当前 19 步），重点补跑 6–11 的浏览器/离线/交互门禁。
2. 真机（iOS Safari / 微信）验证真太阳时开关、SW 离线首访、案例导入、塔罗自由牌阵。
3. 决定是否 bump 到 v137、提交并走发布流程；**当前改动未提交、未部署、版本仍 v136**。
4. 按优先级处理 §4 的 P1/P2，特别是 release 证据链、CI 阻断、castByTime 契约与 A2 的引文/历法问题。

## 6. 环境与流程说明

- 本次未改 `lib`/未联网、未 push、未部署、未 bump。
- AgentTeams 团队状态目录默认在会话工作区根下（当前为 `/`，hermes 无写权限），因此团队面板未能建立；本报告与修复由并行子智能体完成。若要看到 AgentTeams 面板，建议在 workspace 为 `/opt/data/work/qintianjian` 的会话中重跑，或调整该会话工作区。

## 7. 最终验证补记（2026-12-19 02:35 左右）

- 使用 `/opt/hermes/tools/chromium-1208/chrome-linux64/chrome`（`QT_CHROME`）实跑 **完整 19 步门禁**：`bash tools/gates.sh --expect-version 137` → **19/19 全绿**（约 98s，报告 `/tmp/gates-137.json`）。
- 补跑通过：`verify-browser`（12 页 + 3 复入）、`verify-offline`（预缓存 43 项全命中、断网 0 文件送出、controller=true）、经典/遇见/强制刷新三个真实交互门禁。
- 浏览器门禁额外抓出并修复：
  1. `app/js/main.js` 的 SW 注册包在 `load` 回调里，动态入口启动后 `load` 已过导致 **SW 从未注册**（离线全废）。改为 `document.readyState === 'complete'` 时立即注册，否则再等 `load`。记录：`audit/fix-sw.md`。
  2. `tools/lib/cdp.mjs` 在 Chrome 刚启动时偶发 `/json/list` 尚无 page target，门禁随机红。加 15s 轮询等待。记录：`audit/fix-cdp.md`。
  3. `tools/_bump_impl.py` 的 gate 3 仍要求所有懒加载视图都进 SW ASSETS，与 v134+ 的「核心壳预缓存 + 视图按需缓存」设计冲突，导致无法 bump。改为只检查 `CORE_KEYS` + ASSETS 内 JS 的静态 import 闭包；同时把核心壳缺的 5 个静态依赖（`classical/reading/jingzhuanview/readingview/najiaview`）补进 `app/sw.js` ASSETS。记录：`audit/fix-bump-gate.md`。
- `node tools/test-gates.mjs`（门禁故障注入自测）：修复用例 K 注入点后 **11/11 通过**。
- 版本已 bump 到 **v137**，commit `0357a0c` 已推送并部署成功：**github.io 线上 `sw.js` 与本地字节一致 / `index.html ?v=137`**（2026-12-19 02:38 UTC+8 左右）。发布证据见 `releases/v137.json`。真机（iOS Safari / 微信）仍未测。
