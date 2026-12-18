# 钦天监核心中式模块审计 · A1b（梅花 / 奇门 / 紫微）

- 审计员：A1b（只读审计，不修改项目代码）
- 审计日期：2026-12-19
- 范围：`liuyao-core/src/{meihua,qimen,ziwei,index,types}.ts`、`vendor/bigfish-qimen/**`、对应测试、`app/js/{meihua,qimen,ziwei}view.js` 等调用层
- 说明：本轮按要求中途停止，仅写入已核实发现；覆盖不完整的部分列在「未验证项」。

---

## 一、覆盖清单

| 项 | 状态 |
|---|---|
| `AGENTS.md` / `README.md` / `CHANGELOG.md` 最近数版 / `技术债.md` | 已读 |
| `liuyao-core/src/meihua.ts` | 已读全文 |
| `liuyao-core/src/qimen.ts` | 已读全文 |
| `liuyao-core/src/ziwei.ts` | 已读全文 |
| `liuyao-core/src/index.ts` | 已读全文 |
| `liuyao-core/src/types.ts` | **未细读**（中途停止） |
| `vendor/bigfish-qimen/engines/{chaibuquju,shijia,maoshan}.ts` | 已读；`shared.ts`/`types.ts`/`constants.ts` 未读 |
| 测试：`meihua.test.ts`、`qimen.test.ts`、`ziwei.test.ts`、`ziwei-fix.test.ts` | 已读/已跑；`ziwei-fix` 只读头部与 describe 列表 |
| 调用层：`app/js/{meihua,qimen,ziwei}view.js`、`state.js` 的 `birthArgs/panTimeArgs` | 已读相关段；未做全量调用链检查 |
| 历史 `audit2` / `audit3` | 仅检索紫微/奇门/梅花相关线索作参考，未逐篇复核 |
| 复现脚本 | `/tmp/a1b/probe.ts`、`/tmp/a1b/probe2.ts`（esbuild 打包后 node 执行） |

---

## 二、测试基线

```text
cd liuyao-core && npm run typecheck
→ 通过（无 tsc 报错，exit 0）

cd liuyao-core && npm test
→ 32 test files passed / 619 tests passed
（其中 meihua 5、qimen 7、ziwei 12、ziwei-fix 36；全量约 35s）
```

备注：测试运行时出现 vite 告警 `app/vendor/index.js.map` 不存在（source map 缺失），不影响测试通过，不属于本次结论。

---

## 三、发现列表

### A1b-01 · P2 · 紫微公开入参类型未声明时间层字段，TS 调用方必须用 `as any` 才能传城市/经纬度

- 位置：`liuyao-core/src/ziwei.ts:38-49`、`:429-447`；对照 `liuyao-core/src/bazi.ts:27-29`、`liuyao-core/test/paipan-tz-wiring.test.ts:37-38`
- 证据：
  - `ZiweiInput` 只有 `year/month/day/hour/minute/gender/fixLeap/lateZiMode`，不含 `city/place/lat/lon/lonEast/utcOffsetHours/trueSolarTime/tzPolicy`。
  - `buildZiwei()` 却把 `rawInput as unknown as TimeResolveInput` 交给 `civilForPaipan`（`ziwei.ts:435`），运行时确实支持这些字段。
  - app 侧 `birthArgs()`（`app/js/state.js:49-68`）实际会把 `city/place/lat/lon/...` 一起传给 `paiZiwei`。
  - 现有测试 `paipan-tz-wiring.test.ts:37-38` 只能写 `paiZiwei({ ...SHENYANG } as any)` 才能编译通过。
- 影响：TypeScript 消费方传入时间层参数会报多余属性错误；为通过编译只能强转或去掉字段，容易静默漏传时区/经纬度，导致紫微与八字/奇门口径不一致。导出面也不如 `BaziInput` 统一。
- 修复建议：把 `ZiweiInput` 改为 `SolarDateInput & { gender: ZiweiGender; fixLeap?: boolean; lateZiMode?: LateZiMode } & Partial<Omit<TimeResolveInput, 'year'|'month'|'day'|'hour'|'minute'>>`（或等价交叉类型），使类型与运行时一致；测试去掉 `as any`。
- 建议归属：**core**
- 验证方法：`npm run typecheck`；新增一条类型层/编译期测试，直接传 `{ city: '沈阳', lat: 41.8, lonEast: 123.43 }` 不报错，并断言时间被真太阳时折算。

