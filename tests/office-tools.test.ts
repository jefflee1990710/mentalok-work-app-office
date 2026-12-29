/** @module tests/office-tools */
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {unzipSync,zipSync,strFromU8} from 'fflate';
import {sample} from '../runtime/samples.js';
import {textCopy} from '../shared/text-copy.js';
import {syncSelection} from '../shared/selection.js';

test('a delayed take cannot edit a different selection or prompt to save it',async()=>{
  for(const operation of ['edit_selection','save_copy']){
    let current=true;
    const result=await syncSelection(view,()=>current,async ({operation:op})=>{
      if(op==='register')return true;
      current=false;
      return {...edit,operation};
    });
    expect(result).toBeNull();
  }
});

for(const ext of ['docx','xlsx','pptx'] as const) test(`${ext}: edit one selected item and reopen the copy`,async()=>{
  const original=await sample(ext);
  const doc=textCopy(ext,original);
  const next=ext==='xlsx'?'42':'Hello <&> 世界';
  expect(doc.items.length).toBe(ext==='xlsx'?2:1);
  doc.items[0].replace(next);
  const bytes=doc.exportCopy();
  expect(textCopy(ext,bytes).items[0].text).toBe(next);
  expect(textCopy(ext,original).items[0].text).not.toBe(next);
  if(ext==='xlsx'){
    expect(()=>doc.items[1].replace('=1+1')).toThrow();
    expect(strFromU8(unzipSync(bytes)['xl/worksheets/sheet1.xml'])).toContain('SUM(A1:B1)');
  }
});

test('two shared-string cells stay independent, even on a second edit',()=>{
  const xml=(source:string)=>new TextEncoder().encode(source);
  const doc=textCopy('xlsx',zipSync({
    'xl/sharedStrings.xml':xml('<sst><si><t>before</t></si></sst>'),
    'xl/worksheets/sheet1.xml':xml('<worksheet><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>0</v></c></row></sheetData></worksheet>'),
  }));
  doc.items[0].replace('after');
  doc.items[0].replace('=1+1');
  const saved=doc.exportCopy();
  expect(textCopy('xlsx',saved).items.map(i=>i.text)).toEqual(['=1+1','before']);
  expect(strFromU8(unzipSync(saved)['xl/worksheets/sheet1.xml'])).not.toContain('<f>');
});

test('reject ambiguous ZIP paths and unsupported formats',()=>{
  expect(()=>textCopy('docx',zipSync({'../word/document.xml':new Uint8Array()}))).toThrow();
});

function worker(){
  const run=new Function(readFileSync(new URL('../shared/automation.js',import.meta.url),'utf8')+';return run')();
  let state:unknown;
  return (operation:string,input:unknown='')=>{
    const result=run({operation,input,state:structuredClone(state)});
    if(result.state) state=result.state;
    return result.output;
  };
}
const view={viewId:'A',token:'T',format:'docx',revision:1,label:'1',text:'hello'};
const edit={token:'T',revision:1,text:'replacement'};
test('selection operations stay literal, revision-bound, one-shot and limited to the shared item',()=>{
  const call=worker();
  const v={...view,text:'A.A.A'};
  call('register',v);
  const input=(extra={})=>JSON.stringify({token:'T',revision:1,...extra});
  expect(call('selection_stats')).toMatchObject({characters:5,canUndo:false});
  expect(call('find_selection',input({query:'.'}))).toMatchObject({count:2});
  expect(call('undo_edit',input()).error).toBeTruthy();
  expect(call('replace_text',input({query:'A',text:'x',revision:2})).error).toBeTruthy();
  expect(call('replace_text',input({query:'.',text:'$&'}))).toEqual({queued:true});
  expect(call('take',v)).toMatchObject({operation:'edit_selection',text:'A$&A$&A'});
  call('register',{...v,revision:2,canUndo:true});
  expect(call('undo_edit',input({revision:2}))).toEqual({queued:true});
  expect(call('take',{...v,revision:2})).toMatchObject({operation:'undo_edit'});
  call('register',{...v,revision:3});
  expect(call('append_text',input({revision:3,text:'b'.repeat(2048)})).error).toBeTruthy();
  expect(call('append_text',input({revision:3,text:'!'}))).toEqual({queued:true});
  expect(call('take',{...v,revision:3}).text).toBe('A.A.A!');
});

test('active-view reads and one-shot edits require a matching live selection',()=>{
  const call=worker();
  expect(call('active_document').error).toBeTruthy();
  call('register',view);
  expect(call('active_document')).toMatchObject({token:'T',format:'docx',resourceId:'A'});
  expect(call('selection')).toMatchObject({text:'hello',revision:1});
  for(const extra of [{token:'old'},{revision:0},{command:'x'},{path:'/a'},{text:'\0'}])
    expect(call('edit_selection',JSON.stringify({...edit,...extra})).error).toBeTruthy();
  expect(call('edit_selection',JSON.stringify(edit))).toEqual({queued:true});
  expect(call('edit_selection',JSON.stringify(edit)).error).toBeTruthy();
  expect(call('take',view)).toMatchObject({text:'replacement',revision:1,token:'T'});
  expect(call('selection').error).toBe('busy');
  expect(call('take',view)).toBeNull();
  call('register',view); // Heartbeats cannot authorize a replay.
  expect(call('edit_selection',JSON.stringify(edit)).error).toBeTruthy();
});

test('changing selection/document cancels queued work; save only requests a dialog',()=>{
  const call=worker();
  call('register',view);
  expect(call('save_copy',JSON.stringify({token:'T',revision:1,path:'no'})).error).toBeTruthy();
  expect(call('save_copy',JSON.stringify({token:'T',revision:1}))).toEqual({queued:true,requiresUser:true});
  call('register',{...view,revision:2});
  expect(call('take',{...view,revision:2})).toBeNull();
  call('edit_selection',JSON.stringify({...edit,revision:2}));
  call('register',{...view,token:'U'});
  expect(call('take',{...view,token:'U'})).toBeNull();
  call('register',{...view,viewId:'B'});
  expect(call('selection').error).toBeTruthy();
  call('leave',view);
  expect(call('selection').error).toBeTruthy();
});
