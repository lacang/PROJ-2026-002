# 钦天监 · 非中式西学内核独立审计（A2）

> **状态：本轮范围已完成（外部对拍与浏览器未复核项见 §4）**
> 审计员：A2（core-west-auditor）· 只读审计，未修改任何源码/测试/产品文档
> 仓库：`/opt/data/work/qintianjian` · 分支 `main` · HEAD `78b86b1`（2026-12-17）
> 运行环境：Node v26.12.1；无 Chrome，未执行浏览器门禁
> 审计日期：2026-12-19

## 1. 覆盖清单（模块 × 已通读 / 已测 / 未覆盖原因）

| 模块 | 状态 | 覆盖内容与边界 |
|---|---|---|
| `liuyao-core/src/astro.ts` | 已通读 + 已测 + 临时探针 | 本命盘、`normalizeAstroInput`、validate/timeContext 接入、尊贵/宫位/福点；重点核对时间口径与输出同口径 |
| `liuyao-core/src/astroSky.ts` | 已通读 + 已测 + 临时探针 | 当下天象、月相、换座、水星逆行；极端年份、`lookaheadDays`、月龄另做探针 |
| `liuyao-core/src/astroTiming.ts` | 已通读 + 已测 + 临时探针 | 小限/法达、时间换算；发现 P1（A2-01） |
| `liuyao-core/src/astro-constants.ts` | 已通读 | 星体顺序、七政集合、中英映射、月相名称 |
| `liuyao-core/src/vedic.ts` | 已通读 + 已测 + 临时探针 | 恒星黄道、九曜、27 宿、D9/D10/D7、Vimshottari、Panchanga；外部星历对拍未重跑 |
| `liuyao-core/src/mansion.ts` | 已通读 + 已测 + 临时探针 | 28 宿距星、EQD/ECT、中星、值宿；中星/值宿另做独立探针 |
| `liuyao-core/src/mansions-data.ts` | 已通读 | 28 宿顺序、距星 J2000、授时历宿度；未逐星与 SIMBAD 复核 |
| `liuyao-core/src/cards/engine.ts`、`types.ts`、`spreads.ts` | 已通读 + 已测 | CSPRNG、拒绝采样、Fisher-Yates、牌组/牌阵注册、绘制与复制；检查确定性/随机性边界 |
| `liuyao-core/src/cards/rws/**` | 规则与数据抽样通读；全量字段脚本核验 | 78 张计数、id、经典原文层、图像映射已用脚本全量检查；英文原文未与外部底本逐字对读 |
| `liuyao-core/src/annotations/index.ts`、`reading.ts` | 已通读 + 已测 | 64 卦查询、十翼、八域读法；引文做了独立全文匹配（见 A2-05） |
| `liuyao-core/src/annotations/data/zhouyi.lite.ts` | 已测 + 结构核验；未逐字全文通读 | 85 KB 内联数据，用既有 64 卦结构测试核验；未与外部底本逐字复核 |
| `liuyao-core/src/vendor/bigfish-qimen/**` | 头/类型/LICENSE/局表抽查 + 已测 | 1428 行引擎未逐行复核；`qimen.test.ts` 与 vendor parity 通过 |
| `app/js/{astroview,astromodes,skyview,mansionview,cardsview,tarotview,tarotdeck-*,tianxiangcalendar,todaycard}.js` | 调用面静态通读 | 未跑浏览器；只读核对调用参数、时间展示、随机来源；`todaycard.js` 仅调用面 |
| `app/js/yangzhai/**` + `app/vendor/{bazhai-core,xuankong-core}.js` | 核心逻辑通读 + 桩测/探针 | 八宅、玄空、金锁、三合；玄空 216 盘金标准包缺失，未复跑；见 A2-06/A2-07/A2-11/A2-12 |
| 导出面与 vendor 同步 | 已测 | `src/index.ts` 导出核对；`tools/build-vendor.mjs --check` 通过 159 导出 / 580 次对拍；未检出 bundle 漂移 |
| 雷诺曼（Lenormand） | 已核对现状 | v120 已撤下牌组/视图；`cards/types.ts` 保留 `lenormand` 枚举但无内建牌组、无牌阵；`grep` 未发现 app 活路径。无活动实现，不产生本轮发现 |
| 对应测试 | 已跑基线 | `liuyao-core` 32 文件 / 619 用例全绿；玄空/阳宅测试未纳入 `npm test` |

