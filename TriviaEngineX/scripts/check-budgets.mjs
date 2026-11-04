import { readFile, readdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import path from 'node:path';

const manifest = JSON.parse(await readFile('dist/.vite/manifest.json', 'utf8'));
const entry = Object.values(manifest).find(item => item.isEntry);
assert.ok(entry, 'The production entry must exist.');
const files = new Set();
function collect(item) {
  if (files.has(item.file)) return;
  files.add(item.file); for (const css of item.css ?? []) files.add(css);
  for (const imported of item.imports ?? []) collect(manifest[imported]);
}
collect(entry);
let jsGzip = 0, cssGzip = 0;
for (const file of files) {
  const bytes = (await readFile(path.join('dist', file + '.gz'))).length;
  if (file.endsWith('.js')) jsGzip += bytes;
  if (file.endsWith('.css')) cssGzip += bytes;
}
assert.ok(jsGzip <= 95 * 1024, `Initial JS exceeds its 95 KiB gzip budget: ${jsGzip}`);
assert.ok(cssGzip <= 14 * 1024, `Initial CSS exceeds its 14 KiB gzip budget: ${cssGzip}`);
assert.ok(jsGzip + cssGzip <= 110 * 1024, 'Combined startup assets exceed 110 KiB gzip.');
const assets = await readdir('dist/assets');
const workers = assets.filter(file => /^spreadsheet\.worker-.*\.js$/.test(file));
assert.equal(workers.length, 1, 'Spreadsheet parsing must stay in its separate worker.');
assert.ok(![...files].some(file => file.includes('spreadsheet')), 'Player startup must not fetch the spreadsheet engine.');
const gameplay = assets.find(file => /^PlayerGame-.*\.js$/.test(file));
assert.ok(gameplay && (await readFile(path.join('dist/assets', gameplay))).length <= 25 * 1024, 'Player gameplay chunk exceeds 25 KiB raw.');
console.log(JSON.stringify({ initialJavaScriptGzip: jsGzip, initialCssGzip: cssGzip, initialCombinedGzip: jsGzip + cssGzip, spreadsheetWorker: workers[0], staticFiles: [...files] }, null, 2));
