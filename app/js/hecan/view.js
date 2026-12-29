// hecan/view.js — 多盘和参页面
// 职责：两大模式的录入、亲手起盘、结果展示、AI 解盘包与历史回看。
// 底本：计算全部交给 natal.js / omen.js；本文件只渲染与交互。
// 对外：renderDuoPan / initDuoPan / duoPanSnapshot。
// 副作用：读写本页 DOM 与 hecan 历史键。

import { guard } from '../errors.js?v=137';
import { escapeHtml, toLocalInputValue, parseLocalDateTime, nowDate, copyText, toast } from '../state.js?v=137';
import { NATAL_TOPICS, natalBirthFromState, runNatalHeCan } from './natal.js?v=137';
import { runOmenHeCan } from './omen.js?v=137';
import { LEVEL_ZH } from './consensus.js?v=137';
import { buildHeCanPack, renderPackText, renderPackJson } from './pack.js?v=137';
import { listHistory, getHistory, saveHistory, newHistoryId } from './history.js?v=137';
import { randomInt, trngSource } from './trng.js?v=137';

const S = {
  mode: 'natal',
  topic: 'overall',
  birthMode: 'saved',
  result: null,
  packText: '',
};

function lvTag(level) {
  if (level == null) return '';
  const cls = level >= 1 ? 'good' : level <= -1 ? 'bad' : '';
  return `<span class="dp-lv ${cls}">${LEVEL_ZH[level] || ''}</span>`;
}

function birthFields(b) {
  return `
    <div class="dp-grid2">
      <label class="dp-lab">年<input class="dp-in" id="dp-year" type="number" value="${b.year}" /></label>
      <label class="dp-lab">月<input class="dp-in" id="dp-month" type="number" min="1" max="12" value="${b.month}" /></label>
      <label class="dp-lab">日<input class="dp-in" id="dp-day" type="number" min="1" max="31" value="${b.day}" /></label>
      <label class="dp-lab">时<input class="dp-in" id="dp-hour" type="number" min="0" max="23" value="${b.hour}" /></label>
      <label class="dp-lab">分<input class="dp-in" id="dp-minute" type="number" min="0" max="59" value="${b.minute || 0}" /></label>
      <label class="dp-lab">性别
        <select class="dp-sel" id="dp-gender"><option ${b.gender !== '女' ? 'selected' : ''}>男</option><option ${b.gender === '女' ? 'selected' : ''}>女</option></select>
      </label>
    </div>`;
}

function formHtml() {
  const saved = natalBirthFromState();
  if (S.mode === 'natal') {
    return `<div class="dp-form" data-mode="natal">
      <label class="dp-lab">出生信息</label>
      <select class="dp-sel" id="dp-birth-mode">
        <option value="saved" ${S.birthMode === 'saved' ? 'selected' : ''}>使用已保存的出生配置</option>
        <option value="custom" ${S.birthMode === 'custom' ? 'selected' : ''}>另行录入一次</option>
      </select>
      <div id="dp-birth-custom" ${S.birthMode === 'custom' ? '' : 'hidden'}>${birthFields(saved)}</div>
      <label class="dp-lab" for="dp-topic">关注议题</label>
      <select class="dp-sel" id="dp-topic">
        ${NATAL_TOPICS.map((t) => `<option value="${t.id}" ${S.topic === t.id ? 'selected' : ''}>${t.name}</option>`).join('')}
      </select>
      <div class="dp-row"><button class="btn btn-primary" id="dp-go" type="button">亲手排盘和参</button></div>
      <p class="dp-tip" id="dp-tip">命盘由出生时刻而定。点下去才排盘，不预先出结果。</p>
    </div>`;
  }
  return `<div class="dp-form" data-mode="omen">
    <label class="dp-lab" for="dp-q">所问之事</label>
    <textarea class="dp-ta" id="dp-q" maxlength="80" placeholder="例：这周内这笔款能不能到账"></textarea>
    <label class="dp-lab" for="dp-at">锁定占问时刻</label>
    <input class="dp-in" id="dp-at" type="datetime-local" value="${toLocalInputValue(nowDate())}" />
    <div class="dp-row">
      <button class="btn" id="dp-now" type="button">此刻</button>
      <button class="btn btn-primary" id="dp-go" type="button">锁定时刻 · 亲手起盘</button>
    </div>
    <p class="dp-tip" id="dp-tip">时间盘按锁定时刻起；六爻、塔罗、地占、藏占用真随机，点下去才抽。</p>
  </div>`;
}