## 2. 测试基线

- `cd liuyao-core && npm run typecheck`：退出码 **0**（`tsc --noEmit` 无错误）。
- `cd liuyao-core && npm test`：**32 个测试文件、619 个用例全部通过**（约 42 s）。
  - stderr 有非致命噪声：`Failed to load source map for app/vendor/liuyao-core.js`（找不到 `index.js.map`）与 Node `localStorage` 实验性警告；不影响测试结论。
- `node tools/build-vendor.mjs --check`：**通过**。导出面 159 个导出全部存在；580 次调用 / 29 个函数 / 20 个紫微命例 / 109,464 个叶子字段逐字段一致；bundle 2,629,753 字节一致。
- 玄空测试：`xuankong_tests/test_xuankong.mjs` 的官方入口硬编码 `/Coze/...` 路径，在当前工作区直接运行失败；改为工作区路径后复跑 **17 passed / 1 failed**，唯一失败是金标准 npm 包 `/tmp/xk` 不存在，**216 盘金标准对照未完成**（见 A2-12）。
- 阳宅测试：`node yangzhai_tests/test_yangzhai.mjs app` 通过；不带 `app` 参数时路径不成立。该测试不在 `npm test` 与 `npm run typecheck` 中。

## 3. 发现列表

> 编号规则：A2-xx；严重度 P0–P3；每条标出「确定 bug / 设计风险 / 测试缺口」。归属为建议，不代表建议一定落在该层。

### A2-01 · P1 · 确定 bug — 古典推运忽略城市/历史夏令时，扁平入参静默按 +8 计算

- **文件:行**
  - `liuyao-core/src/astroTiming.ts:34-39`（`FlatBirth` 没有 city/place）
  - `liuyao-core/src/astroTiming.ts:67-83`（扁平入参 `utcOffsetHours: f.utcOffsetHours ?? 8`，不查城市、不还原 DST）
  - `liuyao-core/src/astroTiming.ts:112-133`（用错误偏移独立重算本命盘）
  - 实际调用：`app/js/astroview.js:545-547`、`:709-710`；`app/js/state.js:49-67`（`birthArgs()` 带 city/place、不显式带 offset）
- **证据 / 复现**
  - 纽约出生 `2024-06-15 20:00`，`paipanXingpan` 经 timeContext 得 `utcOffset=-4`、UTC `2024-06-16 00:00`、上升射手；
  - 同一扁平参数传 `guDianTuiYun`：得到用 +8 重算的盘，年小限为「处女」；嵌套传入 `utcOffsetHours:-4` 时年小限为「水瓶」。正确年小限应由上升射手 + 2 岁轮转得到水瓶。
  - 沈阳 `1988-07-15`（中国夏令时，正确偏移 +9）：`paipanXingpan` 偏移为 9、h=0 时上升白羊；同一扁平参数在 `guDianTuiYun` 内按 +8 重算，年小限为巨蟹（错），按 +9 为双子（对）。
  - 临时探针：`/tmp/a2_probe1.ts`、`/tmp/a2_probe2.ts`、`/tmp/a2_dst.ts`（只写 /tmp，未改项目）。
- **影响**：只要出生地/时区不是 +8，或出生时处于历史 DST，星盘页的「年度小限 / 本月小限 / Firdaria」就可能整宫、整主星错位；而本命盘本身是正确的，形成同页两套互相矛盾的数据。当前前端活路径正是传扁平 `args`，必然命中。
- **修复建议**：让 `guDianTuiYun` 复用统一时间层（`normalizeAstroInput` / `resolveTime`），接受 `city/place/trueSolarTime` 并返回生效的 `utcOffsetHours`、UT 与 warnings；不要再把缺省偏移默认为 +8。短期前端至少传 `chart.time.utcOffsetHours`（但历史 DST 仍应以统一层为准）。测试覆盖非 +8、1988 中国 DST、跨日边界。
- **建议归属**：core（主）/ app（调用参数）
- **验证方法**：纽约 `-4`、沈阳 1988 `+9`、北京 `+8` 三组，`guDianTuiYun` 的小限与法达须与 `paipanXingpan` 同 UT 盘的独立重算一致；将现有 `astro.test.ts` 从单一沈阳样例扩展到上述三组。

