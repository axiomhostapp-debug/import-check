import {test} from 'node:test';import assert from 'node:assert/strict';import {parseCSV,validate,diffTables} from '../core.js';
const rules={version:1,key:['id'],required:['name'],columns:{qty:{type:'integer',min:0}}};
const table=s=>parseCSV('id,name,qty\n'+s);
test('quotes, BOM, CRLF, multiline and physical line numbers',()=>{let t=parseCSV('\uFEFFid,name\r\n1,"a,b\r\nc"\r\n2,"say ""hi"""\r\n');assert.equal(t.rows[0].values.name,'a,b\r\nc');assert.equal(t.rows[1].line,4);assert.equal(t.rows[1].values.name,'say "hi"');});
test('strict malformed csv',()=>{for(let s of ['a,a\n1,2','a,\n1,2','a,b\n1','a\n"unterminated','a\nab"c','a\n"a"tail'])assert.throws(()=>parseCSV(s));});
test('empty header-only and no final newline',()=>{assert.throws(()=>parseCSV(''));assert.equal(parseCSV('id,name').rows.length,0);assert.equal(table('1,ok,2').rows.length,1);});
test('semicolon and tab',()=>{for(const d of [';','\t'])assert.equal(parseCSV(`id${d}value\n1${d}2`,d).rows[0].values.value,'2');});
test('required, missing/duplicate keys and numeric bounds',()=>{const r=validate(table('1,,2\n1,b,-2\n,c,1.5'),rules);assert.equal(r.pass,false);for(const code of ['required','duplicate_key','missing_key','range','type'])assert(r.issues.some(i=>i.code===code));});
test('exact keys preserve leading zeros and composite collisions',()=>{let t=parseCSV('a,b\n01,x\n1,x\na,b|c\na|b,c');assert(validate(t,{version:1,key:['a','b'],required:[],columns:{}}).pass);});
test('invalid configuration fails closed',()=>{for(const r of [{...rules,version:2},{...rules,key:['no']},{...rules,required:'name'},{...rules,columns:{qty:{type:'int'}}},{...rules,columns:{qty:{type:'number',min:2,max:1}}},{...rules,ignored:true}])assert.throws(()=>validate(table('1,a,2'),r));});
test('real dates and finite numbers only',()=>{const r={version:1,key:[],required:[],columns:{d:{type:'date'},n:{type:'number'}}};assert(validate(parseCSV('d,n\n2024-02-29,1e3'),r).pass);assert.equal(validate(parseCSV('d,n\n2023-02-29,Infinity'),r).issues.length,2);});
test('enum exact values and optional blanks',()=>{let r={version:1,key:[],required:[],columns:{x:{type:'string',enum:['Yes']}}};assert(validate(parseCSV('x\n""'),r).pass);assert.equal(validate(parseCSV('x\nyes'),r).pass,false);});
test('reorder ignored, exact changed fields and added/removed',()=>{let a=table('1,a,1\n2,b,2\n3,c,3'),b=table('2,b,2\n1,a,4\n4,d,5');let d=diffTables(a,b,rules);assert.equal(d.comparable,true);assert.deepEqual(d.added,['["4"]']);assert.deepEqual(d.removed,['["3"]']);assert.equal(d.unchanged,1);assert.deepEqual(d.changed[0].fields,[{column:'qty',before:'1',after:'4'}]);assert.equal(diffTables(a,table('3,c,3\n1,a,1\n2,b,2'),rules).unchanged,3);});
test('ambiguous keys suppress all diff categories',()=>{let d=diffTables(table('1,a,1'),table('1,a,1\n1,b,2'),rules);assert.equal(d.comparable,false);assert.equal(d.added.length,0);assert.equal(d.changed.length,0);});
test('schema change rejected, column reorder allowed',()=>{assert.equal(diffTables(table('1,a,1'),parseCSV('qty,name,id\n1,a,1'),rules).unchanged,1);assert.equal(diffTables(table('1,a,1'),parseCSV('id,name,qty,extra\n1,a,1,x'),rules).comparable,false);});
test('prototype-looking headers are data',()=>{let t=parseCSV('__proto__,constructor\na,b');assert.equal(t.rows[0].values.__proto__,'a');assert.equal(t.rows[0].values.constructor,'b');});
test('comparison filter preserves additions/removals but counts unchanged within scope',()=>{const a=table('1,a,1\n2,b,2\n3,c,3'),b=table('1,renamed,1\n2,b,4\n4,d,5');const r={...rules,compare:['qty']};let d=diffTables(a,b,r);assert.equal(d.changed.length,1);assert.equal(d.unchanged,1);assert.deepEqual(d.added,['["4"]']);assert.deepEqual(d.removed,['["3"]']);assert.deepEqual(d.comparedColumns,['qty']);assert.equal(d.comparisonScope,'selected');assert.equal(diffTables(a,b,rules).changed.length,2);});
test('filter never skips schema, key or validation failures',()=>{let r={...rules,compare:['qty']};assert.equal(validate(table('1,,1'),r).pass,false);assert.equal(diffTables(table('1,a,1'),table('1,a,1\n1,a,1'),r).comparable,false);assert.equal(diffTables(table('1,a,1'),parseCSV('id,name,qty,x\n1,a,1,x'),r).comparable,false);});
test('invalid comparison scope rejected',()=>{for(const compare of [[],['missing'],['qty','qty'],'qty',null])assert.throws(()=>diffTables(table('1,a,1'),table('1,a,1'),{...rules,compare}));});

