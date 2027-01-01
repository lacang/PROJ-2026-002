// Guard against reinstating the retired comparison pages, including via lazy imports.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const app = new URL('../app/', import.meta.url);
const read = file => readFileSync(new URL(file, app), 'utf8');
for (const path of ['js/hecan/', 'js/hecanview.js', 'css/hecan.css']) {
  assert.ok(!existsSync(new URL(path, app)), path + ' should be absent');
}
for (const path of ['index.html', 'sw.js', 'js/main.js', 'js/homecards.js', 'js/verdicts.js']) {
  assert.doesNotMatch(read(path), /hecan|duopan|多盘[合和]参|comparePans/i, path);
}
const html = read('index.html');
for (const id of ['bazi', 'ziwei', 'meihua', 'qimen']) {
  assert.ok(html.includes('id="view-' + id + '"'), id + ' view missing');
  assert.ok(read('js/homecards.js').includes("k: '" + id + "'"), id + ' card missing');
}
console.log('Both comparison pages retired, standalone chart entries retained.');