### A2-02 · P2 · 确定 bug — ECT 坐标架的「中星」经度算错，约差 3.7°–4.9°，可致中星宿名错位

- **文件:行**：`liuyao-core/src/mansion.ts:241-245`（`merLon = frame === 'eqd' ? lmst : eqToEclApprox(...)`）、`liuyao-core/src/mansion.ts:274-289`（`eqToEclApprox`）。
- **证据 / 复现**：ECT（黄道宿度）下把「赤经=LMST、赤纬=0 的赤道点」旋转成黄经当作中星。独立解「黄道 β=0 且 RA=LMST」的点，与代码输出比较：
  - `2026-01-01T00:00Z`：代码 `meridianLon=214.727°`、中星宿「角」；独立解 `219.468°`、「亢」；差 `-4.741°`。
  - `2026-06-21T12:00Z`：代码 `204.211°`；独立解 `208.109°`；差 `-3.898°`。
  - `2026-12-21T00:00Z`：差 `-3.886°`。
  - 独立方案不使用项目代码：由 ECT→EQD 旋转扫描/求根，找 ecliptic longitude β=0 且 RA=LMST 的解；探针 `/tmp/a2_probe2.ts`。
- **影响**：ECT 模式下星官盘「中星」指针/宿名不准确；尤其在窄宿（觜/参等）附近可能报错宿名。EQD 默认模式不受影响。产品将 EQD/ECT 作为两套并列口径，ECT 应可被天文复核。
- **修复建议**：ECT 中星应求黄道上与本地子午圈相交的点（给 LMST 求 RA=LMST 的 λ），不能拿赤道点转黄经；同时把 `meridianLon` 的数学定义写进注释/测试。增加 0°、90°、180°、270° 及冬至/夏至的独立公式回归。
- **建议归属**：core
- **验证方法**：独立数值解 vs `mansionSnapshot(...,'ect').meridianLon`，全年抽样最大差 < 0.01°；确保中星宿名与 `mansionAtLon(...,'ect',meridianLon)` 一致。

### A2-03 · P2 · 确定 bug — 「值宿」按 UTC 日界换宿，东八区 00:00–08:00 显示前一日

- **文件:行**：`liuyao-core/src/mansion.ts:329-334`（`Date.UTC(2000,0,7)` 锚点与 `Math.floor((now - anchor)/86400000)`）。
- **证据 / 复现**：
  - `2026-12-19T00:30+08:00` → `zhiSu` 返回 `zhiri=奎, index=14`。
  - 同日 `2026-12-19T08:30+08:00` → `zhiri=娄, index=15`。
  - 即东八区同一天的值日宿在 08:00 才跳变；锚点 `2000-01-07T00:00Z` 实为北京 `2000-01-07 08:00`。
- **影响**：每日值宿是星官页/复制文本中的事实字段，东八区用户每天有 1/3 时间看到前一天值宿；如果按 23:00 子时换日，错位还会更长。`zhiSu` 没有地点/时区参数，无法正确表达全球用户。
- **修复建议**：显式接受地点或 UTC 偏移（或本地民用日日期），按产品约定的日界（建议明确 23:00 或 00:00）计算；把锚点日期与其时区写入注释。增加 00:00/23:00/08:00 与不同时区的回归测试。
- **建议归属**：core（签名/日界）+ app（传入观测地/时区）
- **验证方法**：北京、洛杉矶同一天同一瞬间的 `zhiri` 应按各自当地日期与偏移变化；东八区 00:00–07:59 与 08:00 不应拿同一日序。

### A2-04 · P2 · 确定 bug — 「月龄」按相位角线性折算，实测偏差可达约 0.94 天

