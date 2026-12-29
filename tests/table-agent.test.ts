/** @module tests/table-agent */
import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {parseTable} from '../worksheets/src/delimited.js';
import {tableAgent} from '../worksheets/src/table-agent.js';

const run=new Function(readFileSync(new URL('../shared/automation.js',import.meta.url),'utf8')+';return run')();
const view={viewId:'V',token:'T',format:'csv'};
const cell={token:'T',revision:1,row:2,column:1,expected:'a',value:'new'};
test('table requests await a one-shot live answer, never a cached selection',()=>{
  let state:any;
  function call(operation:string,input:unknown=''){
    const result=run({state:structuredClone(state),operation,input,runId:'R'});
    if(result.state)state=result.state;
    return result.output;
  }
  expect(call('register',view)).toBe(true);
  expect(call('selection').error).toBeTruthy();
  expect(call('edit_cell',JSON.stringify({...cell,token:'X'})).error).toBeTruthy();
  expect(call('edit_cell',JSON.stringify(cell))).toEqual({awaitEditor:'R'});
  expect(call('take',view)).toMatchObject({id:'R',operation:'edit_cell',data:cell});
  expect(call('take',view)).toBeNull();
  expect(call('ack',{...view,id:'wrong',output:{}}).error).toBeTruthy();
  expect(call('ack',{...view,id:'R',output:{revision:2}})).toBe(true);
  expect(state.response).toMatchObject({id:'R',output:{revision:2}});
  expect(call('take',view)).toBeNull();
  expect(state.response.id).toBe('R');
  call('active_document');
  call('take',view);
  call('ack',{...view,id:'R',output:{format:'csv'}});
  expect(state.response.output.resourceId).toBe('V');
  call('leave',view);
  expect(call('active_document').error).toBeTruthy();
});
function fixture(){
  const table=parseTable('a.tsv',new TextEncoder().encode('key\tval\na\t1\nb'));
  let dirty=false,editing=false;
  const agent=tableAgent(table,()=>editing?{row:1,column:0,value:'draft'}:undefined,async()=>{dirty=true;});
  const call=(operation:string,data:object=cell)=>agent.answer(operation,data,'T',()=>true);
  return {table,agent,call,dirty:()=>dirty,type(){editing=true;agent.changed();}};
}
test('live ranges include drafts, distinguish ragged cells and bound search',async()=>{
  const f=fixture();f.type();
  const base={token:'T',revision:2};
  expect(await f.call('active_document',{})).toMatchObject({format:'tsv',rows:3,columns:2,revision:2});
  const range={...base,row:2,column:1,rows:2,columns:2};
  expect(await f.call('read_range',range)).toMatchObject({values:[['draft','1'],['b',null]]});
  expect(await f.call('find_cells',{...base,query:'raf'})).toMatchObject({matches:[{row:2,column:1}]});
  for(const extra of [{rows:101},{column:0},{path:'x'},{revision:1}])expect(await f.call('read_range',{...range,...extra})).toHaveProperty('error');
  expect(await f.call('edit_cell',{...cell,...base,expected:'draft'})).toHaveProperty('error');
  expect(f.dirty()).toBe(false);
});
test('edit and undo compare revision and expected, mark unsaved and read back',async()=>{
  const f=fixture();
  for(const extra of [{expected:'b'},{revision:2},{row:3,column:2,expected:''},{path:'x'},{value:'\0'},{value:'x'.repeat(2049)}])expect(await f.call('edit_cell',{...cell,...extra})).toHaveProperty('error');
  expect(f.dirty()).toBe(false);
  expect(await f.call('edit_cell')).toMatchObject({value:'new',revision:2,canUndo:true});
  expect(f.dirty()).toBe(true);
  expect(await f.call('undo_edit',{token:'T',revision:1})).toHaveProperty('error');
  expect(await f.call('undo_edit',{token:'T',revision:2})).toMatchObject({value:'a',revision:3,canUndo:false});
  expect(f.table.rows[1][0]).toBe('a');
});
test('search truncates, range budgets are enforced and manual changes invalidate undo',async()=>{
  const table=parseTable('a.csv',new TextEncoder().encode('x\n'.repeat(101)+'x'.repeat(8193)));
  const agent=tableAgent(table,()=>undefined,async()=>{});
  const call=(op:string,args:object)=>agent.answer(op,{token:'T',revision:1,...args},'T',()=>true);
  const found=await call('find_cells',{query:'x'});
  expect(found).toMatchObject({truncated:true});
  expect('matches' in found && found.matches).toHaveLength(50);
  expect(await call('read_range',{row:1,column:1,rows:101,columns:1})).toHaveProperty('error');
  expect(await call('read_range',{row:102,column:1,rows:1,columns:1})).toHaveProperty('error');
  expect(await call('edit_cell',{...cell,expected:'x'})).toMatchObject({canUndo:true});
  agent.changed();
  expect(await call('undo_edit',{revision:3})).toHaveProperty('error');
});
test('a late user change during unsaved marking prevents commit',async()=>{
  const {table}=fixture();
  const agent=tableAgent(table,()=>undefined,async()=>{table.rows[1][0]='user';});
  expect(await agent.answer('edit_cell',cell,'T',()=>true)).toHaveProperty('error');
  expect(table.rows[1][0]).toBe('user');
});
