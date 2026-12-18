/**
 * 2026-12-19 审计修复回归（A1-P1）
 *
 * 1) resolvePaipanTime 的节气换柱必须与 paiBazi 同源（乌鲁木齐小寒边界）。
 * 2) 八字大运必须与页面年/月柱同源（节气边界 + 经度偏西）。
 * 3) 旺衰三分档与断语卡 baziStrength 同口径（0 分 = 中和）。
 *
 * 修复前这些断言全部失败；改完后它们锁住三条回归。
 */
import { describe, it, expect } from 'vitest';
import { resolvePaipanTime, paiBazi, wangShuaiEvidence } from '../src/index.js';

const URC = { city: '乌鲁木齐' } as const;

describe('审计修复 A1-P1：节气换柱与四柱同源', () => {
  it('乌鲁木齐 2026-01-05 小寒边界：resolvePaipanTime 的月柱与 paiBazi 一致', () => {
    for (const minute of [23, 30]) {
      const input = { year: 2026, month: 1, day: 5, hour: 16, minute, ...URC };
      const r = resolvePaipanTime(input);
      const b = paiBazi({ ...input, gender: '男' });
      expect(r.yearGanZhi).toBe(b.year.ganZhi);
      expect(r.monthGanZhi).toBe(b.month.ganZhi);
    }
    const before = resolvePaipanTime({ year: 2026, month: 1, day: 5, hour: 16, minute: 23, ...URC });
    const after = resolvePaipanTime({ year: 2026, month: 1, day: 5, hour: 16, minute: 30, ...URC });
    expect(before.monthGanZhi).toBe('戊子');
    expect(after.monthGanZhi).toBe('己丑');
  });
});

describe('审计修复 A1-P1：大运与年/月柱同源', () => {
  it('乌鲁木齐 2026-02-04 06:00（立春后）：顺行大运从辛卯起，不再逆排', () => {
    const b = paiBazi({ year: 2026, month: 2, day: 4, hour: 6, minute: 0, gender: '男', ...URC });
    expect(b.year.ganZhi).toBe('丙午');
    expect(b.month.ganZhi).toBe('庚寅');
    expect(b.daYun.direction).toBe('顺行');
    expect(b.daYun.list[0].ganZhi).toBe('辛卯');
  });
});

describe('审计修复 A1-P1：旺衰三分档与 verdicts 同口径', () => {
  it('2000-01-04 12:00 男（丙子月、辛酉日）：得令 -1 + 日支 +1 = 0 → 中和', () => {
    const bz = paiBazi({ year: 2000, month: 1, day: 4, hour: 12, minute: 0, gender: '男' });
    expect(bz.month.ganZhi).toBe('丙子');
    expect(bz.day.ganZhi).toBe('辛酉');
    const ws = wangShuaiEvidence(bz);
    expect(ws.score).toBe(0);
    expect(ws.conclusion).toBe('中和');
    expect(ws.legacyConclusion).toBe('中和');
    expect(ws.consistent).toBe(true);
  });
});