- **文件:行**：`liuyao-core/src/astroSky.ts:150-156`（`ageDays = angle/360 * 29.530588853`）；展示：`app/js/skyview.js:157`、`:197`（显示「月龄 X 天」）。
- **证据 / 复现**：`2026-11-20T12:00Z`，`shouyeTianxiang().moon.ageDays = 10.272`；用 astronomy-engine 的 `SearchMoonPhase(0, ...)` 找上一朔时刻为 `2026-11-09T07:02:42Z`，真实月龄 `11.206` 天，差 `0.935` 天。原因是月行速度不均匀，月相角不等于时间比例。
- **影响**：产品声称「只报事实」，但把近似相龄标成「月龄」；误差接近一天，可能改变用户对月相/月宿的日期判断。
- **修复建议**：优先用最近一次朔（日月合相）时刻计算真实月龄；若为性能/复杂度保留线性近似，则字段/UI 改为「相龄（按平均朔望月折算）」并注明近似，不冒充实测天数。补测试：全年逐日取至少 12 个时点，与独立朔时刻比较。
- **建议归属**：core + app（文案）
- **验证方法**：与 `SearchMoonPhase(0)` 或独立天文历表比较，最大误差应 < 0.01 天（或明确改名后记录近似边界）。

### A2-05 · P2 · 确定 bug（数据一致性）— 《增删卜易》引文并非连续原文，13/26 条全文对不上；测试只验前 10/16 字

- **文件:行**：`liuyao-core/src/annotations/reading.ts:7-10`、`:26`（声明「原文照录，仅做标点/显字规整」）；样例 `:62`、`:64`、`:161`、`:208`；测试 `liuyao-core/test/reading.test.ts:103-119`，特别是 `:113`。
- **证据 / 复现**：去掉标点空白后，用 `reading.ts` 的 38 条引文与 `liuyao-core/data/annotations/zengshan_buyi.json` / `bushi_zhengzong.json` 全文比对：
  - 26 条《增删卜易》引文中 **13 条**不是对应章的连续子串；12 条《卜筮正宗》引文测试仅验格式，未做原文校验。
  - 例 1（`reading.ts:62`）：引文省略「上至国计下至营谋无不以财为用」等关键句，未加省略号；原文「上下连心，上至国计……公私占卜皆以财为用神」被剪成「上下连心，公私占卜皆以财为用神」。
  - 例 2（`reading.ts:64`）：引文删去「财与兄爻同动必主阻隔破耗」这一转折句，保留后面「倘若得子孙与兄弟同动……」；语义已改变。
  - 例 3（`reading.ts:161`）：引文多处删字/并句，未标省略。
  - 测试 `reading.test.ts:113` 只检查 `body.includes(probe.slice(0,16)) || ...`，即只要开头 10–16 字命中即通过。
- **影响**：以「原文照录+可溯源」为产品铁律，读者/外部 AI 会把这些拼贴句当原典；删掉关键限制句会把古籍意见引向相反方向。这不一定是伪造，但属于确定的「引文不等于原文」。
- **修复建议**：二选一并统一落库：① 只收连续原文；② 如节选，用「……」标出省略，前后片段各自可全文验证。测试改为全串规范化匹配或按省略号分段逐段匹配；《卜筮正宗》若有可靠底本，补同样校验。对已错引的句子逐条人工复核署名与文本。
- **建议归属**：core（数据）+ ops（校勘记录）
- **验证方法**：同上的全文比对脚本，目标 fail=0；每条引文至少能定位到章节原文，并有逐条校核人/日期记录。

### A2-06 · P2 · 确定 bug — 三合水法未覆盖八干坐山，8/24 朝向整张卡静默消失

- **文件:行**：`app/js/yangzhai/yangzhai-jinsuo.js:89-109`（只映射 12 地支与 4 维 `SIWEI`，无甲庚丙壬乙辛丁癸）；`app/js/yangzhai/yangzhaiview.js:448-454`（`catch` 后 `return ''`）。
- **证据 / 复现**：扫描 24 山，`facingDeg=15,75,105,165,195,255,285,345`（坐山为丁、庚、辛、壬、癸、甲、乙、丙）时 `judgeSanheWater` 抛「坐山无法定三合局」，页面直接不渲染三合卡；其余 16 个朝向正常。临时探针 `/tmp/a2_yz.ts`。
- **影响**：产品自称四派并列；三分之一朝向直接少一派结果且无提示，用户会误以为该派无结论/没有数据。这是数据表不完整，不是流派分歧。
- **修复建议**：为八干建立三合局归属（按通行双山/兼向规则），或在坐山落干时明确显示「三合以兼向定局，本版未支持，需人工覆核」，不得静默 `return ''`；测试 24 山全部必须返回 results 或显式 unsupported 状态。
- **建议归属**：app（阳宅模块）
- **验证方法**：24 山循环无 throw；对不支持的朝向必须有 UI 占位/说明及单元测试。

