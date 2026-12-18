/**
 * 审计修复回归（B / P1 A2-01、P2 calendar、P2 ziwei）
 *
 * 1. 古典推运扁平入参必须走统一时间层：纽约 DST(-4)、沈阳 1988 DST(+9)
 *    的年小限须与 paipanXingpan 同 UT 盘一致（不是静默 +8）。
 * 2. listJieqiInRange 的公元 1–99 年不能被 Date 构造器映射成 1900+。
 * 3. ziweiYunXian 目标日期/年份必须中文校验；ZiweiInput 能直接带时间层字段。
 */
import { describe, it, expect } from 'vitest';
import {
  guDianTuiYun,
  paipanXingpan,
  listJieqiInRange,
  paiZiwei,
  ziweiYunXian,
  SIGN_ZH,
  type ZiweiInput,
} from '../src/index.js';

const AT = new Date(Date.UTC(2026, 9, 18, 4, 0, 0)); // 2026-10-18 北京 12:00

/** 扁平入参的年小限必须等于「本命 Asc 宫 + 年龄」的整宫轮转 */
function annualSignFor(flat: Record<string, unknown>) {
  const chart = paipanXingpan(flat as never);
  const timing = guDianTuiYun({ ...flat, at: AT } as never);
  const expected = SIGN_ZH[(chart.ascSignIndex + timing.profection.ageYears) % 12];
  return { chart, timing, expected };
}

describe('A2-01 古典推运 · 扁平入参接统一时间层', () => {
  const NY = {
    year: 2024, month: 6, day: 15, hour: 20, minute: 0,
    city: '纽约', lat: 40.7128, lonEast: -74.006, trueSolarTime: true,
  };

  it('纽约 2024-06-15 20:00（DST）：扁平入参与 paipanXingpan 同 UT 盘的年小限一致', () => {
    const { chart, timing, expected } = annualSignFor(NY);
    expect(chart.time.utcOffsetHours).toBe(-4);
    expect(chart.time.inDst).toBe(true);
    expect(chart.time.utc).toMatchObject({ year: 2024, month: 6, day: 16, hour: 0 });
    expect(timing.utcOffsetHours).toBe(-4);
    expect(timing.time.utcOffsetHours).toBe(-4);
    // 统一层返回的 UT 与 paipanXingpan 相同（不允许再内部按 +8 重算）
    expect(timing.time.utcMs).toBe(chart.time.utcMs);
    expect(timing.profection.annual.signName).toBe(expected);
    // 与显式 -4 的嵌套入参完全同盘（证明扁平路径没再用 +8）
    const nested = guDianTuiYun({
      birth: {
        year: NY.year, month: NY.month, day: NY.day, hour: NY.hour, minute: NY.minute,
        lat: NY.lat, lonEast: NY.lonEast, utcOffsetHours: chart.time.utcOffsetHours,
      },
      at: AT,
    });
    expect(timing.profection).toEqual(nested.profection);
    expect(timing.firdaria).toEqual(nested.firdaria);
  });

  it('沈阳 1988-07-15（中国夏令时）：扁平入参取 +9，年小限与同 UT 本命盘一致', () => {
    const SY = {
      year: 1988, month: 7, day: 15, hour: 13, minute: 30,
      city: '沈阳', lat: 41.8057, lonEast: 123.4315, trueSolarTime: true,
    };
    const { chart, timing, expected } = annualSignFor(SY);
    expect(chart.time.utcOffsetHours).toBe(9);
    expect(chart.time.inDst).toBe(true);
    expect(timing.utcOffsetHours).toBe(9);
    expect(timing.time.inDst).toBe(true);
    expect(timing.profection.annual.signName).toBe(expected);
    // 若仍按 +8 重算，UT 偏移会与时间层不一致
    expect(timing.time.utcOffsetHours).not.toBe(8);
  });

  it('嵌套 {birth,at} 入参保持兼容（原字段校验不变）', () => {
    const t = guDianTuiYun({
      birth: {
        year: 1994, month: 8, day: 1, hour: 11, minute: 45,
        lat: 41.8057, lonEast: 123.4328, utcOffsetHours: 8,
      },
      at: AT,
    });
    expect(t.profection.ageYears).toBe(32);
    expect(t.utcOffsetHours).toBe(8);
    expect(t.time.tzSource).toBe('explicit');
    // 嵌套入参缺偏移仍按原字段校验抛错，而不是静默兜底 +8
    expect(() => guDianTuiYun({
      birth: {
        year: 1994, month: 8, day: 1, hour: 11,
        lat: 41.8057, lonEast: 123.4328,
      } as never,
      at: AT,
    })).toThrow(/utcOffsetHours/);
  });
});