function matrixHtml(matrix) {
  if (!matrix || !matrix.rows) return '';
  const heads = (matrix.charts || []).map((c) => `<th>${escapeHtml(c.name)}</th>`).join('');
  const rows = matrix.rows.map((r) => `<tr><th>${escapeHtml(r.name)}</th>${r.cells.map((c) => `<td>${escapeHtml(c.text)}</td>`).join('')}</tr>`).join('');
  return `<table class="dp-table"><thead><tr><th>维度</th>${heads}</tr></thead><tbody>${rows}</tbody></table>`;
}

function resultHtml(r) {
  if (!r) return '';
  const syn = r.synthesis || {};
  const cards = (r.charts || []).map((c) => `<article class="dp-card ${c.ok ? '' : 'off'}" data-pan="${escapeHtml(c.key)}">
    <h3>${escapeHtml(c.name)}${lvTag(c.level)}</h3>
    <div>${escapeHtml(c.headline || '')}</div>
    <ul class="dp-facts">${(c.facts || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
    ${c.source ? `<p class="dp-facts">出处：${escapeHtml(c.source)}</p>` : ''}
  </article>`).join('');
  const pairs = ((syn.disagreements && syn.disagreements.pairs) || []).map((p) => `<li>${escapeHtml(p.text)}</li>`).join('') || '<li>无方向相反的盘对</li>';
  const warns = (r.warnings || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('');
  const timing = (r.timing || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('');
  const advice = (r.advice || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('');
  return `
    <div class="dp-sec"><b>各盘</b><i>${r.mode === 'natal' ? '命盘并行' : '同一时刻并行'}</i></div>
    ${cards}
    <div class="dp-sec"><b>和参</b><i>共识、分歧、矩阵、加权</i></div>
    <section class="dp-merge" id="duopan-merge">
      <div class="dp-k">${r.mode === 'natal' ? '多盘共识' : '吉凶趋势共识'}</div>
      <p>${escapeHtml((syn.consensus && syn.consensus.label) || '—')}</p>
      <div class="dp-k">${r.mode === 'natal' ? '关键分歧' : '共识与冲突预警'}</div>
      <ul>${pairs}</ul>
      ${warns ? `<ul>${warns}</ul>` : ''}
      <div class="dp-k">${r.mode === 'natal' ? '分维度对照矩阵' : '各盘象意 / 主牌 / 断语对照'}</div>
      ${matrixHtml(syn.matrix)}
      <div class="dp-k">加权综合研判</div>
      <p>${syn.weighted && syn.weighted.ok ? `${escapeHtml(syn.weighted.label)}（加权分 ${syn.weighted.score}）` : '未能加权'}</p>
      ${timing ? `<div class="dp-k">应期</div><ul>${timing}</ul>` : ''}
      ${advice ? `<div class="dp-k">行动建议</div><ul>${advice}</ul>` : ''}
      <div class="dp-row" style="margin-top:12px">
        <button class="btn" id="dp-copy" type="button">复制 AI 解盘包</button>
        <button class="btn" id="dp-down" type="button">下载 JSON</button>
      </div>
      <textarea class="dp-pack" id="dp-pack" readonly>${escapeHtml(S.packText)}</textarea>
    </section>`;
}

function historyHtml() {
  const list = listHistory();
  if (!list.length) return '<p class="dp-tip">还没有和参记录。</p>';
  return `<div class="dp-hist">${list.map((h) => {
    const title = h.mode === 'natal'
      ? `命盘 · ${(h.result.input && h.result.input.topicName) || ''}`
      : `问事 · ${(h.result.input && h.result.input.question) || ''}`;
    const t = new Date(h.at);
    return `<div class="dp-hitem"><span>${escapeHtml(title)}<br /><small>${t.toLocaleString()}</small></span>
      <button type="button" data-hid="${escapeHtml(h.id)}">回看</button></div>`;
  }).join('')}</div>`;
}

function pageHtml() {
  const src = trngSource();
  return `<div class="dp-wrap">
    <p class="dp-lede">同一件事，交给多门术数各自出盘，再把<b>共识、分歧、对照与加权</b>摆在一起。
      不把几盘缝成一个故事。随机源：<b>${escapeHtml(src.source)}</b>。</p>
    <div class="dp-tabs">
      <button type="button" class="dp-tab ${S.mode === 'natal' ? 'on' : ''}" data-mode="natal">命盘和参</button>
      <button type="button" class="dp-tab ${S.mode === 'omen' ? 'on' : ''}" data-mode="omen">一事一占</button>
    </div>
    ${formHtml()}
    <div id="dp-result">${resultHtml(S.result)}</div>
    <div class="dp-sec"><b>历史回看</b><i>只存在本机</i></div>
    <div id="dp-hist">${historyHtml()}</div>
  </div>`;
}

function readBirth(host) {
  const mode = (host.querySelector('#dp-birth-mode') || {}).value || 'saved';
  S.birthMode = mode;
  if (mode !== 'custom') return natalBirthFromState();
  const num = (id) => Number((host.querySelector(id) || {}).value);
  return {
    year: num('#dp-year'), month: num('#dp-month'), day: num('#dp-day'),
    hour: num('#dp-hour'), minute: num('#dp-minute'),
    gender: (host.querySelector('#dp-gender') || {}).value === '女' ? '女' : '男',
  };
}

function persist(result) {
  const pack = buildHeCanPack(result);
  S.packText = `${renderPackText(pack)}\n\n${renderPackJson(pack)}`;
  const hex = [0, 1, 2, 3].map(() => randomInt(256).toString(16).padStart(2, '0')).join('');
  saveHistory({
    id: newHistoryId(Date.now(), hex),
    mode: result.mode,
    at: Date.now(),
    result,
  });
}

function run(host) {
  const tip = host.querySelector('#dp-tip');
  try {
    let result;
    if (S.mode === 'natal') {
      S.topic = (host.querySelector('#dp-topic') || {}).value || 'overall';
      result = runNatalHeCan(readBirth(host), S.topic);
    } else {
      const q = ((host.querySelector('#dp-q') || {}).value || '').trim();
      const at = parseLocalDateTime((host.querySelector('#dp-at') || {}).value);
      if (!at) throw new Error('时刻无法识别');
      result = runOmenHeCan({ question: q, at });
    }
    S.result = result;
    persist(result);
    const box = host.querySelector('#dp-result');
    const hist = host.querySelector('#dp-hist');
    if (box) box.innerHTML = resultHtml(result);
    if (hist) hist.innerHTML = historyHtml();
    if (tip) { tip.textContent = '已起盘。结果写入本机历史。'; tip.className = 'dp-tip'; }
  } catch (e) {
    if (tip) { tip.textContent = e.message || String(e); tip.className = 'dp-tip err'; }
  }
}

function downloadJson() {
  if (!S.result) return;
  const pack = buildHeCanPack(S.result);
  const blob = new Blob([renderPackJson(pack)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `qintian-hecan-${S.result.mode}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function initDuoPan(root = document) {
  const host = typeof root === 'string' ? document.querySelector(root) : root;
  if (!host || host.dataset.dpBound) return;
  host.dataset.dpBound = '1';
  host.addEventListener('click', async (e) => {
    const tab = e.target.closest && e.target.closest('.dp-tab');
    if (tab) {
      S.mode = tab.dataset.mode === 'omen' ? 'omen' : 'natal';
      S.result = null;
      S.packText = '';
      host.innerHTML = pageHtml();
      return;
    }
    if (e.target.id === 'dp-now') {
      const at = host.querySelector('#dp-at');
      if (at) at.value = toLocalInputValue(nowDate());
      return;
    }
    if (e.target.id === 'dp-go') { run(host); return; }
    if (e.target.id === 'dp-copy') {
      try { await copyText(S.packText); toast('解盘包已复制'); } catch { toast('复制失败'); }
      return;
    }
    if (e.target.id === 'dp-down') { downloadJson(); return; }
    const hid = e.target.closest && e.target.closest('[data-hid]');
    if (hid) {
      const rec = getHistory(hid.dataset.hid);
      if (!rec) return;
      S.mode = rec.mode;
      S.result = rec.result;
      const pack = buildHeCanPack(rec.result);
      S.packText = `${renderPackText(pack)}\n\n${renderPackJson(pack)}`;
      host.innerHTML = pageHtml();
    }
  });
  host.addEventListener('change', (e) => {
    if (e.target.id === 'dp-birth-mode') {
      S.birthMode = e.target.value;
      const box = host.querySelector('#dp-birth-custom');
      if (box) box.hidden = S.birthMode !== 'custom';
    }
  });
}

function __renderDuoPan() {
  return pageHtml();
}

export function duoPanSnapshot() {
  return { mode: S.mode, result: S.result, history: listHistory() };
}

export const renderDuoPan = guard(__renderDuoPan, '多盘和参失败', '#duopan-body');
