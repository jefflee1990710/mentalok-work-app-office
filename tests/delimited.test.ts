/** @module tests/delimited */
import { expect, test } from 'bun:test';
import { bindLaunch } from '../shared/launch.js';
import type { FileHandle } from '@mentalok.io/app-sdk/files';

const bytes=(text:string)=>new TextEncoder().encode(text);

test('cancelled and failed saves protect edits; discard requires confirmation',async()=>{
  const {tableDraft}=await import('../worksheets/src/table-draft.js');
  const flags:boolean[]=[];
  const draft=tableDraft({async setUnsaved(value){flags.push(value);},async confirm(){return false;}});
  await draft.changed();
  expect(await draft.save(async()=>false)).toBe(false);
  await expect(draft.save(async()=>{throw Error('failed');})).rejects.toThrow();
  expect(await draft.close()).toBe(false);
  expect(flags).toEqual([true]);
  expect(await draft.save(async()=>true)).toBe(true);
  expect(flags).toEqual([true,false]);
  expect(await draft.close()).toBe(true);
});
const file={name:'報表.CSV',handle:'read'};

test('edits preserve a literal first BOM, reject NUL and keep oversized edits out of memory',async()=>{
  const {parseTable,encodeTable,editCell}=await import('../worksheets/src/delimited.js');
  const table=parseTable('a.csv',bytes('name\nx'));
  editCell(table,0,0,'\ufeffheader');
  expect(parseTable('a.csv',encodeTable(table)).rows[0]).toEqual(['\ufeffheader']);
  expect(()=>editCell(table,1,0,'bad\0')).toThrow();
  expect(()=>editCell(table,1,0,'x'.repeat(8*1024*1024))).toThrow();
  expect(table.rows[1]).toEqual(['x']);
});

test('rejecting the host dirty flag prevents an unprotected edit; confirmed discard clears it',async()=>{
  const {tableDraft}=await import('../worksheets/src/table-draft.js');
  let fail=true,dirty=false;
  const draft=tableDraft({async setUnsaved(value){if(fail)throw Error('offline');dirty=value;},async confirm(){return true;}});
  await expect(draft.changed()).rejects.toThrow();
  fail=false;
  await draft.changed();
  expect(dirty).toBe(true);
  expect(await draft.close()).toBe(true);
  expect(dirty).toBe(false);
});

test('WorkSheets routes delimited grants without starting Calc and preserves XLSX launch',async()=>{
  let open!:(file:FileHandle)=>Promise<void>;
  const calls:string[]=[];
  bindLaunch('xlsx',{
    onOpen(fn){open=fn;return ()=>{};},onLifecycle(){return ()=>{};},busy:()=>false,blank(){},
    async startFile(){calls.push('calc');},async startTable(f){calls.push(f.name);},
  });
  await open(file);
  await open({...file,name:'a.tsv'});
  await open({...file,name:'a.xlsx'});
  await expect(open({...file,name:'../bad.csv'})).rejects.toThrow('OFFICE_FORMAT');
  expect(calls).toEqual(['報表.CSV','a.tsv','calc']);
});

test('quoted text, BOM, CRLF, embedded newlines, leading zeros and formulas stay literal',async()=>{
  const {parseTable,encodeTable}=await import('../worksheets/src/delimited.js');
  const raw='\ufeff名,值,備註\r\n"a,""b",001,"c\nd"\r\n=1+2,@foo,\r\n';
  const table=parseTable(file.name,bytes(raw));
  expect(table.rows).toEqual([['名','值','備註'],['a,"b','001','c\nd'],['=1+2','@foo','']]);
  expect(encodeTable(table)).toEqual(bytes(raw));
  const tsv=parseTable('a.tsv',bytes('a,b\t"b\tc"\n\nend'));
  expect(tsv.rows).toEqual([['a,b','b\tc'],[''],['end']]);
  tsv.rows[2][0]='"edited"';
  expect(encodeTable(tsv)).toEqual(bytes('a,b\t"b\tc"\n\n"""edited"""'));
});

test('reject malformed, invalid UTF-8, binary and over-wide input',async()=>{
  const {parseTable}=await import('../worksheets/src/delimited.js');
  for(const input of [bytes('a,"bad'),bytes('"a"x'),bytes('a\0'),new Uint8Array([255]),bytes(','.repeat(10000))]){
    expect(()=>parseTable('x.csv',input)).toThrow();
  }
});

test('filter and numeric sort use source indices, never drop rows on save or overwrite the input handle',async()=>{
  const {readTable,saveTable,viewRows}=await import('../worksheets/src/delimited.js');
  const table=await readTable(file,{async *readStream(){yield bytes('id,n\na,10\n');yield bytes('b,3\na,2');}});
  expect(viewRows(table.rows,'a',1,1)).toEqual([3,1]);
  const writes:string[]=[]; const closed:string[]=[];
  const io={async pickSave(){return {name:'copy.csv',handle:'out'};},async close(f:FileHandle){closed.push(f.handle);},
    async writeStream(f:FileHandle,source:Iterable<Uint8Array>|AsyncIterable<Uint8Array>){for await(const chunk of source)writes.push(f.handle+':'+new TextDecoder().decode(chunk));}};
  expect(await saveTable(table,{...io,pickSave:async()=>null})).toBe(false);
  await expect(saveTable(table,{...io,pickSave:async()=>({name:'bad.xlsx',handle:'bad'})})).rejects.toThrow();
  expect(await saveTable(table,io)).toBe(true);
  expect(writes).toEqual(['out:id,n\na,10\nb,3\na,2']);
  expect(closed).toEqual(['bad','out']);
});
