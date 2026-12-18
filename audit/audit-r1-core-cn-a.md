# 钦天监 · 中式内核审计 A1a（时间层 / 六爻 / 八字）

> 状态：**会话回报整理版**。原 A1a 审计会话因单轮时长上限中断、未落盘；以下要点来自该会话的最终回报，
> 未重新逐条补跑原始探针。其余三份审计报告为完整落盘版。
> 仓库：`/opt/data/work/qintianjian`，HEAD `78b86b1`（v136），分支 `main`；本机无 Chrome，未跑浏览器门禁。
> 日期：2026-12-19。

## 覆盖

- `liuyao-core/src/timeSync.ts`、`calendar.ts`、`timeSync`、`timecast.ts`、`paipan.ts`、`najiaAnalysis.ts`、`guaTable.ts`、`guashen.ts`、`shensha.ts`、`wangshuai.ts`、`wuxing-rel.ts`、`bazi.ts`、`bazi-extra.ts`、`meridian.ts`、`input.ts`、`validate.ts`、`format.ts`、`constants.ts` 及对应测试；只读检查 app 侧调用。
- 测试基线：`cd liuyao-core && npm run typecheck` 通过；`npm test` 32 文件 / 619 用例全绿（审计时基线；修复后 34 文件 / 631 用例）。
- 历史 `audit2/`、`audit3/` 仅作线索，本轮重新核实。

## 发现（按严重度）

### A1a-01 · P1 · 定 bug — `resolvePaipanTime` 的节气换柱未用绝对时刻基准
- 文件：`liuyao-core/src/timeSync.ts:105`；对照 `bazi.ts:176-181`、`paipan.ts:121`。
- 现象：调用 `solarToSiZhu(civil, { applyChinaDst:false })` 未传 `jieqiBasis: eff.switchCivil`。
- 复现：乌鲁木齐 `2026-01-05 16:30`：`paiBazi` 月柱 `己丑`，`resolvePaipanTime` 得 `戊子`；小寒交节约 16:23。
- 影响：大六壬等使用 `resolvePaipanTime` 的盘在节气交界取旧月柱，与同页八字/六爻不一致。
- 修复：2026-12-19 已传 `jieqiBasis: eff.switchCivil`，并加回归 `test/audit-fix-p1-a.test.ts`。

### A1a-02 · P1 · 定 bug — 八字大运与页面年/月柱不同源
- 文件：`liuyao-core/src/bazi.ts:186-224`。
- 现象：页面年/月柱用由绝对时刻派生的 `lunarJq`，大运却用真太阳时钟面的 `ec.getYun()`；交节且经度偏西时顺逆/起点与四柱矛盾。
- 复现：乌鲁木齐 `2026-02-04 06:00`：四柱 `丙午/庚寅`，`direction='顺行'`，但大运列表曾从 `戊子` 起（逆排）。
- 修复：已改用同源的 `ecJq.getYun(genderCode)`，并加回归（顺行首步应为 `辛卯`）。

### A1a-03 · P1 · 定 bug — 旺衰分漏日支克耗，且 0 分档与 verdicts 冲突
- 文件：`liuyao-core/src/bazi-extra.ts`（`wangShuaiEvidence`）；对照 `app/js/verdicts.js:201-230`。
- 现象：`score = delingScore + (dediHit ? 1 : 0)` 漏日支克耗 -1；结论只有偏旺/偏弱两档，verdicts 是三档。
- 复现：`2000-01-04 12:00 男`（丙子月、辛酉日）：旧 bazi-extra 判偏弱(score=0)，verdicts 判中和(level=0)，漂移探针却报 consistent。
- 修复：已按 verdicts 同口径改为 `score = delingScore + dediScore`、日支同气/生我 +1、克我/我克 -1、0 分中和，并更新 248 盘自证与既有断言。

### A1a-04 · P1 · 设计争议 — `castByTime` 以宿主本地分量解释 Date
- 文件：`liuyao-core/src/timecast.ts:103-129`。
- 现象：城市/经纬度分支用 `Date` 的宿主本地 `getFullYear/getMonth/...` 当目标城市钟面；同一绝对 `Date` 在不同 `TZ` 下卦象不同。
- 复现：`Date.parse('2026-01-05T08:30:00Z')` + `{city:'北京'}` 在 `TZ=UTC`/`Asia/Shanghai`/`America/New_York` 得不同上/下卦与动爻。
- 本轮**未改**：app 的活路径把 `Date` 当“用户输入的墙钟”用（`parseLocalDateTime` → `panTimeArgs`），改成绝对时刻语义会破坏手动起卦时间。属 API 契约待明确，登记到 `AUDIT_REPORT.md` 待主人裁决；不是已修复项。

### A1a-05 · P2 · 定 bug — `listJieqiInRange` 公元 1–99 年被映射到 1900+
- 文件：`liuyao-core/src/calendar.ts:215-224`。
- 现象：`new Date(year, ...)` 的 0–99 年映射；`listJieqiInRange({year:50,month:1,day:1},60)` 返回 `1950-...`。
- 修复：已改用 `utcMsOf` + UTC 毫秒步进，加回归 `test/audit-fix-p1-b.test.ts`。

## 未验证 / 限制

- 浏览器交互、真机、外部星历/古籍底本复核未做（无 Chrome；不在 A1a 范围）。
- 六爻纳甲、神煞、梅花、奇门、紫微的完整审计由 A1b/A2 承担；本会话只覆盖时间层与八字/六爻主路径。