test('exact multiline header remains a single rule and comparison column', () => {
  const before = parseCSV('id,"Bottles\n\nPer Case"\n1,6\n2,12');
  const after = parseCSV('id,"Bottles\n\nPer Case"\n2,12\n1,12');
  const column = 'Bottles\n\nPer Case';
  const rules = {version:1,key:['id'],required:[column],columns:{[column]:{type:'integer',min:1}},compare:[column]};
  assert.equal(validate(after,rules).pass,true);
  const result=diffTables(before,after,rules);
  assert.equal(result.changed.length,1);
  assert.equal(result.unchanged,1);
  assert.equal(result.changed[0].fields[0].column,column);
});
test('dates preserve ISO default and accept only explicitly selected formats',()=>{
 const rules={version:1,key:[],required:[],columns:{d:{type:'date'}}};
 const accepted=['2024-02-29','2/29/2024','02/29/2000','7/09/2023','01/1/0001'];
 const rejected=['2023-02-29','2/29/1900','2/29/2100','2/29/2023','4/31/2024','13/1/2024','1/0/2024','1/1/0000','29/2/2024','2/29/24','002/29/2024',' 2/29/2024','2/29/2024\n'];
 const all={...rules,columns:{d:{type:'date',formats:['YYYY-MM-DD','M/D/YYYY']}}};
 const tableFor=x=>parseCSV('d\n"'+x+'"');
 for(const value of accepted)assert(validate(tableFor(value),all).pass,value);
 for(const value of rejected)assert.equal(validate(tableFor(value),all).pass,false,value);
 assert.equal(validate(tableFor('2/29/2024'),rules).pass,false);
 assert.equal(validate(tableFor('2024-02-29'),{...rules,columns:{d:{type:'date',formats:['M/D/YYYY']}}}).pass,false);
 for(const formats of [[],['D/M/YYYY'],['M/D/YYYY','M/D/YYYY'],null,'M/D/YYYY'])assert.throws(()=>validate(tableFor('2/29/2024'),{...rules,columns:{d:{type:'date',formats}}}),/formats requires/);
 assert.throws(()=>validate(tableFor('1'),{...rules,columns:{d:{type:'number',formats:['M/D/YYYY']}}}),/formats requires/);
});
test('secondary uniqueness ignores blanks, preserves identity key and exact text',()=>{
 const t=parseCSV('id,code,alias\n1,01,a\n2,1,a\n3,,b\n4," ",c\n5,01,A');
 const rules={version:1,key:['id'],required:[],columns:{code:{type:'string',unique:true},alias:{type:'string',unique:true}}};
 const result=validate(t,rules);
 assert.deepEqual(result.issues.map(({line,column,code})=>[line,column,code]),[[3,'alias','duplicate_value'],[6,'code','duplicate_value']]);
 assert.match(result.issues[1].message,/line 2/);
 assert.equal(validate(t,{...rules,required:['code']}).issues.filter(i=>i.code==='required').length,2);
 assert.equal(validate(t,{...rules,columns:{code:{type:'string',unique:false}}}).pass,true);
 assert.throws(()=>validate(t,{...rules,columns:{code:{type:'string',unique:'true'}}}),/unique must be true or false/);
 assert.equal(diffTables(t,t,rules).unchanged,5);
});

