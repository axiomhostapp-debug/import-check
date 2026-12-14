const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const root = path.resolve(__dirname, '..');
const [baseline, current] = process.argv.slice(2);
const hashes = [
  '3f8d2913fb0bdee1f72f54706854dc0cd626ed4089bd5761ec9292db0cb12e7e',
  '7be1153de3a63df48fa0ca77f8490c8a0c5c9c4eb12f5cec1ca7f70b0237b1d3',
];
function checkInputs() {
  assert(baseline && current, 'Usage: node tests/insee-composite-key-e2e.cjs BASELINE_CSV CURRENT_CSV');
  for (const [i, file] of [baseline, current].entries()) {
    assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'), hashes[i],
      'Use the unmodified 2025 and 2026 INSEE commune CSVs, in that order');
  }
}
checkInputs();

const assets = new Map([
  ['/', ['index.html', 'text/html']], ['/styles.css', ['styles.css', 'text/css']],
  ...['app.js', 'core.js', 'worker.js'].map(file => ['/' + file, [file, 'text/javascript']]),
]);
const server = http.createServer((req, res) => {
  const asset = assets.get(req.url);
  if (req.method !== 'GET' || !asset) { res.writeHead(404).end(); return; }
  res.setHeader('Content-Type', asset[1]);
  res.end(fs.readFileSync(path.join(root, asset[0])));
});

async function run() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, timeout: 15000 });
    const context = await browser.newContext({ acceptDownloads: true });
    const external = [], errors = [];
    await context.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(base)) return route.continue();
      external.push(url);
      return route.abort();
    });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(base);
    await page.locator('#baseline').setInputFiles(baseline);
    await page.locator('#current').setInputFiles(current);

    async function exportReport(key, scope = '') {
      await page.locator('#key').fill(key);
      await page.locator('#compare').fill(scope);
      await page.locator('#run').click();
      await page.locator('#results').waitFor({state: 'visible', timeout: 20000});
      const [download] = await Promise.all([
        page.waitForEvent('download'), page.locator('#download-report').click(),
      ]);
      return JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
    }

    const ambiguous = await exportReport('COM');
    assert.equal(await page.locator('#results-title').innerText(), 'Needs attention');
    assert.equal(ambiguous.validation.rowCount, 37496);
    assert.equal(ambiguous.validation.issues.length, 584);
    assert.equal(ambiguous.comparison.comparable, false);
    assert.equal(ambiguous.comparison.issues.length, 1183);
    assert.equal(ambiguous.comparison.issues.filter(issue => issue.source === 'baseline').length, 599);
    assert(ambiguous.comparison.issues.every(issue => issue.code === 'duplicate_key'));

    for (const [scope, changed, unchanged] of [['', 36, 37459], ['LIBELLE', 19, 37476]]) {
      const report = await exportReport('TYPECOM\nCOM', scope);
      assert.equal(await page.locator('#results-title').innerText(), 'Passed validation');
      assert.equal(report.validation.pass, true);
      const diff = report.comparison;
      assert.equal(diff.comparable, true);
      assert.deepEqual(diff.added, ['["COMD","49220"]']);
      assert.equal(diff.removed.length, 53);
      assert.equal(diff.changed.length, changed);
      assert.equal(diff.unchanged, unchanged);
      const name = diff.changed.find(row => row.key === '["COM","30195"]').fields
        .find(field => field.column === 'LIBELLE');
      assert.deepEqual(name, {column: 'LIBELLE', before: 'Peyrolles', after: 'Peyrolles-en-Cévennes'});
    }
    checkInputs();
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log('INSEE 2025/2026: COM correctly blocked; composite key and scoped diff matched expected counts.');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
