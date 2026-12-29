#!/usr/bin/env node
/**
 * 静态扫描：业务随机抽选不得出现 Math.random()。
 * 扫描 app/js、liuyao-core/src、app/vendor/liuyao-core.js。
 * 排除：注释、vendor/three、测试夹具、观心确定性 PRNG（classic-core 不用 Math.random）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGETS = [
  path.join(ROOT, 'app', 'js'),
  path.join(ROOT, 'liuyao-core', 'src'),
  path.join(ROOT, 'app', 'vendor', 'liuyao-core.js'),
];

function walk(p, out) {
  const st = fs.statSync(p);
  if (st.isFile()) { out.push(p); return; }
  for (const name of fs.readdirSync(p)) {
    if (name === 'node_modules' || name === 'three') continue;
    walk(path.join(p, name), out);
  }
}

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const files = [];
for (const t of TARGETS) {
  if (!fs.existsSync(t)) {
    console.error('缺少扫描目标', t);
    process.exit(1);
  }
  walk(t, files);
}

const hits = [];
for (const f of files) {
  if (!/\.(js|mjs|ts)$/.test(f)) continue;
  const raw = fs.readFileSync(f, 'utf8');
  const src = stripComments(raw);
  const re = /Math\.random\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const line = src.slice(0, m.index).split('\n').length;
    hits.push(`${path.relative(ROOT, f)}:${line}`);
  }
}

if (hits.length) {
  console.error('业务源码仍含 Math.random()：');
  hits.forEach((h) => console.error('  ', h));
  process.exit(1);
}
console.log(`✓ 业务随机抽选零 Math.random()（扫描 ${files.length} 个文件）`);