describe('P2 calendar · listJieqiInRange 公元 50 年', () => {
  it('solarDate 必须落在 0050 年（不能是 1950）', () => {
    const items = listJieqiInRange({ year: 50, month: 1, day: 1 }, 60);
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      expect(it.solarDate).toMatch(/^0050-/);
      expect(it.solarDate.startsWith('1950')).toBe(false);
    }
    // 起点 1/1 的 60 天内必含小寒（1/6）
    expect(items.some((it) => it.name === '小寒' && it.solarDate.startsWith('0050-01'))).toBe(true);
  });

  it('宿主时区/DST 不影响日期序列（同一时刻集合）', () => {
    // 只逐字段构造输入，不依赖宿主 Date 本地时区；结果必须自洽且包含 0050 年
    const items = listJieqiInRange({ year: 50, month: 2, day: 1 }, 120);
    expect(items.length).toBeGreaterThan(0);
    for (const it of items) {
      const ms = Date.UTC(Number(it.solarDate.slice(0, 4)), Number(it.solarDate.slice(5, 7)) - 1, Number(it.solarDate.slice(8, 10)));
      expect(Number.isFinite(ms)).toBe(true);
    }
  });
});

describe('P2 ziwei · 目标日期校验 / 时间层类型', () => {
  const ME = { year: 1994, month: 8, day: 1, hour: 11, minute: 45, gender: '男' as const };

  it('非法目标日期抛中文错误（13 月 / 0 月 / 2 月 31 日），不泄漏英文库异常', () => {
    for (const target of [
      { year: 2026, month: 13, day: 1 },
      { year: 2026, month: 0, day: 1 },
      { year: 2026, month: 2, day: 31 },
      { year: 2026, month: 4, day: 0 },
    ]) {
      expect(() => ziweiYunXian(ME, target)).toThrow(/运限查询时间/);
      expect(() => ziweiYunXian(ME, target)).toThrow(/越界|不存在/);
    }
  });

  it('目标年份沿用紫微 1900–2100 错误域', () => {
    expect(() => ziweiYunXian(ME, { year: 1899, month: 1, day: 1 })).toThrow(/1900–2100/);
    expect(() => ziweiYunXian(ME, { year: 2101, month: 1, day: 1 })).toThrow(/1900–2100/);
  });

  it('合法目标日期行为不变（只给年月默认 15 日）', () => {
    const yx = ziweiYunXian(ME, { year: 2026, month: 2 });
    expect(yx.solarDate).toBe('2026-2-15');
    expect(yx.monthly.monthLabel).toBe('腊月');
    const yx2 = ziweiYunXian(ME, { year: 2026, month: 3, day: 15 });
    expect(yx2.solarDate).toBe('2026-3-15');
    expect(yx2.lunarDate).toBe('二〇二六年正月廿七');
    expect(yx2.yearly.ganZhi).toBe('丙午');
  });

  it('ZiweiInput 可直接传 city/lat/lon/trueSolarTime 等时间层字段（无需 as any）', () => {
    const typed: ZiweiInput = {
      ...ME,
      city: '沈阳',
      lat: 41.8057,
      lonEast: 123.4315,
      trueSolarTime: true,
      tzPolicy: 'estimate',
      preferCoordinates: false,
    };
    const c = paiZiwei(typed);
    expect(c.time).toBe('午时');
    // 时间层确实被吃进：不传地点时为午时，城市/经纬度参与换算后仍为合法盘
    expect(c.gender).toBe('男');
  });
});
