// hecan/view.js — 多盘和参页面
// 职责：两大模式的录入、亲手起盘、结果展示、AI 解盘包与历史回看。
// 底本：计算全部交给 natal.js / omen.js；本文件只渲染与交互。
// 对外：renderDuoPan / initDuoPan / duoPanSnapshot。
// 副作用：读写本页 DOM 与 hecan 历史键。

import { guard } from '../errors.js?v=139';
import { escapeHtml, toLocalInputValue, parseLocalDateTime, nowDate, copyText, toast } from '../state.js?v=139';
import { searchCity } from '../geo.js?v=139';
import { NATAL_TOPICS, natalBirthFromState, runNatalHeCan } from './natal.js?v=139';
import { runOmenHeCan } from './omen.js?v=139';
import { domainOf, OMEN_DOMAINS } from './intent.js?v=139';
import { LEVEL_ZH, RULE_VERSION, coverageOf, isVoting, uniqueSignals } from './consensus.js?v=139';
import { buildHeCanPack, renderPackText, renderPackJson, snapshotReading } from './pack.js?v=139';
import { listHistory, getHistory, saveHistory, newHistoryId } from './history.js?v=139';
import { trngSource } from './trng.js?v=139';
import { instrumentSvg } from './instrument.js?v=139';

const S = {
  mode: 'natal',
  topic: 'overall',
  birthMode: 'saved',
  result: null,
  packText: '',
  question: '',
  domainOverride: '',
  customBirth: null,
  cityHits: [],
  pendingSave: null,
  saveSeq: 0,
  historyRecord: null,
};

function lvTag(level, inconclusive) {
  if (inconclusive || !Object.hasOwn(LEVEL_ZH, level)) return '<span class="dp-lv mute">无结论</span>';
  const cls = level >= 1 ? 'good' : level <= -1 ? 'bad' : 'mid';
  return `<span class="dp-lv ${cls}">${LEVEL_ZH[level] || ''}</span>`;
}

function dimStrip(result) {
  const dims = (result.synthesis && result.synthesis.matrix && result.synthesis.matrix.rows) || [];
  const pack = (result.synthesis && result.synthesis.dimensions) || {};
  return `<div class="bh-dims">${dims.map((r) => {
    const w = pack[r.id];
    const txt = w && w.ok ? w.label : '—';
    const cls = w && w.ok ? (w.level >= 1 ? 'good' : w.level <= -1 ? 'bad' : 'mid') : 'mute';
    return `<div class="bh-dim ${cls}"><i>${escapeHtml(r.name)}</i><b>${escapeHtml(txt)}</b></div>`;
  }).join('')}</div>`;
}

function birthFields(b) {
  const city = b.city || '';
  return `
    <label class="dp-lab">人物称呼<input class="dp-in" id="dp-name" maxlength="40" value="${escapeHtml(b.name || '另录人物')}" /></label>
    <div class="dp-grid2">
      <label class="dp-lab">年<input class="dp-in" id="dp-year" type="number" value="${escapeHtml(b.year ?? '')}" /></label>
      <label class="dp-lab">月<input class="dp-in" id="dp-month" type="number" min="1" max="12" value="${escapeHtml(b.month ?? '')}" /></label>
      <label class="dp-lab">日<input class="dp-in" id="dp-day" type="number" min="1" max="31" value="${escapeHtml(b.day ?? '')}" /></label>
      <label class="dp-lab">时<input class="dp-in" id="dp-hour" type="number" min="0" max="23" value="${escapeHtml(b.hour ?? '')}" /></label>
      <label class="dp-lab">分<input class="dp-in" id="dp-minute" type="number" min="0" max="59" value="${escapeHtml(b.minute ?? '')}" /></label>
      <label class="dp-lab">性别
        <select class="dp-sel" id="dp-gender"><option ${b.gender !== '女' ? 'selected' : ''}>男</option><option ${b.gender === '女' ? 'selected' : ''}>女</option></select>
      </label>
    </div>
    <label class="dp-lab" for="dp-city">出生地（城市拼音或中文）</label>
    <input class="dp-in" id="dp-city" type="text" value="${escapeHtml(city)}" placeholder="例：北京 / shanghai" autocomplete="off" />
    <div class="dp-cityhits" id="dp-cityhits">${cityHitHtml(S.cityHits)}</div>
    <div class="dp-grid2">
      <label class="dp-lab">东经<input class="dp-in" id="dp-lon" type="number" step="0.0001" value="${escapeHtml(b.longitude ?? '')}" /></label>
      <label class="dp-lab">北纬<input class="dp-in" id="dp-lat" type="number" step="0.0001" value="${escapeHtml(b.latitude ?? '')}" /></label>
    </div>
    <label class="dp-lab"><input id="dp-solar" type="checkbox" ${b.trueSolarTime !== false ? 'checked' : ''}/> 真太阳时</label>
    <label class="dp-lab">晚子时换日<select class="dp-sel" id="dp-zimode"><option value="23" ${b.lateZiMode !== '00' ? 'selected' : ''}>23 点</option><option value="00" ${b.lateZiMode === '00' ? 'selected' : ''}>0 点</option></select></label>
    <p class="dp-tip">另行录入必须给出出生地，城市和经纬度须一致；不会暗用沈阳。</p>`;
}