### A2-07 · P2 · 确定 bug（口径未实现且未披露）— 阳宅命卦只用整年，立春前出生不归上一年，UI 却无提示

- **文件:行**：`app/js/yangzhai/yangzhaiview.js:233-235`（只收出生年）；`:244-253`、`app/js/yangzhai/yangzhai-judge.js:89-97`（直接 `lifeGua(year, gender)`）；`app/vendor/bazhai-core.js:6-8`（注释承认「立春前出生本应归上一年……UI 已就此提示」）；但 `yangzhai` 模块无「立春」提示文字。
- **证据 / 复现**：`lifeGua(2000,'male')=离（东四）`，`lifeGua(2001,'male')=艮（西四）`。2001-01-15（立春前）出生者按古法应取 2000 年命卦，代码因只收到 2001 年而判为西四；命宅分组与四吉方全部反向。用户界面从 `yz-birth` 只读年，无法修正。
- **影响**：每年 1–2 月出生者（尤其立春前后）命卦可能错一组；而 UI 文案与源码注释互相声称已提示，用户看不到。
- **修复建议**：出生信息增加月日（或直接从现有 `birthDate()` 取完整出生时刻），按立春界分年；若产品坚持只收年，必须在第 3 步显式写「仅按公历年，不计立春；立春前出生请填上一年」，并让测试锁定该风险。`lifeGua` 本身可保留纯函数，但调用层必须明确年份口径。
- **建议归属**：app（输入/提示）+ core（如需历法界）
- **验证方法**：2000/2001 年立春前后各一组，命卦分组与四吉方一致；若仍不提示，UI 测试应明确覆盖「仅按整年」这一限制。

### A2-08 · P2 · 测试缺口 — 上述关键时间口径在 `npm test` 中完全没有回归网

- **文件:行**：`liuyao-core/test/astro.test.ts:12-15`（唯一出生地用沈阳 `+8`）、`:84-105`（推运只用嵌套 `birth` 且无城市/DST）；`grep` 显示无 `zhiSu`/中星 ECT 经度/`ageDays`/极端年份测试；玄空/阳宅测试不在 `npm test`。
- **证据 / 复现**：
  - `npm test` 全绿，但 A2-01/02/03/04 仍全部复现；
  - `astro.test.ts` 只覆盖 1994 沈阳和 2026 北京时刻；`guDianTuiYun` 的测试没有 city、非 +8、DST；
  - 星官测试只测边界与觜参名实（`test/boundary-fix.test.ts`），不测中星数学解、不测值宿日界。
- **影响**：这些 bug 会被「619 全绿」掩盖；后续改动无法防止回归。`npm test` 的绿不能代表本审计范围内的真实性。
- **修复建议**：补测试：纽约 `-4`、沈阳 1988 DST `+9`、跨日/跨年、ECT 中星独立公式、值宿多时区、月龄真实朔、`lookaheadDays` 非法值、极值 lat/year；把玄空/阳宅测试纳入可移植的测试入口。
- **建议归属**：core（test）+ ops（门禁）
- **验证方法**：先让新增断言在旧代码失败，再在修复后通过；这是门禁有效的必要条件。

### A2-09 · P3 · 设计风险（边界不统一）— 天象/星官接受极端年份与非法参数，其他模块却限制 1600–2200

