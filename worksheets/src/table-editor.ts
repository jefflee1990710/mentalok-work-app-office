/** @module worksheets/table-editor — literal text only; never hand CSV/TSV to Calc. */
import type { FileHandle } from '@mentalok.io/app-sdk/files';
import { editCell, readTable, saveTable, viewRows } from './delimited.js';
import { chatActions } from '../../shared/chat-actions.js';
import { cellRef } from '../../shared/chat-targets.js';
import { tableDraft } from './table-draft.js';
import { tableAgent } from './table-agent.js';
import { tableSession } from './table-session.js';
import './table-editor.css';

export async function showTable(file:FileHandle,done:()=>void){
  const table=await readTable(file);
  const {rows}=table;
  const draft=tableDraft();
  const panel=document.createElement('section');
  panel.className='sheet-text';
  const title=document.createElement('strong');
  title.textContent=table.name;
  const help=document.createElement('p');
  help.textContent='點選儲存格編輯。首列固定，排序和篩選只改變檢視。助理可依原始列號查詢表格（含未套用文字）及修改單一儲存格。另存會保留全部資料及公式原文；其他試算表軟體開啟時可能執行公式。';
  const controls=document.createElement('fieldset');
  const search=document.createElement('input');
  search.type='search';search.placeholder='篩選資料列';search.setAttribute('aria-label',search.placeholder);
  const sort=document.createElement('select');
  sort.setAttribute('aria-label','排序欄位');
  const width=rows.reduce((n,row)=>Math.max(n,row.length),0);
  for(let i=0;i<width;i++)sort.add(new Option(`${i+1} · ${rows[0][i]?.slice(0,32)??''}`,String(i)));
  const order=document.createElement('select');
  order.setAttribute('aria-label','排序方式');
  order.add(new Option('原始順序','0'));order.add(new Option('升冪','1'));order.add(new Option('降冪','-1'));
  const summary=document.createElement('span');
  const grid=document.createElement('div');
  const body=document.createElement('table');grid.append(body);
  const status=document.createElement('p');status.setAttribute('role','status');
  const editor=document.createElement('textarea');editor.hidden=true;
  const save=document.createElement('button');save.textContent='另存副本';
  const close=document.createElement('button');close.textContent='關閉';
  const apply=document.createElement('button');apply.textContent='套用編輯';apply.hidden=true;
  const prev=document.createElement('button');prev.textContent='上一頁';
  const next=document.createElement('button');next.textContent='下一頁';
  controls.append(search,sort,order,prev,next,summary,grid);
  panel.append(title,help,save,close,apply,status,editor,controls);
  let selected:{row:number;column:number}|undefined;
  let page=0,busy=false;
  const viewId=crypto.randomUUID();
  const activeCell=()=>{
    if(!selected)return;
    const original=rows[selected.row][selected.column];
    return {...selected,value:editor.value===original.replace(/\r\n?/g,'\n')?original:editor.value};
  };
  const agent=tableAgent(table,activeCell,draft.changed);
  editor.before(chatActions(table.name,viewId,()=>{
    const cell=activeCell();
    return cell && {range:cellRef(cell.row,cell.column),text:cell.value};
  },[],false,()=>{
    const target=selected,expected=editor.value;
    return value=>{
      if(!panel.isConnected||busy||!target||selected!==target||editor.value!==expected)throw Error('OFFICE_CHANGED');
      editor.value=value;agent.changed();status.textContent='請核對內容後套用編輯。';
    };
  }));
  editor.oninput=agent.changed;
  const pageSize=Math.min(50,Math.floor(2048/width));
  // Serialize host prompts and writes so no keystroke can be lost during a save.
  async function run(action:()=>Promise<void>){
    if(busy)return;
    busy=true;
    save.disabled=close.disabled=apply.disabled=controls.disabled=editor.disabled=true;
    try { await action(); }
    catch { status.textContent='操作未完成。請檢查權限、檔名及大小（上限 8 MiB）。'; }
    finally {
      busy=false;
      save.disabled=close.disabled=apply.disabled=editor.disabled=false;
      controls.disabled=!!selected;
      if(selected)editor.focus();
    }
  }
  function render(){
    const indices=viewRows(rows,search.value,Number(sort.value),Number(order.value));
    const pages=Math.max(1,Math.ceil(indices.length/pageSize));
    page=Math.min(page,pages-1);
    prev.disabled=!page;next.disabled=page+1>=pages;
    summary.textContent=`資料列 ${indices.length} / ${rows.length-1} · ${width} 欄 · 第 ${page+1} / ${pages} 頁`;
    body.replaceChildren();
    for(const row of [0,...indices.slice(page*pageSize,(page+1)*pageSize)]){
      const tr=body.insertRow();
      tr.insertCell().textContent=String(row+1);
      rows[row].forEach((value,column)=>{
        const cell=document.createElement('button');
        const label=`第 ${row+1} 列，第 ${column+1} 欄`;
        cell.textContent=value.length>120?value.slice(0,120)+'…':value;
        cell.title=label;
        cell.onclick=()=>void run(async()=>{
          await draft.changed();
          selected={row,column};
          editor.value=value;editor.setAttribute('aria-label',label);
          editor.hidden=apply.hidden=false;
          status.textContent=`${label} · 編輯中，尚未另存`;
        });
        tr.insertCell().append(cell);
      });
    }
  }
  function commit(){
    if(!selected)return;
    const {row,column}=selected;
    // Textareas normalize line endings even without typing. Keep untouched CRLF intact.
    if(editor.value!==rows[row][column].replace(/\r\n?/g,'\n'))editCell(table,row,column,editor.value);
    if(row===0)sort.options[column].text=`${column+1} · ${rows[row][column].slice(0,32)}`;
    agent.changed();
    selected=undefined;editor.value='';editor.hidden=apply.hidden=true;
    render();
  }
  apply.onclick=()=>void run(async()=>{commit();status.textContent='已套用，尚未另存。';});
  save.onclick=()=>void run(async()=>{
    commit();
    status.textContent=await draft.save(()=>saveTable(table))?'已另存副本。':'已取消另存。';
  });
  const disconnect=tableSession(table.format,agent,()=>busy,run,()=>{
    rows[0].forEach((value,column)=>{sort.options[column].text=`${column+1} · ${value.slice(0,32)}`;});
    render();status.textContent='助理已更新儲存格，尚未另存。';
  },viewId);
  close.onclick=()=>void run(async()=>{
    if(await draft.close()){disconnect();panel.remove();done();selected=undefined;}
  });
  search.oninput=sort.onchange=order.onchange=()=>{page=0;render();};
  prev.onclick=()=>{page--;render();};next.onclick=()=>{page++;render();};
  render();document.body.append(panel);
}
