/**
 * 西方古典占星 —— 古典推运：Profections（小限/年限）+ Firdaria（主限/次限）
 *
 * 底座 caelus@0.25.0（MIT）。只排时间线事实，不做吉凶推断。
 * - Profections：每年顺推一宫（整宫），年主星=所落星座守护星；另给当前月小限。
 * - Firdaria：昼盘日→金→水→月→土→木→火→北交→南交；夜盘月亮起。Chaldean 次限。
 */
import { Engine } from 'caelus';
import { embeddedData } from 'caelus/data-embedded';
import { profection, firdariaAt, firdariaSequence, julianDay } from 'caelus';
import { PLANET_ZH, SIGN_ZH } from './astro-constants.js';
import { resolveTime, type TimeResolution } from './timeContext.js';
import {
  validateDateTime, validateGeo, InvalidDateError, OutOfRangeError, showValue, mergeWarnings,
} from './validate.js';

let _engine: Engine | null = null;
function engine(): Engine {
  if (!_engine) _engine = new Engine(embeddedData as never);
  return _engine;
}

export interface TimingInput {
  /** 本命本地墙钟（同 AstroInput） */
  birth: {
    year: number; month: number; day: number;
    hour: number; minute?: number; second?: number;
    lat: number; lonEast: number; utcOffsetHours: number;
  };
  /** 目标时刻（任意绝对时刻；不传默认当前设备时间） */
  at?: Date;
}

/** 扁平出生入参（与 app BIRTH 配置一致） */
export interface FlatBirth {
  year: number; month: number; day: number;
  hour: number; minute?: number; second?: number;
  lat?: number; latitude?: number; lonEast?: number; longitude?: number;
  utcOffsetHours?: number;
  /** 出生地城市/地点：与 AstroInput 同源，交给 timeContext 查表（含中国 1986–1991 DST） */
  city?: string;
  place?: string;
  /** 真太阳时开关；推运只用 UT，不影响本命盘，沿用 AstroInput 语义 */
  trueSolarTime?: boolean;
  /** 时区推断策略（无城市/显式偏移时） */
  tzPolicy?: 'estimate' | 'strict';
  /** 城市与经纬度冲突时是否以经纬度为准（时区仍由城市决定） */
  preferCoordinates?: boolean;
  /** 目标时刻（可选，扁平入参也能显式指定；不传仍默认当前设备时间） */
  at?: Date;
}

export interface ProfectionInfo {
  ageYears: number;
  month: number;
  annual: { signName: string; house: number; lord: string; lordName: string };
  monthly: { signName: string; house: number; lord: string; lordName: string };
}

export interface FirdariaInfo {
  day: boolean;
  major: string;
  majorName: string;
  sub: string;
  subName: string;
}

const ZH = (id: string): string =>
  (Object.prototype.hasOwnProperty.call(PLANET_ZH, id) ? PLANET_ZH[id as keyof typeof PLANET_ZH] : id);

/**
 * 兼容两种入参：
 * - 扁平出生入参（app birthArgs 的活路径）：必须走统一时间层 resolveTime，按 city/place
 *   查历史时区与 DST；旧实现 `utcOffsetHours ?? 8` 会把纽约/1988 沈阳 DST 静默算成 +8。
 * - {birth, at} 嵌套入参：保留原有严格字段校验（坐标、偏移必填且 ±14 内），
 *   换算同样交给统一层，保证与 paipanXingpan 的 UT 同源。
 */
function normalizeTiming(input: TimingInput | FlatBirth): {
  birth: TimingInput['birth']; at?: Date; time: TimeResolution; warnings: string[];
} {
  const vInput = input as unknown as Record<string, unknown>;
  const checkOffset = (off: unknown) => {
    if (typeof off !== 'number' || !Number.isFinite(off) || Math.abs(off) > 14) {
      throw new OutOfRangeError(`时区偏移 utcOffsetHours 必须是 -14 至 +14 的数值，收到 ${showValue(off)}`);
    }
  };

  if ('birth' in input && input.birth) {
    const birth = input.birth;
    const at = input.at;
    // 统一校验：推运要吃星历，年份限 1600–2200；坐标必须成对给出（旧实现把缺省 lat 当 0，
    // 等于把盘算在赤道上）；偏移必须在 ±14 小时内。
    const v = validateDateTime(birth as unknown as Record<string, unknown>, {
      yearRange: 'ephemeris',
      label: '出生时间',
    });
    const geo = validateGeo(birth.lat, birth.lonEast, { required: true, label: '出生地' })!;
    checkOffset(birth.utcOffsetHours);
    if (at !== undefined && (!(at instanceof Date) || !Number.isFinite(at.getTime()))) {
      throw new InvalidDateError('目标时刻 at 不是有效 Date');
    }
    const time = resolveTime({
      year: v.year, month: v.month, day: v.day,
      hour: v.hour, minute: v.minute, second: v.second,
      lat: geo.lat, lonEast: geo.lon, utcOffsetHours: birth.utcOffsetHours,
    });
    return {
      birth: {
        ...birth,
        year: v.year, month: v.month, day: v.day,
        hour: v.hour, minute: v.minute, second: v.second,
        lat: geo.lat, lonEast: geo.lon,
        utcOffsetHours: time.utcOffsetHours,
      },
      at,
      time,
      warnings: mergeWarnings(v.warnings, time.warnings),
    };
  }

  // —— 扁平入参：与 paipanXingpan 共用统一时间层 ——
  const f = input as FlatBirth;
  const v = validateDateTime(vInput, { yearRange: 'ephemeris', label: '出生时间' });
  const hasCity = !!(f.city ?? f.place);
  const geo = validateGeo(f.lat ?? f.latitude, f.lonEast ?? f.longitude, {
    required: !hasCity, label: '出生地',
  });
  if (f.utcOffsetHours !== undefined) checkOffset(f.utcOffsetHours);
  if (f.at !== undefined && (!(f.at instanceof Date) || !Number.isFinite(f.at.getTime()))) {
    throw new InvalidDateError('目标时刻 at 不是有效 Date');
  }
  const time = resolveTime({
    year: v.year, month: v.month, day: v.day,
    hour: v.hour, minute: v.minute, second: v.second,
    city: f.city, place: f.place,
    lat: f.lat ?? f.latitude, lonEast: f.lonEast ?? f.longitude,
    utcOffsetHours: f.utcOffsetHours, trueSolarTime: f.trueSolarTime,
    tzPolicy: f.tzPolicy, preferCoordinates: f.preferCoordinates,
  });
  // 与 normalizeAstroInput 同口径：显式坐标若给了就用它，否则用城市/统一层补出的坐标。
  const lat = geo ? geo.lat : time.latitude;
  const lon = geo ? geo.lon : time.longitude;
  if (lat == null || lon == null || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    throw new Error('古典推运缺少有效的出生地纬度/经度（lat/latitude、lonEast/longitude）');
  }
  return {
    birth: {
      year: v.year, month: v.month, day: v.day,
      hour: v.hour, minute: v.minute, second: v.second,
      lat, lonEast: lon,
      utcOffsetHours: time.utcOffsetHours,
    },
    at: f.at,
    time,
    warnings: mergeWarnings(v.warnings, time.warnings),
  };
}