- **文件:行**：`liuyao-core/src/astroSky.ts:84-88`（只检 Date，不检年份）、`:117-118`（`lookaheadDays` 未校验）；`liuyao-core/src/mansion.ts:200-208`、`:292-336`（`mansionAtLon` 无校验）；对照 `liuyao-core/src/astro.ts:165-170`（星历区间 1600–2200）。
- **证据 / 复现**：
  - `shouyeTianxiang(new Date('9999-12-31'))` 返回完整行星/月相结果，无 warning；`0001`、`1500`、`2201` 同理。
  - `shouyeTianxiang(date, NaN/Infinity)` 静默当 0 天（不抛错）；`-1`/`0`/`1e6` 才由库抛英文错误。
  - `mansionAtLon(date,'eqd',NaN)` 返回 `ruDu:NaN`（JSON 序列化后为 null）；`mansionSnapshot(...,{lat:91})` 仍返结果。
  - 探针 `/tmp/a2_sky.ts`。
- **影响**：极端年份/纬度在界面看起来与正常结果一样可信；若时间条/复现码允许导入，用户无法辨别库已超出可信星历范围。与其他模块的拒绝策略不一致。
- **修复建议**：统一用 `validateDateTime` 的星历区间与 `validateGeo` 校验 `astroSky`/`mansion`；`lookaheadDays` 限定有限、合理范围（如 0–120 天）；不在支持范围的调用应抛出明确中文错误或至少返回 `warnings`。明确记录各模块的星历可信区间。
- **建议归属**：core
- **验证方法**：极端年份、极区纬度、NaN、负 `lookaheadDays` 全部有确定的抛错/警告与测试；正常路径不回归。

### A2-10 · P3 · 确定 bug（牌组元数据）— Sola Busca 声明关闭逆位却允许逆位；Visconti 缺牌数量描述自相矛盾

- **文件:行**：`app/js/tarotdeck-sb.js:8`（注释「1491 年原版无逆位传统……故本牌组关闭逆位」）、`:58`（实际 `allowsReversal: true`）；`app/js/tarotdeck-hist.js:46-47`（description 称缺 5 张，source 称缺 4 张）、`:68-69`（过滤器实际删 5 张：恶魔/塔/圣杯国王/星币骑士/宝剑三）。
- **证据 / 复现**：静态读码即可确定；`ensureSolaBusca()` 注册的牌组 `allowsReversal` 为 true，`tarotview` 洗牌会让 Sola Busca 出逆位；Visconti 的 `cardCount=73`（78−5）与 source 的「少 4 张」冲突。
- **影响**：Sola Busca 的界面声明/历史口径与实质抽牌不一致；Visconti 来源说明错 1 张，影响可追溯性。两者都不是 RWS 主牌组，故 P3。
- **修复建议**：确认产品意图：若关闭逆位，改 `allowsReversal:false` 并把说明改回去；若保留 Waite 逆位层，则删掉「关闭逆位」注释并在说明中明示是「现代逆位对照」。Visconti 的 source 与 description 统一为 5 张（或调整 filter 与计数）。
- **建议归属**：app
- **验证方法**：读取 manifest 断言 `allowsReversal` 与说明一致；牌组张数/缺牌清单三方一致。

### A2-11 · P3 · 确定 bug（用户可见文案）— 阳宅结果页仍写「玄空飞星本版未接入」，同页却输出玄空盘

- **文件:行**：`app/js/yangzhai/yangzhai-judge.js:27-30`（`SOURCE_NOTE` 末句「玄空飞星（三元九运）属另一体系，本版未接入」）；`app/js/yangzhai/yangzhaiview.js:362` 调用 `xuankongHTML()`，`:381-413` 输出玄空盘。
- **证据 / 复现**：读码；第 5 步结果页同时渲染八宅「算法与典籍依据」中的该句和「玄空飞星 · 另一派」卡。静态即可确定矛盾。
- **影响**：用户会以为玄空没有接入/数据不可信；也降低对流派并列声明的信任。
- **修复建议**：更新 `SOURCE_NOTE`，明确八宅与玄空已并列接入，并保留各自 `SOURCE_NOTE`；补一条 UI/文本测试。
- **建议归属**：app
- **验证方法**：结果页 `SOURCE_NOTE` 不再含「本版未接入」，同时含「已接入」「并列」等词。

### A2-12 · P3 · 测试缺口（可移植性/门禁）— 玄空金标准测试硬编码 `/Coze` 绝对路径，当前工作区无法直接跑