test('integer rules require an exact mathematical integer within the safe range',()=>{
 const rule={version:1,key:[],required:[],columns:{n:{type:'integer'}}};
 const values=[
  ['1.0',true],['1e3',true],['100e-2',true],['+.001E3',true],['01.',true],
  ['-9007199254740991',true],['90071992547409910e-1',true],
  ['-0.0e+9999999999999999999999',true],['+0e-9999999999999999999999',true],
  ['1.0000000000000001',false],['9007199254740990.9',false],['1e-400',false],
  ['101e-2',false],['1e-9999999999999999999999',false],['1e9999999999999999999999',false],
  ['9007199254740992',false],['-9007199254740992',false],['-90071992547409910.1e-1',false],
 ];
 for(const [value,passes] of values){
  const result=validate(parseCSV('n\n'+value),rule);
  assert.equal(result.pass,passes,value);
  if(!passes)assert.equal(result.issues[0].code,'type',value);
 }
});

test('numeric bounds and finite approximate number rules are unchanged',()=>{
 const csv=value=>parseCSV('n\n'+value);
 const base={version:1,key:[],required:[],columns:{n:{type:'number',max:1}}};
 assert(validate(csv('1.0000000000000001'),base).pass);
 assert(validate(csv('1e-400'),base).pass);
 assert.equal(validate(csv('1e400'),base).issues[0].code,'type');
 const integers={...base,columns:{n:{type:'integer',min:1,max:10}}};
 assert(validate(csv('100e-2'),integers).pass);
 assert.equal(validate(csv('00e-400'),integers).issues[0].code,'range');
 assert.equal(validate(csv('11e0'),integers).issues[0].code,'range');
});

test('large duplicate-key reports retain every issue and later row validation', () => {
  const rows = 155_000;
  const input = parseCSV('id,name\n' + 'same,value\n'.repeat(rows - 1) + 'same,\n');
  const report = validate(input, {version:1, key:['id'], required:['name'], columns:{}});
  assert.equal(report.pass, false);
  assert.equal(report.rowCount, rows);
  assert.equal(report.issues.length, rows);
  assert.equal(report.issues[0].code, 'duplicate_key');
  assert.equal(report.issues[0].line, 3);
  assert.equal(report.issues.at(-2).code, 'duplicate_key');
  assert.equal(report.issues.at(-1).code, 'required');
  assert.equal(report.issues.at(-1).line, rows + 1);
});

test('parsed column count reports the selected delimiter without changing validation semantics',()=>{
  const empty={version:1,key:[],required:[],columns:{}};
  const raw='id|name\n1|a\n2|b\n';
  assert.deepEqual(validate(parseCSV(raw),empty),{pass:true,issues:[],rowCount:2,columnCount:1});
  assert.deepEqual(validate(parseCSV('id,name\n1,a\n2,b\n'),empty),{pass:true,issues:[],rowCount:2,columnCount:2});
  assert.deepEqual(validate(parseCSV('message\nalpha|beta\ngamma|delta\n'),empty),{pass:true,issues:[],rowCount:2,columnCount:1});
  assert.equal(validate(parseCSV('id;name',';'),empty).columnCount,2);
  assert.throws(()=>validate(parseCSV(raw),{...empty,required:['id']}),/missing columns: id/);
  const failed=validate(parseCSV('id,name\n1,'),{...empty,required:['name']});
  assert.equal(failed.pass,false);
  assert.equal(failed.columnCount,2);
});
