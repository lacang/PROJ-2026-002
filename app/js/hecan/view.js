// hecan/view.js — 多盘和参页面
// 职责：两大模式的录入、亲手起盘、结果展示、AI 解盘包与历史回看。
// 底本：计算全部交给 natal.js / omen.js；本文件只渲染与交互。校准仪只画已有档位，不参与计票。
// 对外：renderDuoPan / initDuoPan / duoPanSnapshot。
// 副作用：读写本页 DOM 与 hecan 历史键。

import { guard } from '../errors.js?v=138';
import { escapeHtml, toLocalInputValue, parseLocalDateTime, nowDate, copyText, toast } from '../state.js?v=138';
import { NATAL_TOPICS, natalBirthFromState, runNatalHeCan } from './natal.js?v=138';
import { DOMAIN_RULES, runOmenHeCan } from './omen.js?v=138';
import { LEVEL_ZH } from './consensus.js?v=138';
import { buildHeCanPack, renderPackText, renderPackJson } from './pack.js?v=138';
import { listHistory, getHistory, saveHistory, newHistoryId } from './history.js?v=138';
import { randomInt, trngSource } from './trng.js?v=138';
import { instrumentSvg } from './instrument.js?v=138';

const S = {
  mode: 'natal',
  topic: 'overall',
  birthMode: 'saved',
  result: null,
  packText: '',
  pending: null,
  historical: false,
  legacy: false,
  saved: false,
};
const RESULT_REVISION = 'hecan-audit-v1';

function lvTag(level) {
  if (level == null) return '';
  const cls = level >= 1 ? 'good' : level <= -1 ? 'bad' : '';
  return `<span class="dp-lv ${cls}">${LEVEL_ZH[level] || ''}</span>`;
}

function dimStrip(matrix) {
  const rows = (matrix && matrix.rows) || [];
  if (!rows.length) return '';
  return `<div class="bh-dims">${rows.map((r) => {
    const cons = r.consensus || {};
    const known = cons.ok && cons.stance && cons.stance !== 'unknown';
    const txt = cons.label || '—';
    const cls = !known ? 'mute' : cons.stance === 'yes' ? 'good' : cons.stance === 'no' ? 'bad' : 'mid';
    return `<div class="bh-dim ${cls}"><i>${escapeHtml(r.name)}</i><b>${escapeHtml(txt)}</b></div>`;
  }).join('')}</div>`;
}

function birthLabel(b) {
  if (!b) return '出生资料缺失';
  const show = (v) => v == null || v === '' ? '—' : v;
  return [b.person || '未命名人物', b.place || b.city || '地点缺失',
    `${show(b.year)}-${show(b.month)}-${show(b.day)} ${show(b.hour)}:${show(b.minute)}`,
    `经度 ${show(b.longitude ?? b.lonEast)} / 纬度 ${show(b.latitude ?? b.lat)}`,
    b.gender || '性别未记', b.trueSolarTime === false ? '民用时' : '真太阳时', '换日 ' + show(b.lateZiMode)].join(' · ');
}

function resultLabel(r) {
  const i = r.input || {};
  return r.mode === 'natal' ? birthLabel(i.birth) + ' · ' + (i.topicName || i.topic || '议题未记')
    : [i.question || '问题缺失', i.local || i.at || '时刻缺失', i.place || '地点缺失',
      i.domain || '领域未记', i.gender || '性别未记'].join(' · ');
}