### A1b-02 · P2 · `ziweiYunXian` 的查询目标日期未校验，非法日期原样抛英文库异常

- 位置：`liuyao-core/src/ziwei.ts:558-565`
- 证据（`/tmp/a1b/probe2.ts`，目标盘固定 1990-05-20 10 时男）：
  - `{year:2026,month:13,day:1}` / `{year:2026,month:0,day:1}` → `THROW Error: invalid date.`
  - `{year:2026,month:2,day:31}` → `THROW Error: invalid solar date.`
  - `{year:2026,month:1,day:0}` → `THROW Error: invalid date.`
  - 年份仅做字符串拼接，没有任何本地校验；对比 `paiZiwei` 入口会经 `civilForPaipan` 校验，`ziweiYunXian` 却绕过了统一校验层。
- 影响：调用方传入 13 月、0 月、2 月 31 日等输入时，异常文案是 iztro 英文原文，界面若透传会显示「invalid solar date」；错误类型也不是项目统一的 `InvalidDateError`，调用方无法按 `code` 分型。
- 修复建议：进入 `horoscope()` 前调用 `validateDate(target.year, target.month, target.day, { yearRange: 'ziwei', label: '运限查询日期' })`（或确定允许的年份区间），时间用 `hourToTimeIndex` 校验并包装为中文错误。
- 建议归属：**core**
- 验证方法：补充参数化测试覆盖 0/13 月、0/32 日、非整数小时、越界年份，断言抛出项目校验错误且含中文 label。

### A1b-03 · P2 · `ziweiYunXian` 童限时返回的未来大限区间与 `isChildhood` 语义冲突

- 位置：`liuyao-core/src/ziwei.ts:567-572`
- 证据（同一查询脚本）：
  - 命例 1990-05-20 10 时男，目标 1990-06-15 15 时：`nominalAge=1`，但 `decadal.range=[6,15]`、`isChildhood=true`。
  - 目标 1991-06-15：`nominalAge=2`，`decadal.index=6`（财帛），`range=[86,95]`、`isChildhood=true`。
  - `range` 取自 `decadalPalace.decadalRange`，即「该宫对应的大限虚岁区间」，不是当前童限的实际区间。
- 影响：上层若按 `range` 显示「当前大限」，会在 1 岁时显示「虚岁 6–15」；童限的命宫、大限四化也按未来大限宫给出，合同字段容易被误用。当前 app 的 `yunXianCard` 未直接使用该 `range`（它自己按虚岁查 `decadalRange`），但不代表导出的公开 API 安全。
- 修复建议：童限时明确处理：要么 `range` 返回童限区间（如 `[1, 第一限起-1]`），要么令 `range` 为 `null` 并新增 `childhoodRange`；在 `ZwYunScope`/`ZiweiYunXian` 注释中写死语义，并补测试。
- 建议归属：**core**
- 验证方法：新增童限测试断言 `nominalAge=1/2` 时 `range` 不再等于未来大限区间，且 `isChildhood` 行为与文档一致。

### A1b-04 · P2 · `ziweiYunXian` 不校验年份范围，1800/2101 仍出盘且 `nominalAge` 为负

- 位置：`liuyao-core/src/ziwei.ts:558-565`
- 证据（同一查询脚本）：
  - 命例 1990-05-20 男，目标 `{year:1800,month:1,day:1}` → 正常返回，`nominalAge=-190`，`decadal.index=-1`、`decadal.palaceName=""`、`range=[0,0]`。
  - 目标 `{year:2101,month:1,day:1}` → 正常返回，`nominalAge=111`，`decadal.index=8`。
  - `paiZiwei` 通过 `civilForPaipan(..., {yearRange:'ziwei'})` 限定 1900–2100；`ziweiYunXian` 的目标日期没有同一约束。
