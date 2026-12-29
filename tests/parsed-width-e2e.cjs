'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),http=require('node:http'),path=require('node:path'),crypto=require('node:crypto');
const {once}=require('node:events');
const {chromium}=require('playwright');
const [appDir,original,converted,mode='after',publicCsv,publicExpected]=process.argv.slice(2);
assert(appDir&&original&&converted&&['before','after'].includes(mode),'Usage: node tests/parsed-width-e2e.cjs APP_DIR ORIGINAL_TXT CONVERTED_CSV [before|after] [PUBLIC_CSV EXPECTED_JSON]');
assert(Boolean(publicCsv)===Boolean(publicExpected),'Provide both the optional public CSV and independent expectations');
const hash=()=>crypto.createHash('sha256').update(fs.readFileSync(original)).digest('hex');
assert.equal(hash(),'ef1c2bdf996f9b41d2bc428960db6585cfdbbdd5f6a09e808b1021a813ec0aa9');
const assets=new Map([['/','index.html'],...['styles.css','app.js','core.js','worker.js'].map(x=>['/'+x,x])]);
const server=http.createServer((req,res)=>{const asset=assets.get(req.url);if(req.method!=='GET'||!asset)return res.writeHead(404).end();res.setHeader('Content-Type',asset.endsWith('.js')?'text/javascript':asset.endsWith('.css')?'text/css':'text/html');res.end(fs.readFileSync(path.join(appDir,asset)))});
(async()=>{
 const listening=once(server,'listening');server.listen(0,'127.0.0.1');await listening;
 const base='http://127.0.0.1:'+server.address().port+'/';
 let browser;
 try {
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
  const ctx=await browser.newContext({acceptDownloads:true,viewport:{width:1280,height:900}});
  const errors=[],external=[];await ctx.route('**/*',r=>{if(r.request().url().startsWith(base))return r.continue();external.push(r.request().url());return r.abort();});
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);
  const actual=[];
  async function run(file,width,rows){
   await p.locator('#current').setInputFiles(file);
   await p.locator('#run').click();await p.locator('#results').waitFor({state:'visible',timeout:30000});
   const text=await p.locator('#report').innerText(),headers=await p.locator('#headers-info').innerText();
   assert.equal(await p.locator('#results-title').innerText(),'Passed validation');
   assert(text.includes(rows+' data rows · 0 issues'));
   const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#download-report').click()]);
   const report=JSON.parse(fs.readFileSync(await d.path(),'utf8'));
   assert.equal(report.validation.pass,true);assert.equal(report.validation.rowCount,rows);assert.deepEqual(report.validation.issues,[]);
   if(mode==='after'){assert.equal(report.validation.columnCount,width);assert(text.includes(width+' parsed column'+(width===1?'':'s')));}
   else {assert.equal(report.validation.columnCount,undefined);assert(!text.includes('parsed column'));}
   actual.push({width,rows,visible:text,reported:report.validation,headerText:headers.slice(0,230)});
  }
  await run(original,1,6818);
  await p.locator('#advanced summary').click();await p.locator('#required').fill('GEOID_TRACT_20');await p.locator('#run').click();
  await p.locator('#error').waitFor({state:'visible'});assert((await p.locator('#error').innerText()).includes('Rules reference missing columns: GEOID_TRACT_20'));assert(!(await p.locator('#results').isVisible()));
  await p.locator('#required').fill('');
  await run({name:path.basename(original),mimeType:'text/csv',buffer:fs.readFileSync(converted)},16,6818);
  await run({name:'one-column.csv',mimeType:'text/csv',buffer:Buffer.from('message\nalpha|beta\ngamma|delta\n')},1,2);
  if(publicCsv){
   const expected=JSON.parse(fs.readFileSync(publicExpected,'utf8'));
   assert.equal(crypto.createHash('sha256').update(fs.readFileSync(publicCsv)).digest('hex'),expected.sha256);
   await run(publicCsv,expected.columnCount,expected.rowCount);
   assert.equal(crypto.createHash('sha256').update(fs.readFileSync(publicCsv)).digest('hex'),expected.sha256);
  }
  await p.setViewportSize({width:390,height:844});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(hash(),'ef1c2bdf996f9b41d2bc428960db6585cfdbbdd5f6a09e808b1021a813ec0aa9');assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({mode,actual,requiredColumnRejected:true,mobileNoOverflow:true,external,errors},null,2));
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