- **文件:行**：`xuankong_tests/test_xuankong.mjs:10-12`（`VENDOR='/Coze/Drive/编程专家/每日六爻/app/vendor/xuankong-core.js'`、`JUDGE=...`、`GOLDEN='/tmp/xk/package/dist/index.mjs'`）；`yangzhai_tests/test_yangzhai.mjs:5` 的默认 APP 路径也需要外部参数。
- **证据 / 复现**：`node xuankong_tests/test_xuankong.mjs` → `ERR_MODULE_NOT_FOUND`，解析到 `/Coze/...`；改用本工作区路径后 17/18 通过，唯一失败仅为金标准包缺失。`npm test` 只跑 core 的 32 个文件，不含这些脚本。
- **影响**：玄空/阳宅的改动没有自动回归；A2-06 的八干缺失与 A2-08 的测试缺口无法被门禁拦截。
- **修复建议**：用 `import.meta.url`/`process.argv` 解析仓库路径；金标准包存在时做 216 盘对照、缺失时明确 `SKIP` 并退出非零（或 CI 安装）；将可运行子集纳入统一测试入口并记录在门禁说明中。
- **建议归属**：ops（测试/门禁）+ app
- **验证方法**：在工作区任意 cwd 运行通过；没有金标准时报告可解释的 skip，不能假装全绿。

### A2-13 · P3 · 设计风险（语义不一致）— 吠陀 `isNewMoonConj` 的 6° 阈值与 Tithi=1 的 12° 不同，初一可能为 false

- **文件:行**：`liuyao-core/src/vedic.ts:696-703`（6° 判定）；`:444-456`（Tithi 每 12°）；`:201-209` / `:793`。
- **证据 / 复现**：`2026-11-09T19:00Z`：月日黄经差 `5.660°`、Tithi=1「白月初一」、`isNewMoonConj=true`；`20:00Z`：`6.131°`、仍是「白月初一」、`isNewMoonConj=false`。临时探针 `/tmp/a2_vedic2.ts`。
- **影响**：同一「白月初一」内布尔标记突变；当前 UI 未展示该字段，故未造成可见错误，但导出 API 的数据语义会让后续消费者误解「新月/合相」与「初一月」。
- **修复建议**：明确字段语义：若表示「合相前后 6° 内」则改名/注释并保持；若表示 Amavasya 初一，则用 `tithi.num===1` 或 0–12° 派生，避免与 6° 阈值混用。补两个边界时刻测试。
- **建议归属**：core（+ UI 若消费）
- **验证方法**：同一 Tithi=1 区间内该布尔值应随字段定义一致；文档与命名对齐。

### A2-14 · P3 · 测试缺口 / 随机性设计风险 — RWS 数据完整性未被测试锁住，牌桌随机实现与 core 分叉

- **文件:行**：`liuyao-core/test/cards.test.ts:26-52`（只验 78 张、分组结构、断语禁词；未断言 78/78 有 `classicSource`/`classicText`、未验证图像文件存在）；`app/js/cardsview.js:64-74`（自实现 Fisher-Yates，`rnd` 直接用 `u32 % k`，无拒绝采样）；`app/js/tarotview.js:113-121`（另一套拒绝采样实现）；`liuyao-core/src/cards/engine.ts:11-25`（core 拒绝采样及 `Math.random` 兜底）。
- **证据 / 复现**：本轮脚本确认当前 RWS 78/78 有 `classicSource`/`classicText`（78 条），78 个 `images.ts` 映射文件全部存在于 `app/assets/cards`（目录 79 个含 `sb` 子目录）；但测试不锁这些事实。`cardsview` 的自实现与 core/tarotview 不一致。
- **影响**：未来误删 56 张小牌原文或图片映射不会被测试拦截；`cardsview` 的取模偏差在当前浏览器 CSPRNG 下极小，但属于「真随机/均匀」声明与实现不一致，且三处随机实现增加维护分叉。
- **修复建议**：测试断言每张 RWS 牌有 classicSource/classicText 且图像映射文件存在（Node 可读文件系统）；把 core 的 `shuffle`/`secureRandomInt` 导出给前端复用，避免第三套洗牌；无 Web Crypto 时显式降级提示或至少日志/警告。补充 `cardsview` 的抽牌不重复、正逆位分布边界、牌阵布局测试。
- **建议归属**：core（测试/API）+ app（随机复用）
- **验证方法**：数据完整性测试在删除一张小牌原文时必红；随机性测试只需验证范围/不重复，勿试图测“随机”。