function cityHitHtml(hits) {
  if (!hits || !hits.length) return '';
  return hits.slice(0, 8).map((c) => `<button type="button" class="dp-city" data-city="${escapeHtml(c.n)}" data-lat="${c.lat}" data-lon="${c.lon}" data-prov="${escapeHtml(c.prov || '')}">${escapeHtml((c.prov || '') + c.n)}</button>`).join('');
}

function intentChip(q, override) {
  const d = domainOf(q, override || undefined);
  return `<div class="dp-intent" id="dp-intent">
    <span>判定领域</span>
    <b>${escapeHtml(d.domain)}</b>
    <select class="dp-sel dp-intent-sel" id="dp-domain">
      <option value="">自动判定</option>
      ${OMEN_DOMAINS.map((x) => `<option value="${x.id}" ${override === x.id ? 'selected' : ''}>${x.domain}</option>`).join('')}
    </select>
    ${d.note ? `<span role="status">${escapeHtml(d.note)}</span>` : ''}
  </div>`;
}

function formHtml() {
  if (S.historyRecord) return '<p class="dp-tip">正在只读回看历史记录，不会重算或重抽。</p><button class="btn" id="dp-new" type="button">开始新起盘</button>';
  const saved = natalBirthFromState();
  const custom = S.customBirth || saved;
  if (S.mode === 'natal') {
    return `<div class="dp-form" data-mode="natal">
      <label class="dp-lab">出生信息</label>
      <select class="dp-sel" id="dp-birth-mode">
        <option value="saved" ${S.birthMode === 'saved' ? 'selected' : ''}>使用已保存的出生配置（${escapeHtml(saved.place || saved.city || '')}）</option>
        <option value="custom" ${S.birthMode === 'custom' ? 'selected' : ''}>另行录入一次</option>
      </select>
      <div id="dp-birth-custom" ${S.birthMode === 'custom' ? '' : 'hidden'}>${birthFields(custom)}</div>
      <label class="dp-lab" for="dp-topic">关注议题</label>
      <select class="dp-sel" id="dp-topic">
        ${NATAL_TOPICS.map((t) => `<option value="${t.id}" ${S.topic === t.id ? 'selected' : ''}>${t.name}</option>`).join('')}
      </select>
      <div class="dp-row"><button class="btn btn-primary" id="dp-go" type="button">亲手排盘和参</button></div>
      <p class="dp-tip" id="dp-tip">命盘由出生时刻与出生地而定。点下去才排盘，不预先出结果。</p>
    </div>`;
  }
  const moment=toLocalInputValue(nowDate());
  return `<div class="dp-form" data-mode="omen">
    <label class="dp-lab" for="dp-q">所问之事</label>
    <textarea class="dp-ta" id="dp-q" maxlength="80" placeholder="例：这周内这笔款能不能到账">${escapeHtml(S.question)}</textarea>
    ${intentChip(S.question, S.domainOverride)}
    <label class="dp-lab" for="dp-at">锁定占问时刻</label>
    <input class="dp-in" id="dp-at" type="datetime-local" value="${escapeHtml(moment)}" />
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
  return `<div class="dp-tablewrap"><table class="dp-table"><thead><tr><th>维度</th>${heads}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function inputLabel(r) {
  const i = r.input || {};
  if (r.mode === 'natal') {
    const b = i.birth || {};
    return `命盘 · ${b.name || '历史未记录人物'} · ${b.place || b.city || '地点未记录'} · ${b.year ?? '—'}-${b.month ?? '—'}-${b.day ?? '—'} ${b.hour ?? '—'}:${String(b.minute ?? '—').padStart(2,'0')} · ${i.topicName || ''}`;
  }
  return `问事 · ${i.question || '旧记录未载问题'} · ${i.domain || '领域未记录'} · ${i.local || i.at || '占时未记录'} · ${i.place || '地点未记录'}`;
}
function weightHtml(r) {
  const cov = r.synthesis?.coverage || coverageOf(r.charts, r.mode === 'omen' ? 8 : 4);
  const syn = r.synthesis || {}, c = syn.consensus || {}, w = syn.weighted || {};
  if (r.ruleVersion !== RULE_VERSION) return '';
  const counts = c.counts || {};
  return `<section class="bh-fold" id="dp-weight-detail"><b>有效覆盖 ${cov.valid}/${cov.total}</b>
    <p>${escapeHtml(c.label || '无结论')}；顺 ${counts.yes ?? 0} / 阻 ${counts.no ?? 0} / 平 ${counts.flat ?? 0}。</p>
    <p>缺项：${escapeHtml(cov.missing.map(m=>m.name + '：' + m.reason).join('；') || '无')}</p>
    <p>加权：${w.ok ? escapeHtml(w.label + '（' + w.score + '）') : '有效加权盘不足'}。票数仅按有效盘计；加权依归一权重，方向可不同。权重为自建惯例，不是现实成功率。</p>
    ${w.ok ? `<ul>${w.used.map(u=>`<li>${escapeHtml(u.name || u.key)}：档位 ${u.level} · 有效权重 ${(u.normalizedWeight*100).toFixed(1)}% · 贡献 ${u.contribution.toFixed(3)}</li>`).join('')}</ul>` : ''}
    <p>规则版本：${escapeHtml(r.ruleVersion)}。该候选权重与网页基线不同，准确性尚无独立验证。</p></section>`;
}
function resultHtml(r) {
  if (!r) return '';
  const syn = r.synthesis || {};
  const legacy = r.ruleVersion !== RULE_VERSION;
  const reading = snapshotReading(r);
  const diagnosis = (reading.diagnosis || []).map((d) => `<article class="bh-diag" data-kind="${escapeHtml(d.kind)}"><h3>${escapeHtml(d.title)}</h3><p>${escapeHtml(d.text)}</p></article>`).join('');
  const cards = uniqueSignals(r.charts).map((c) => `<article class="dp-card ${c.ok ? '' : 'off'}" data-pan="${escapeHtml(c.key)}" data-role="${escapeHtml(c.role || '')}">
    <h3>${escapeHtml(c.name)}${lvTag(c.level, !isVoting(c) || legacy)}<em>${c.role === 'primary' ? '主盘' : '辅盘'}</em></h3>
    <div>${escapeHtml(c.headline || '')}</div>
    <ul class="dp-facts">${(c.facts || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
    ${c.source ? `<p class="dp-src">出处：${escapeHtml(c.source)}</p>` : ''}
  </article>`).join('');
  const warns = (r.warnings || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('');
  return `
    <header class="dp-sec" id="dp-result-owner"><b>${escapeHtml(inputLabel(r))}</b></header>
    ${S.historyRecord ? `<p class="dp-tip">历史回看 · 保存于 ${escapeHtml(new Date(S.historyRecord.at).toISOString())}（UTC）</p>` : ''}
    ${S.pendingSave ? '<p class="dp-tip err" role="status">未保存：本机历史写入失败；结果可复制或下载。</p><button class="btn" id="dp-retry-save" type="button">重试保存（不重抽）</button>' : ''}
    <section class="bh-hero" id="duopan-merge">
      <div class="bh-hero-inst">${legacy ? '' : instrumentSvg(r)}</div>
      <div class="bh-hero-read">
        <div class="dp-k">综合断语</div>
        <p class="bh-verdict">${escapeHtml(reading.headline || '—')}</p>
        <p class="bh-basis">${escapeHtml(reading.basis || '')}</p>
        <p class="bh-action">${escapeHtml(reading.action || '')}</p>
        ${legacy ? '' : dimStrip(r)}
      </div>
    </section>
    ${weightHtml(r)}
    ${legacy ? '' : `<section class="dp-tip" id="dp-limits">不能由盘面确定现实结果。医疗、投资或其他重大决策不能以占断替代现实证据和专业判断；请核实事实、风险和可逆选项。</section>`}
    <div class="dp-sec"><b>分歧与共识</b><i>按根因归类，不铺盘对表</i></div>
    <div class="bh-diags">${diagnosis}</div>
    ${warns ? `<ul class="dp-warns">${warns}</ul>` : ''}
    <details class="bh-fold">
      <summary>各盘明细与对照矩阵</summary>
      ${legacy ? '<p>旧版快照的综合矩阵不按当前规则展示；原始记录可下载。</p>' : matrixHtml(syn.matrix)}
      <div class="dp-cards">${cards}</div>
      ${!legacy && syn.disagreements?.pairs?.length ? `<details><summary>原盘分歧明细（${syn.disagreements.pairs.length} 对）</summary><ul>${syn.disagreements.pairs.map(p=>`<li>${escapeHtml(p.text)}</li>`).join('')}</ul></details>` : ''}
    </details>
    <div class="dp-row bh-packrow">
      <p class="dp-tip">解盘包含所问之事、占时及出生资料（如适用），请确认后再分享。</p>
      <button class="btn" id="dp-copy" type="button">复制 AI 解盘包</button>
      <button class="btn" id="dp-down" type="button">下载 JSON</button>
    </div>
    <textarea class="dp-pack" id="dp-pack" readonly>${escapeHtml(S.packText)}</textarea>`;
}

function historyHtml() {
  const list = listHistory();
  if (!list.length) return '<p class="dp-tip">还没有和参记录。</p>';
  return `<div class="dp-hist">${list.map((h) => {
    const title = inputLabel(h.result) + (h.result.ruleVersion !== RULE_VERSION ? ' · 旧版快照' : '');
    const t = new Date(h.at);
    return `<div class="dp-hitem"><span>${escapeHtml(title)}<br /><small>${escapeHtml(Number.isFinite(t.getTime()) ? t.toISOString() + '（UTC 保存时间）' : '保存时间未记录')}</small></span>
      <button type="button" data-hid="${escapeHtml(h.id)}">回看</button></div>`;
  }).join('')}</div>`;
}

function pageHtml() {
  const src = trngSource();
  return `<div class="dp-wrap">
    <p class="dp-lede">同一件事，多门术数各自出盘，再校准<b>共识、分歧与分维断语</b>。随机源：<b>${escapeHtml(src.source)}</b>。</p>
    <div class="dp-tabs">
      <button type="button" class="dp-tab ${S.mode === 'natal' ? 'on' : ''}" data-mode="natal">命盘和参</button>
      <button type="button" class="dp-tab ${S.mode === 'omen' ? 'on' : ''}" data-mode="omen">一事一占</button>
    </div>
    ${formHtml()}
    <div id="dp-result">${resultHtml(S.result)}</div>
    <details class="bh-fold">
      <summary>历史回看 · 只存在本机</summary>
      <div id="dp-hist">${historyHtml()}</div>
    </details>
  </div>`;
}

function readBirth(host) {
  const mode = (host.querySelector('#dp-birth-mode') || {}).value || 'saved';
  S.birthMode = mode;
  if (mode !== 'custom') return { ...natalBirthFromState(), name: '已保存出生配置' };
  const num = (id) => (host.querySelector(id) || {}).value ?? '';
  const city = ((host.querySelector('#dp-city') || {}).value || '').trim();
  const birth = {
    year: num('#dp-year'), month: num('#dp-month'), day: num('#dp-day'),
    hour: num('#dp-hour'), minute: num('#dp-minute'),
    gender: (host.querySelector('#dp-gender') || {}).value === '女' ? '女' : '男',
    city,
    place: city,
    name: ((host.querySelector('#dp-name') || {}).value || '').trim(),
    trueSolarTime: !!host.querySelector('#dp-solar')?.checked,
    lateZiMode: host.querySelector('#dp-zimode')?.value || '23',
    longitude: num('#dp-lon'),
    latitude: num('#dp-lat'),
  };
  S.customBirth = birth;
  return birth;
}

function updatePack(result) {
  const pack = buildHeCanPack(result);
  S.packText = `${renderPackText(pack)}\n\n${renderPackJson(pack)}`;
}
function renderResults(host) {
  const box = host.querySelector('#dp-result');
  const hist = host.querySelector('#dp-hist');
  if (box) box.innerHTML = resultHtml(S.result);
  if (hist) hist.innerHTML = historyHtml();
}
function invalidate(host) {
  S.result = null;
  S.packText = '';
  S.historyRecord = null;
  S.pendingSave = null;
  const box = host.querySelector('#dp-result');
  if (box) box.innerHTML = '';
  const tip=host.querySelector('#dp-tip'); if(tip){tip.textContent='本次输入已修改，请重新起盘。';tip.className='dp-tip';}
}
function persist(host) {
  try {
    saveHistory(S.pendingSave);
    S.pendingSave = null;
    const tip = host.querySelector('#dp-tip');
    if (tip) { tip.textContent = '已起盘。结果写入本机历史。'; tip.className = 'dp-tip'; }
  } catch {
    const tip = host.querySelector('#dp-tip');
    if (tip) { tip.textContent = '已起盘，但未保存。可重试保存，不会重抽。'; tip.className = 'dp-tip err'; }
  }
  renderResults(host);
}

function run(host) {
  const tip = host.querySelector('#dp-tip');
  invalidate(host);
  host.querySelectorAll('[aria-invalid=true]').forEach(el=>el.removeAttribute('aria-invalid'));
  try {
    let result;
    if (S.mode === 'natal') {
      S.topic = (host.querySelector('#dp-topic') || {}).value || 'overall';
      result = runNatalHeCan(readBirth(host), S.topic);
    } else {
      const q = ((host.querySelector('#dp-q') || {}).value || '').trim();
      S.question = q;
      S.domainOverride = (host.querySelector('#dp-domain') || {}).value || '';
      const at = parseLocalDateTime((host.querySelector('#dp-at') || {}).value);
      if (!at) { const err = new Error('占问时刻无法识别'); err.field = 'at'; throw err; }
      result = runOmenHeCan({ question: q, at, domainOverride: S.domainOverride || undefined });
    }
    updatePack(result);
    S.result = result;
    const now = Date.now();
    // 保存标识与业务起盘随机源解耦，重试始终复用同一快照与标识。
    let id;
    do { id = newHistoryId(now,(++S.saveSeq).toString(16).padStart(8,'0')); } while (getHistory(id));
    S.pendingSave = {id, mode: result.mode, at: now, result};
    renderResults(host);
    persist(host);
  } catch (e) {
    if (S.result) renderResults(host);
    else invalidate(host);
    if (e.field) { const input = host.querySelector('#dp-' + e.field); if (input) { input.setAttribute('aria-invalid','true'); input.focus(); } }
    if (tip) { tip.textContent = (S.result ? '结果已起但未保存：' : '本次未起盘：') + (e.message || String(e)); tip.className = 'dp-tip err'; }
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

function refreshIntent(host) {
  const q = ((host.querySelector('#dp-q') || {}).value || '').trim();
  S.question = q;
  const box = host.querySelector('#dp-intent');
  if (!box) return;
  const wrap = document.createElement('div');
  wrap.innerHTML = intentChip(q, S.domainOverride);
  box.replaceWith(wrap.firstElementChild);
}

export function initDuoPan(root = document) {
  const host = typeof root === 'string' ? document.querySelector(root) : root;
  if (!host || host.dataset.dpBound) return;
  host.dataset.dpBound = '1';
  host.addEventListener('click', async (e) => {
    const tab = e.target.closest && e.target.closest('.dp-tab');
    if (tab) {
      S.mode = tab.dataset.mode === 'omen' ? 'omen' : 'natal';
      invalidate(host);
      host.innerHTML = pageHtml();
      return;
    }
    if (e.target.id === 'dp-new') { invalidate(host); host.innerHTML = pageHtml(); return; }
    if (e.target.id === 'dp-now') {
      invalidate(host);
      const at = host.querySelector('#dp-at');
      if (at) at.value = toLocalInputValue(nowDate());
      return;
    }
    if (e.target.id === 'dp-go') { run(host); return; }
    if (e.target.id === 'dp-retry-save' && S.pendingSave) { persist(host); return; }
    if (e.target.id === 'dp-copy') {
      if (!S.result || !S.packText) return;
      try { await copyText(S.packText); toast('解盘包已复制'); } catch { toast('复制失败'); }
      return;
    }
    if (e.target.id === 'dp-down') { downloadJson(); return; }
    const cityBtn = e.target.closest && e.target.closest('[data-city]');
    if (cityBtn) {
      invalidate(host);
      const city = host.querySelector('#dp-city');
      const lon = host.querySelector('#dp-lon');
      const lat = host.querySelector('#dp-lat');
      if (city) city.value = cityBtn.dataset.city;
      if (lon) lon.value = cityBtn.dataset.lon;
      if (lat) lat.value = cityBtn.dataset.lat;
      S.cityHits = [];
      const hits = host.querySelector('#dp-cityhits');
      if (hits) hits.innerHTML = '';
      return;
    }
    const hid = e.target.closest && e.target.closest('[data-hid]');
    if (hid) {
      const rec = getHistory(hid.dataset.hid);
      if (!rec) return;
      invalidate(host);
      S.mode = rec.mode;
      S.result = rec.result;
      S.historyRecord = rec;
      if (rec.mode === 'natal') { S.birthMode='custom'; S.customBirth=rec.result.input?.birth || null; S.topic=rec.result.input?.topic || 'overall'; }
      else { S.question=rec.result.input?.question || ''; S.domainOverride=rec.result.input?.domainId || ''; }
      updatePack(rec.result);
      host.innerHTML = pageHtml();
    }
  });
  host.addEventListener('change', (e) => {
    if (e.target.closest('.dp-form')) invalidate(host);
    if (e.target.id === 'dp-birth-mode') {
      S.birthMode = e.target.value;
      const box = host.querySelector('#dp-birth-custom');
      if (box) box.hidden = S.birthMode !== 'custom';
    }
    if (e.target.id === 'dp-domain') {
      S.domainOverride = e.target.value || '';
      refreshIntent(host);
    }
  });
  host.addEventListener('input', (e) => {
    if (e.target.closest('.dp-form')) invalidate(host);
    if (e.target.id === 'dp-q') refreshIntent(host);
    if (e.target.id === 'dp-city') {
      // 城市文字变化，旧坐标不再属于该城市；显式重新选择或输入。
      for (const id of ['#dp-lon', '#dp-lat']) { const el=host.querySelector(id); if (el) el.value=''; }
      S.cityHits = searchCity(e.target.value, 8);
      const hits = host.querySelector('#dp-cityhits');
      if (hits) hits.innerHTML = cityHitHtml(S.cityHits);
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