function birthFields(b) {
  const field = (title, id, type = 'text', attrs = '') =>
    `<label class="dp-lab">${title}<input class="dp-in" id="dp-${id}" type="${type}" value="" ${attrs} required /></label>`;
  return `<div class="dp-grid2">
    ${field('人物称呼','person')}
    ${field('出生地（城市）','place')}
    ${field('出生年','year','number','min="1" max="9999"')}
    ${field('月','month','number','min="1" max="12"')}
    ${field('日','day','number','min="1" max="31"')}
    ${field('时（未知不能填 0）','hour','number','min="0" max="23"')}
    ${field('分','minute','number','min="0" max="59"')}
    ${field('东经（西经为负）','longitude','number','min="-180" max="180" step="any"')}
    ${field('北纬（南纬为负）','latitude','number','min="-90" max="90" step="any"')}
    <label class="dp-lab">性别<select class="dp-sel" id="dp-gender" required><option value="">请选择</option><option>男</option><option>女</option></select></label>
    <label class="dp-lab">时间口径<select class="dp-sel" id="dp-solar"><option value="true" ${b.trueSolarTime !== false ? 'selected':''}>真太阳时</option><option value="false" ${b.trueSolarTime === false ? 'selected':''}>民用时</option></select></label>
    <label class="dp-lab">换日口径<select class="dp-sel" id="dp-zi"><option value="23" ${b.lateZiMode !== '00' ? 'selected':''}>23 点</option><option value="00" ${b.lateZiMode === '00' ? 'selected':''}>0 点</option></select></label>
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
      <p id="dp-saved-info" class="dp-tip" ${S.birthMode === 'custom' ? 'hidden' : ''}>${escapeHtml(birthLabel(saved))}</p>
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
    <label class="dp-lab" for="dp-domain">本次所问领域（复合问题请拆分或选择主问）</label>
    <select class="dp-sel" id="dp-domain"><option value="">自动识别</option>${DOMAIN_RULES.map((r) => `<option value="${r.domain}">${r.domain}</option>`).join('')}</select>
    <p class="dp-tip">本规则不区分接受、拒绝等互斥选择；仅提供所问事项的传统倾向。</p>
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
  return `<div class="dp-scroll"><table class="dp-table"><thead><tr><th>维度</th>${heads}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

function resultHtml(r) {
  if (!r) return '';
  const title = escapeHtml(resultLabel(r));
  if (S.legacy) return `<section class="dp-merge" data-snapshot="legacy"><h3>旧版历史快照（未按本次审计修正）</h3><p>${title}</p><p>历史记录保留，但旧版档位可能含缺失盘、重复和旧用神字段等问题；不作为当前判断，不提供新版解盘包导出。</p><details><summary>查看原始记录</summary><pre class="dp-raw">${escapeHtml(JSON.stringify(r,null,2))}</pre></details></section>`;
  const syn = r.synthesis || {};
  const co = syn.consensus || {};
  const cov = syn.coverage || {};
  const w = syn.weighted || {};
  const used = w.used || [];
  const total = cov.total ?? (r.charts || []).length;
  const valid = cov.valid ?? co.n ?? 0;
  const counts = co.counts || {};
  const pairs = syn.disagreements?.pairs || [];
  const charts = r.charts || [];
  const groups = [ ['顺', charts.filter(c=>c.ok && c.level>0)], ['阻', charts.filter(c=>c.ok && c.level<0)] ];
  const conflict = groups.every((g)=>g[1].length) ? groups.map(g=>g[0]+'：'+g[1].map(c=>c.name).join('、')).join('；') : '没有方向相反的有效盘';
  const opposite = (co.stance === 'yes' && w.stance === 'no') || (co.stance === 'no' && w.stance === 'yes');
  const cards = charts.map((c) => `<article class="dp-card ${c.ok ? '' : 'off'}" data-pan="${escapeHtml(c.key)}">
    <h3>${escapeHtml(c.name)}${c.ok ? lvTag(c.level) : ' · 无结论'}</h3>
    <div>${escapeHtml(c.headline || '')}</div>
    <ul class="dp-facts">${(c.facts || []).map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>
    ${c.source ? `<p class="dp-facts">出处：${escapeHtml(c.source)}</p>` : ''}
  </article>`).join('');
  const warns = (r.warnings || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('');
  const timing = (r.timing || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('');
  const advice = (r.advice || []).map((x) => `<li>${escapeHtml(x)}</li>`).join('');
  return `<section class="dp-merge" id="duopan-merge" data-snapshot="${S.historical?'history':'current'}">
    <div class="bh-hero">
      <div class="bh-hero-inst">${instrumentSvg(r)}</div>
      <div class="bh-hero-read">
        <h3>${S.historical ? '历史快照（原记录，未重新抽盘）' : '本次结果'}</h3>
        <p>${title}</p>
        <p role="status" id="dp-save-state">${S.saved ? '已保存本次结果' : S.historical ? '已保存历史' : '本次结果尚未保存'}</p>
        ${S.pending ? '<button class="btn" id="dp-save" type="button">重试保存本次结果（不重抽）</button>' : ''}
        <div class="dp-k">有效覆盖与方向</div>
        <p class="bh-verdict" data-coverage="${valid}/${total}">有效 ${valid}/${total} 盘；顺 ${counts.yes || 0}，阻 ${counts.no || 0}，平 ${counts.flat || 0}。</p>
        <p>${escapeHtml(co.label || '无有效盘')}。这是有效盘规则的票数，不是现实成功率。</p>
        ${cov.excluded?.length ? `<p>未计入：${escapeHtml(cov.excluded.map(c=>c.name+'（'+c.reason+'）').join('、'))}</p>` : ''}
        ${dimStrip(syn.matrix)}
        <div class="dp-k">加权研判（自建惯例，不是概率或古籍原文）</div>
        <p>${w.ok ? (used.length === 1 ? '仅单盘计分，不作多盘综合：' : '') + escapeHtml(w.label) + '（加权分 '+ w.score +'）' : '未能加权'}</p>
        ${opposite ? '<p class="dp-tip err">多数票和加权方向相反，因为不同盘权重和档位不同；不得合成唯一结论。</p>' : ''}
      </div>
    </div>
    <div class="dp-merge-body">
    <details open><summary>权重与每盘贡献（缺项重新归一）</summary>
    <ul>${used.map(u=>`<li>${escapeHtml(u.name || u.key)}：档位 ${u.level}；原权重 ${u.weight}；有效权重 ${(u.normalizedWeight*100).toFixed(1)}%；贡献 ${u.contribution.toFixed(3)}</li>`).join('')}</ul></details>
    <div class="dp-k">冲突按方向分组（${pairs.length} 对）</div><p>${escapeHtml(conflict)}</p>
    ${pairs.length ? `<details><summary>展开全部 ${pairs.length} 对原盘分歧</summary><ul>${pairs.map(p=>`<li>${escapeHtml(p.text)}</li>`).join('')}</ul></details>` : ''}
    ${warns ? '<ul>'+warns+'</ul>' : ''}
    <div class="dp-k">现实核实与能力边界</div><p>这些传统规则只描述盘面倾向，不证明现实事件会发生。请核对实际条件、证据、可选方案及后果；就医疗、法律、财务等事项向相应专业人士核实。不同选择不可仅依据盘面裁决。</p>
    <div class="dp-k">分维度对照矩阵</div>${matrixHtml(syn.matrix)}
    ${timing ? '<div class="dp-k">应期</div><ul>'+timing+'</ul>' : ''}
    ${advice ? '<div class="dp-k">提示（非独立行动档位）</div><ul>'+advice+'</ul>' : ''}
    <p class="dp-tip">解盘包含本次人物、出生资料或所问问题与锁定时刻。仅主动复制或下载，不自动发送给外部服务。</p>
    <div class="dp-row" style="margin-top:12px"><button class="btn" id="dp-copy" type="button">复制 AI 解盘包</button><button class="btn" id="dp-down" type="button">下载 JSON</button></div>
    <textarea class="dp-pack" id="dp-pack" readonly>${escapeHtml(S.packText)}</textarea>
    </div>
  </section>
  <div class="dp-sec"><b>各盘细目</b><i>${r.mode === 'natal' ? '命盘并行' : '同一时刻并行'}</i></div>${cards}`;
}

function historyHtml() {
  const list = listHistory();
  if (!list.length) return '<p class="dp-tip">还没有和参记录。</p>';
  return `<div class="dp-hist">${list.map((h) => {
    const title = resultLabel(h.result) + (h.result.revision === RESULT_REVISION ? '' : ' · 旧版快照');
    const t = new Date(h.at);
    return `<div class="dp-hitem"><span>${escapeHtml(title)}<br /><small>保存时间（本机时区）：${t.toLocaleString()}</small></span>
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
  const val = (id) => (host.querySelector('#dp-' + id) || {}).value;
  const person = String(val('person') || '').trim();
  if (!person) { const e = new Error('请填写人物称呼以区分历史记录'); e.field = 'person'; throw e; }
  return { year: val('year'), month: val('month'), day: val('day'), hour: val('hour'), minute: val('minute'),
    gender: val('gender'), person, city: val('place'), place: val('place'),
    longitude: val('longitude'), latitude: val('latitude'),
    trueSolarTime: val('solar') === 'true', lateZiMode: val('zi') };
}

function clearResult(host) {
  S.result = null; S.packText = ''; S.pending = null; S.historical = false; S.legacy = false; S.saved = false;
  const box = host.querySelector('#dp-result');
  if (box) box.innerHTML = '';
}
function renderResult(host) {
  const box = host.querySelector('#dp-result');
  if (box) box.innerHTML = resultHtml(S.result);
}
function setTip(host, text, error = false) {
  const tip = host.querySelector('#dp-tip');
  if (tip) { tip.textContent = text; tip.className = error ? 'dp-tip err' : 'dp-tip'; }
}
function savePending(host) {
  if (!S.pending || !S.result) return;
  try {
    saveHistory(S.pending);
    S.pending = null;
    S.saved = true;
    renderResult(host);
    const hist = host.querySelector('#dp-hist');
    if (hist) hist.innerHTML = historyHtml();
    setTip(host, '已起盘。结果写入本机历史。');
    const status = host.querySelector('#dp-save-state');
    if (status) status.textContent = '已保存本次结果';
  } catch (e) {
    setTip(host, '已起盘，但本机保存失败。可重试或导出本次结果，不重抽。', true);
  }
}

function run(host) {
  clearResult(host);
  host.querySelectorAll('[aria-invalid=true]').forEach((el)=>el.removeAttribute('aria-invalid'));
  try {
    let result;
    if (S.mode === 'natal') {
      S.topic = (host.querySelector('#dp-topic') || {}).value || 'overall';
      result = runNatalHeCan(readBirth(host), S.topic);
    } else {
      const q = ((host.querySelector('#dp-q') || {}).value || '').trim();
      const rawAt = (host.querySelector('#dp-at') || {}).value || '';
      const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(rawAt) && parseLocalDateTime(rawAt);
      if (!at || toLocalInputValue(at, rawAt.length === 19) !== rawAt) {
        const e = new Error('占问时刻非法，请检查日期、小时和分钟'); e.field = 'at'; throw e;
      }
      if (q.length < 2) { const e = new Error('请先写下所问之事'); e.field = 'q'; throw e; }
      const domain = (host.querySelector('#dp-domain') || {}).value || undefined;
      result = runOmenHeCan({ question: q, at, domain });
    }
    S.result = { ...result, revision: RESULT_REVISION };
    const pack = buildHeCanPack(S.result);
    S.packText = renderPackText(pack) + '\n\n' + renderPackJson(pack);
    const hex = [0,1,2,3].map(()=>randomInt(256).toString(16).padStart(2,'0')).join('');
    S.pending = { id: newHistoryId(Date.now(), hex), mode: result.mode, at: Date.now(), result: S.result };
    renderResult(host); // Never couple displaying a valid result to storage availability.
    savePending(host);
  } catch (e) {
    // ID preparation (crypto) may fail after a valid result; keep it visible and marked unsaved.
    if (S.result && S.packText) {
      renderResult(host);
      setTip(host, '已起盘，但本次未保存；可导出结果。', true);
      return;
    }
    clearResult(host);
    const field = e.field || (String(e.message).includes('多个目标') ? 'domain' : '');
    if (field) {
      const el = host.querySelector('#dp-' + field);
      if (el) { el.setAttribute('aria-invalid','true'); el.focus(); }
    }
    setTip(host, '本次未起盘：' + (e.message || String(e)), true);
  }
}

function downloadJson() {
  if (!S.result || S.legacy) return;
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
      clearResult(host);
      host.innerHTML = pageHtml();
      return;
    }
    if (e.target.id === 'dp-now') {
      const at = host.querySelector('#dp-at');
      if (at) at.value = toLocalInputValue(nowDate());
      clearResult(host);
      return;
    }
    if (e.target.id === 'dp-go') { run(host); return; }
    if (e.target.id === 'dp-save') { savePending(host); return; }
    if (e.target.id === 'dp-copy') {
      if (!S.result || S.legacy || !S.packText) return;
      try { await copyText(S.packText, e.target); } catch { toast('复制失败'); }
      return;
    }
    if (e.target.id === 'dp-down') { downloadJson(); return; }
    const hid = e.target.closest && e.target.closest('[data-hid]');
    if (hid) {
      const rec = getHistory(hid.dataset.hid);
      if (!rec) return;
      clearResult(host);
      S.mode = rec.mode;
      S.historical = true;
      S.legacy = rec.result.revision !== RESULT_REVISION;
      S.result = rec.result;
      if (S.legacy) { host.innerHTML = pageHtml(); return; }
      const pack = buildHeCanPack(rec.result);
      S.packText = `${renderPackText(pack)}\n\n${renderPackJson(pack)}`;
      host.innerHTML = pageHtml();
    }
  });
  const onEdit = (e) => {
    if (!e.target.closest?.('.dp-form')) return;
    const wasResult = !!S.result;
    clearResult(host);
    if (wasResult) setTip(host, '输入已变更，请重新起盘。已保存的历史可回看。');
    e.target.removeAttribute('aria-invalid');
    if (e.target.id === 'dp-birth-mode') {
      S.birthMode = e.target.value;
      const box = host.querySelector('#dp-birth-custom');
      const saved = host.querySelector('#dp-saved-info');
      if (box) box.hidden = S.birthMode !== 'custom';
      if (saved) saved.hidden = S.birthMode === 'custom';
    }
  };
  host.addEventListener('input', onEdit);
  host.addEventListener('change', onEdit);
}

function __renderDuoPan() {
  return pageHtml();
}

export function duoPanSnapshot() {
  return { mode: S.mode, result: S.result, history: listHistory() };
}

export const renderDuoPan = guard(__renderDuoPan, '多盘和参失败', '#duopan-body');
