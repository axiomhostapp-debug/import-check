'use strict';
// Run with a provisioned Playwright browser; no network request beyond this loopback server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { once } = require('node:events');
const [appDir, csvPath] = process.argv.slice(2);
assert(appDir && csvPath, 'Usage: node tests/usda-large-key-e2e.cjs APP_DIR FOOD_NUTRIENT_CSV');
const csv = path.resolve(csvPath);
const sha = '1bfa536f8c7ed32230e196799f388d4650a9e056fb511337074450e98e514e45';
const hash = () => crypto.createHash('sha256').update(fs.readFileSync(csv)).digest('hex');
assert.equal(hash(), sha, 'Use the original USDA Foundation Foods food_nutrient.csv from 2025-04-24');
const browserName = process.env.BROWSER || 'chromium';
assert(['chromium', 'firefox', 'webkit'].includes(browserName), 'Unsupported BROWSER');
const playwright = require('playwright'); // Set NODE_PATH if installed outside this script directory.
const assets = new Map([
 ['/', ['index.html', 'text/html']], ['/styles.css', ['styles.css', 'text/css']],
 ...['app.js', 'core.js', 'worker.js'].map(file => ['/'+file, [file, 'text/javascript']]),
]);
const loaded = new Set();
const server = http.createServer((req, res) => {
 const asset = assets.get(req.url);
 if (req.method !== 'GET' || !asset) { res.writeHead(404).end(); return; }
 loaded.add(req.url);
 res.setHeader('Content-Type', asset[1]);
 res.end(fs.readFileSync(path.join(appDir, asset[0])));
});
(async () => {
 const listening = once(server, 'listening');
 server.listen(0, '127.0.0.1');
 await listening;
 const base = `http://127.0.0.1:${server.address().port}/`;
 let browser;
 try {
  browser = await playwright[browserName].launch({timeout: 15000, executablePath: process.env.CHROMIUM_PATH});
  const context = await browser.newContext({acceptDownloads: true, viewport: {width: 1280,height: 900}});
  const page = await context.newPage();
  const external = [], exceptions = [];
  await context.route('**/*', route => {
   const url = route.request().url();
   if (url.startsWith(base)) return route.continue();
   external.push(url);
   return route.abort();
  });
  page.on('pageerror', e => exceptions.push(e.message));
  await page.goto(base);

  const result = page.locator('#results');
  const error = page.locator('#error');
  await page.locator('#current').setInputFiles(csv);
  await page.locator('#advanced summary').click();
  for (const [key, count] of [['nutrient_id', 155015], ['id', 0]]) {
   await page.locator('#key').fill(key);
   assert(!(await result.isVisible()), 'Key edits must hide earlier results');
   await page.getByRole('button',{name:'Run preflight'}).click();
   await page.locator('#results:visible, #error:visible').waitFor({state:'visible',timeout:30000});
   assert(!(await error.isVisible()), await error.textContent());
   assert.equal(await page.locator('#results-title').innerText(), count ? 'Needs attention' : 'Passed validation');
   assert((await page.locator('#report').innerText()).includes(`155243 data rows · ${count} issues`));
   assert.equal(await page.locator('#report tbody tr').count(), Math.min(count,100));
   const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button',{name:'Download report'}).click()
   ]);
   const report = JSON.parse(fs.readFileSync(await download.path(),'utf8'));
   assert.equal(report.validation.pass, count===0);
   assert.equal(report.validation.rowCount,155243);
   assert.equal(report.validation.issues.length,count);
   assert(report.validation.issues.every(i => i.code === 'duplicate_key' && i.column === key));
   if(count){
    assert.equal(report.validation.issues[0].line, 15);
    assert.equal(report.validation.issues.at(-1).line, 155244);
   }
  }
  assert.deepEqual(external,[]);
  assert.deepEqual(exceptions,[]);
  assert(loaded.has('/worker.js'));
  assert.equal(hash(),sha);
  console.log(`${browserName}: original USDA CSV validated; 155015 duplicate-key issues reported without dropping rows, then zero with the correct key`);
 } finally {
  try { await browser?.close(); } finally { server.close(); }
 }
})().catch(error => { console.error(error); process.exitCode=1; });
