// hecan/history.js — 多盘和参本地历史
// 职责：把一次和参结果写入 localStorage，供回看；坏数据不进入列表。
// 底本：本机浏览器，无后端。键名独立，不碰案例库 / 出生配置。
// 对外：HISTORY_KEY / listHistory / getHistory / saveHistory / removeHistory / clearHistory。
// 副作用：读写 localStorage。

export const HISTORY_KEY = 'qintian.hecan.v1';
export const HISTORY_MAX = 40;

function storeOf(root) {
  try {
    const ls = (root && root.localStorage) || (typeof localStorage !== 'undefined' ? localStorage : null);
    return ls;
  } catch {
    return null;
  }
}

function isRecord(x) {
  return x && typeof x === 'object' && !Array.isArray(x)
    && typeof x.id === 'string' && x.id
    && (x.mode === 'natal' || x.mode === 'omen')
    && Number.isFinite(x.at)
    && x.result && typeof x.result === 'object' && x.result.mode === x.mode
    && Array.isArray(x.result.charts);
}

function readAll(root) {
  const ls = storeOf(root);
  if (!ls) return [];
  try {
    const raw = JSON.parse(ls.getItem(HISTORY_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter(isRecord);
  } catch {
    return [];
  }
}

function writeAll(list, root) {
  const ls = storeOf(root);
  if (!ls) throw new Error('本地存储不可用');
  ls.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX)));
}

export function listHistory(root = globalThis) {
  return readAll(root).slice().sort((a, b) => b.at - a.at);
}

export function getHistory(id, root = globalThis) {
  if (typeof id !== 'string' || !id) return null;
  return readAll(root).find((x) => x.id === id) || null;
}

export function saveHistory(entry, root = globalThis) {
  if (!isRecord(entry)) throw new Error('历史记录结构不合法，拒绝写入');
  const list = readAll(root).filter((x) => x.id !== entry.id);
  list.unshift(entry);
  writeAll(list, root);
  return entry;
}

export function removeHistory(id, root = globalThis) {
  writeAll(readAll(root).filter((x) => x.id !== id), root);
}

export function clearHistory(root = globalThis) {
  writeAll([], root);
}

/** 用时间戳 + 加密随机后缀生成 id。 */
export function newHistoryId(now = Date.now(), randHex = '') {
  const tail = String(randHex || '').replace(/[^0-9a-f]/gi, '').slice(0, 8) || '00000000';
  return `hc-${now.toString(36)}-${tail}`;
}