## 4. 未验证 / 待验证项

1. **外部星历与古籍底本未重做**：本轮离线，未重跑 Swiss Ephemeris/DE431、INPOP19、drikpanchang 对拍；未把 27 宿/西方七政与外部星历再次逐点比较，只依赖既有测试、代码与临时几何探针。
2. **RWS/Waite 英文原文**：78 条字段齐全但未与 sacred-texts 或其他 PD 镜像逐字比对；图像只验文件存在，未验图像内容与牌名一一对应。
3. **周易 85 KB 内联数据**：只做结构/测试与抽查，未逐字对校阮刻/其他底本；`reading.test` 的 BZZ 引文源校验未做。
4. **二十八宿距星坐标**：未与 SIMBAD/Hipparcos 重新逐星比对；本轮只核内部顺序、觜参映射与算法。
5. **奇门 vendor 全量**：1428 行厂商引擎未逐行审计；`qimen.test.ts` 7 例与 `build-vendor --check` 通过，但不等价于独立算法审计。
6. **玄空 216 盘金标准**：npm 金标准包 `/tmp/xk` 缺失，未复跑；17/18 通过但第 18 项实际为 skipped/failed。
7. **浏览器与视觉**：无 Chrome，未跑浏览器门禁；所有 UI 结论来自静态读码，不声称“真机可见”。
8. **时间展示口径**：`skyview.js` / `todaycard.js` / `tianxiangcalendar.js` 将天象事件固定显示为北京时间（且复制文本注明），未随观测地/时间条时区变化。产品规则若定位「钦天监始终北京时间」则属设计选择；若应跟随当前观测地，需另立 issue。**本轮未按 bug 计数。**
9. **版本记录断层**：README/前端为 v136，但 `CHANGELOG.md` 最新为 v128、`releases/` 最新为 v128；本轮无法据文档复原 v129–v136 变更，仅作为审计追溯注记，不纳入代码缺陷计数。
10. **随机性产品意图**：牌阵是刻意真随机（不可由相同输入复现），与“确定性优先”的项目铁律存在产品级张力；本轮按既有牌桌设计记录，未把它判为缺陷。

## 5. 结论摘要（最高风险 3 条以内）

本轮共 14 项发现：**P1 × 1、P2 × 7、P3 × 6**（其中确定 bug 9 项、测试缺口/设计风险 5 项）。

1. **A2-01（P1，已确认）**：古典推运链路没有接入统一时间层，前端活路径实际按 `+8` 静态兜底；非东八区/历史夏令时出生者的年小限、月小限、法达会与本命盘脱节，且同页显示，风险最高。
2. **A2-02 + A2-03（P2）**：星官模块的 ECT 中星经度存在约 4° 数学错误（可致宿名错位），值宿又固定按 UTC 日界，东八区每天 00:00–08:00 显示前一日。
3. **A2-05（P2）**：26 条《增删卜易》引文有 13 条不是连续原文（部分删掉关键限制句），而测试只验前 10–16 字；“原文照录、可溯源”的产品承诺需要立即校勘修复。

---

## 附：关键探针与命令

```bash
cd liuyao-core && npm run typecheck && npm test
node tools/build-vendor.mjs --check
node yangzhai_tests/test_yangzhai.mjs app
node xuankong_tests/test_xuankong.mjs   # 当前会因硬编码 /Coze 路径失败
```

本轮临时探针（只写 /tmp，不修改项目）：`/tmp/a2_probe1.ts`、`/tmp/a2_probe2.ts`、`/tmp/a2_dst.ts`、`/tmp/a2_sky.ts`、`/tmp/a2_citations.ts`、`/tmp/a2_vedic2.ts`、`/tmp/a2_yz.ts`、`/tmp/a2_age_evidence.ts`。

**状态**：本轮审计完成（覆盖范围见 §1；外部星历/底本/浏览器未复核项已列 §4，不作为已证实结论）。