- 影响：超出 iztro 星表覆盖范围的运限查询被静默接受，童限/大限/流年索引可能无意义；与大限、流年合同不一致。
- 修复建议：与 A1b-02 一并校验 target 年份，显式采用 `YEAR_RANGES.ziwei`（或明确支持区间），越界抛 `OutOfRangeError`。
- 建议归属：**core**
- 验证方法：目标年 1899/1900/2100/2101 边界测试，断言 1900–2100 正常、越界抛错。

### A1b-05 · P3 · 紫微视图重复内置十干四化与流年逻辑，与 core 形成两份数据源

- 位置：`app/js/ziweiview.js:466-497`（`SI_HUA_NIAN`）与 `app/js/ziweiview.js:505-590`；core 对应 `liuyao-core/src/ziwei.ts:270-282`（`stemMutagenStars` / `ZW_MUTAGEN_SEQ`）
- 证据：
  - 视图内 `SI_HUA_NIAN` 手写甲至癸十干禄权科忌表，`yunXianCard()` 用它与 `curGanZhi` 自算流年命宫、流年四化、虚岁；core 已有 `stemMutagenStars` 与 `ziweiYunXian().yearly`。
  - 当前两表 10 干取值一致（逐项核对：甲廉破武阳、乙机梁紫阴、丙同机昌廉、丁阴同机巨、戊贪月弼机、己武贪梁曲、庚阳武阴同、辛巨日曲昌、壬梁紫左武、癸破巨阴贪）。
  - 流年换年/虚岁还依赖 `lunarYearInfo()` 另排一张 `paiZiwei({...gender:'男'})`（`ziweiview.js:526-535`），与 `ziweiYunXian` 的 `yearly`/`nominalAge` 重复计算。
- 影响：两份四化表与两套流年算法未来任一处改动都会导致界面与核心不一致；改动流年口径时需同时改两处，违背单一事实源。
- 修复建议：在 core 导出十干四化表/查询函数，视图直接使用；流年命宫/虚岁/四化改吃 `ziweiYunXian().yearly`（或 core 暴露路径），删除视图内 `SI_HUA_NIAN` 与重复流年逻辑。
- 建议归属：**app**（需 core 配合导出稳定接口）
- 验证方法：对 10 个年干逐一对比视图渲染的流年四化与 core `stemMutagenStars`/`ziweiYunXian.yearly.hua`，断言零差异。

---

## 四、未验证项

1. `liuyao-core/src/types.ts` 未细读，未核对 `ZiweiChart`/`MeiHuaResult` 等公共类型与实现字段的逐项一致性。
2. 奇门未做独立金标准重算：仅读了 `qimen.ts`、vendor `chaibuquju/shijia/maoshan` 逻辑并依赖现有 7 个用例和 619 项测试通过；未用外部金标准逐宫复核值符/值使/八神/九星/空亡/驿马。
3. 梅花互卦/变卦/体用仅按源码规则与现有 5 个用例核对；未穷举边界日期、晚子时、闰月与真太阳时组合。
4. 紫微闰月、晚子时、大限流年主要依赖 `ziwei-fix.test.ts` 现有回归（736 盘对拍）通过；未对所有边界组合重新独立构造预言机复核。
5. `app/js/meihuaview.js`、`app/js/qimenview.js` 的参数透传与错误处理只读了头部/片段，未完成全量调用链审计；`app/js/hecanview.js` 中也存在 `paiZiwei` 调用，未检查。
6. 奇门 `lateZiMode='00'` 下 23:xx 的定局与四柱一致性做了单点探测，但未与外部口径/更多日期交叉验证。

---

## 五、结论摘要（≤3 条）

1. 本轮已核实的 5 条发现全部集中在紫微 API/调用层：公开入参类型缺失、运限查询未复用统一校验、童限语义不清、年份越界静默接受，以及视图侧重复四化/流年逻辑；未在梅花/奇门已读源码中发现可复现的 P0/P1。
2. 基线健康：`typecheck` 通过、全量 619 项测试通过；现有测试不覆盖 `ziweiYunXian` 的非法目标日期/童限/年份边界，因此这些缺口仍可在全绿状态下存在。
3. 修复优先级建议：先做 A1b-02/A1b-04（统一校验）与 A1b-01（类型对齐），再处理 A1b-03 的合同语义，最后将 A1b-05 的视图重复逻辑收敛回 core。