export function guDianTuiYun(rawInput: TimingInput | FlatBirth): {
  profection: ProfectionInfo; firdaria: FirdariaInfo;
  /** 生效的统一时间解析（含 city/历史 DST 的 utcOffsetHours、UT、warnings） */
  time: TimeResolution;
  utcOffsetHours: number;
  warnings: string[];
} {
  const input = normalizeTiming(rawInput);
  const eng = engine();
  const ut = input.time.utc;
  const natal = julianDay(ut.year, ut.month, ut.day, ut.hour, ut.minute, ut.second);

  const at = input.at ?? new Date();
  const atJd = julianDay(
    at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate(),
    at.getUTCHours(), at.getUTCMinutes(), at.getUTCSeconds(),
  );

  // 上升星座序号：独立重算一次本命盘（轻量），ascSign 也可由调用方从 NatalChart 传入。
  // 直接用统一层给的 UT（与 paipanXingpan 的 julianDay/eng.chart 输入逐字段同源），
  // 不再用 Date.UTC 自行按偏移回算（0–99 年还会被 Date.UTC 映射成 1900+）。
  const bd = input.birth;
  const natalChart = eng.chart(
    ut.year, ut.month, ut.day, ut.hour, ut.minute, ut.second,
    bd.lat, bd.lonEast, 'whole_sign',
  );
  const ascSign = Math.floor((((natalChart.angles.asc % 360) + 360) % 360) / 30);

  const p = profection(ascSign, natal, atJd);
  const f = firdariaAt(eng, natal, atJd, bd.lat, bd.lonEast);

  return {
    profection: {
      ageYears: p.age_years,
      month: p.month,
      annual: {
        signName: SIGN_ZH[p.annual.sign_index] ?? p.annual.sign,
        house: p.annual.house,
        lord: p.annual.lord ?? '',
        lordName: ZH(p.annual.lord ?? ''),
      },
      monthly: {
        signName: SIGN_ZH[p.monthly.sign_index] ?? p.monthly.sign,
        house: p.monthly.house,
        lord: p.monthly.lord ?? '',
        lordName: ZH(p.monthly.lord ?? ''),
      },
    },
    firdaria: {
      day: !!f.day,
      major: f.major ?? '',
      majorName: ZH(f.major ?? ''),
      sub: f.sub ?? '',
      subName: ZH(f.sub ?? ''),
    },
    time: input.time,
    utcOffsetHours: input.time.utcOffsetHours,
    warnings: input.warnings,
  };
}

// Firdaria 9 主限完整时间轴（从出生年开始）。
export interface FirdariaPeriod {
  lord: string;        // 英文 id (sun/moon/...)
  lordName: string;    // 中文名 (太阳/月亮/...)
  startYear: number;   // 起始年（出生起算）
  endYear: number;     // 终止年
  age: number;         // 起始年龄
  years: number;       // 持续年数
}
export function listFirdariaPeriods(day: boolean, birthYear: number): FirdariaPeriod[] {
  const seq = firdariaSequence(day); // Array<[string, number]>
  const out: FirdariaPeriod[] = [];
  let acc = 0;
  for (const [lord, years] of seq) {
    out.push({
      lord,
      lordName: ZH(lord),
      startYear: birthYear + acc,
      endYear: birthYear + acc + years,
      age: acc,
      years,
    });
    acc += years;
  }
  return out;
}

// Profection 年度宫位轮转（整宫法，从 ASC 宫位出发）。
// 返回每年对应的小限宫位（0=Aries 白羊）和宫主。
export function listProfectionYears(ascSignIndex: number, birthYear: number, fromAge = 0, toAge = 80): Array<{
  age: number;
  year: number;
  signName: string;
  signIndex: number;
}> {
  const out: Array<{ age: number; year: number; signName: string; signIndex: number }> = [];
  for (let age = fromAge; age <= toAge; age++) {
    const idx = (ascSignIndex + age) % 12;
    out.push({
      age,
      year: birthYear + age,
      signName: SIGN_ZH[idx] ?? String(idx),
      signIndex: idx,
    });
  }
  return out;
}
