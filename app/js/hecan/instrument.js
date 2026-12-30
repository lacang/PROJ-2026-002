// hecan/instrument.js — 包豪斯几何校准仪（内联 SVG）
// 职责：把 PR #4 和参结果里已经给出的各盘档位画成同心环方位针；不重算、不改票、不加权。
// 底本：本页视觉系统。针长、颜色、中心矢量只读取 result.charts 与 synthesis.weighted。
// 对外：instrumentSvg。
// 副作用：无。未知/无结论盘画灰针，不把缺失档位画成「平」。

import { isVoting } from './consensus.js?v=138';

function polar(cx, cy, r, deg) {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function weightOf(result, key) {
  const used = result && result.synthesis && result.synthesis.weighted && result.synthesis.weighted.used;
  if (!Array.isArray(used)) return 0;
  const hit = used.find((u) => u && u.key === key);
  return hit && Number.isFinite(hit.normalizedWeight) ? hit.normalizedWeight : 0;
}

export function instrumentSvg(result) {
  const charts = (result && result.charts) || [];
  const n = Math.max(charts.length, 1);
  const cx = 160;
  const cy = 160;
  const rings = [46, 78, 110, 138];
  const parts = [];
  parts.push('<svg class="bh-inst" viewBox="0 0 320 320" role="img" aria-label="多盘校准仪">');
  parts.push('<rect x="1" y="1" width="318" height="318" fill="none" stroke="currentColor" stroke-width="1"/>');
  parts.push('<line x1="160" y1="8" x2="160" y2="312" stroke="currentColor" stroke-width="0.6" opacity=".45"/>');
  parts.push('<line x1="8" y1="160" x2="312" y2="160" stroke="currentColor" stroke-width="0.6" opacity=".45"/>');
  rings.forEach((r, i) => {
    parts.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="currentColor" stroke-width="${i === 3 ? 1.4 : 0.7}" opacity="${0.35 + i * 0.12}"/>`);
  });
  parts.push('<rect x="148" y="148" width="24" height="24" fill="none" stroke="#EAB308" stroke-width="1.2"/>');

  charts.forEach((c, i) => {
    const deg = (360 / n) * i;
    const voting = isVoting(c);
    const lv = voting ? c.level : 0;
    const w = voting ? weightOf(result, c.key) : 0;
    const len = voting ? 52 + lv * 14 + Math.round(w * 28) : 36;
    const [x2, y2] = polar(cx, cy, Math.max(28, Math.min(136, len)), deg);
    const [tx, ty] = polar(cx, cy, 148, deg);
    const color = !voting ? '#6b747c' : lv >= 1 ? '#1D4ED8' : lv <= -1 ? '#D9381E' : '#EAB308';
    const stroke = voting && w >= 0.2 ? 2.4 : 1.1;
    const rad = voting && w >= 0.2 ? 4.2 : 2.6;
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${color}" stroke-width="${stroke}"/>`);
    parts.push(`<circle cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="${rad}" fill="${color}"/>`);
    parts.push(`<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" dominant-baseline="middle" font-size="9" fill="currentColor">${esc((c.name || '').slice(0, 2))}</text>`);
  });

  const w = result && result.synthesis && result.synthesis.weighted;
  if (w && w.ok && Number.isFinite(w.score)) {
    const score = Math.max(-2, Math.min(2, w.score));
    const deg = 90 - score * 35;
    const [vx, vy] = polar(cx, cy, 40 + Math.abs(score) * 18, deg);
    parts.push(`<line x1="${cx}" y1="${cy}" x2="${vx.toFixed(1)}" y2="${vy.toFixed(1)}" stroke="#EAB308" stroke-width="3"/>`);
    parts.push(`<polygon points="${vx.toFixed(1)},${(vy - 5).toFixed(1)} ${(vx + 4).toFixed(1)},${(vy + 4).toFixed(1)} ${(vx - 4).toFixed(1)},${(vy + 4).toFixed(1)}" fill="#EAB308"/>`);
  }
  parts.push('</svg>');
  return parts.join('');
}
