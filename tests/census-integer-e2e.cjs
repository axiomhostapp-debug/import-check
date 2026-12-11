'use strict';
// Run with a provisioned Playwright browser; no network request beyond this loopback server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const crypto = require('node:crypto');
const { once } = require('node:events');
const [appDir, csvPath] = process.argv.slice(2);
assert(appDir && csvPath, 'Usage: node tests/census-integer-e2e.cjs APP_DIR CENSUS_CSV');
const csv = path.resolve(csvPath);
const sha = 'b8b50bd345d8a5f33d5c8a28c95aeaa0a50971356f000d9b48276a65fd9022a7';
const hash = () => crypto.createHash('sha256').update(fs.readFileSync(csv)).digest('hex');
assert.equal(hash(), sha, 'Use the original Census Vintage 2024 ALLDATA CSV');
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
  const file = page.locator('#current'), columns = page.locator('#columns');
  const results = page.locator('#results'), title = page.locator('#results-title');
  const key = ['SUMLEV', 'REGION', 'DIVISION', 'STATE'];
  await file.setInputFiles(csv);
  await page.locator('#advanced summary').click();
  await page.locator('#key').fill(key.join('\n'));
  const physicalFractionLines = Array.from({length: 64},(_, i) => i+3);
  for (const [column, type, wantLines] of [
   ['POPESTIMATE2024','integer',[]],
   ['RDOMESTICMIG2024','integer',physicalFractionLines],
   ['RDOMESTICMIG2024','number',[]],
  ]) {
   await columns.fill(JSON.stringify({[column]: {type}}));
   assert(!(await results.isVisible()), 'A rule edit must clear the old report');
   await page.getByRole('button',{name:'Run preflight'}).click();
   await results.waitFor({state:'visible',timeout:15000});
   const length = wantLines.length;
   assert.equal(await title.innerText(), length ? 'Needs attention' : 'Passed validation');
   assert((await page.locator('#report').innerText()).includes(`66 data rows · ${length} issues`));
   const [download] = await Promise.all([
    page.waitForEvent('download'), page.getByRole('button',{name:'Download report'}).click()
   ]);
   const report = JSON.parse(fs.readFileSync(await download.path(),'utf8'));
   assert.equal(report.files.current,path.basename(csv));
   assert.equal(report.validation.rowCount,66);
   assert.deepEqual(report.rules.key,key);
   assert.deepEqual(report.rules.columns,{[column]:{type}});
   assert.equal(report.validation.pass,!length);
   assert.equal(report.comparison,null);
   assert.deepEqual(report.validation.issues.map(x=>[x.line,x.column,x.code]),wantLines.map(n=>[n,column,'type']));
  }
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'Mobile viewport overflow');
  assert.deepEqual(external,[]);
  assert.deepEqual(exceptions,[]);
  for (const route of ['/','/app.js','/worker.js','/core.js','/styles.css']) assert(loaded.has(route), `Missing ${route}`);
  assert.equal(hash(),sha,'Original Census CSV changed');
  console.log(`${browserName}: official Census: 66/66 integer population values accepted; 64/66 fractional rates rejected as integers on exact lines; the same 66 rates pass as number. Rendered reports, JSON downloads, no external requests or page errors, mobile width and unmodified file confirmed.`);
 } finally { if (browser) await browser.close(); await new Promise(resolve=>server.close(resolve)); }
})().catch(error=>{console.error(error);process.exitCode=1;});
