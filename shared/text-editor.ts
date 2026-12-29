/** @module office/text-editor — explicit AI mode, independent from the native runtime. */
import {chatActions} from './chat-actions.js';
import {workflow} from '@mentalok.io/app-sdk/workflow';
import {saveCopy} from './documents.js';
import {syncSelection} from './selection.js';
import {textCopy,type Format} from './text-copy.js';

export function showTextEditor(format:Format,bytes:Uint8Array,done:()=>void){
  const doc=textCopy(format,bytes);
  const panel=document.createElement('section');
  const help=document.createElement('p');
  help.textContent='AI 文字編輯：請先核對選取文字、範圍或文件引用。編輯只會套用至記憶體副本，不會重算公式。關閉前請另存。';
  const select=document.createElement('select');
  select.setAttribute('aria-label','選取文字或儲存格');
  select.style.maxWidth='100%';
  const preview=document.createElement('p');
  preview.style.whiteSpace='pre-wrap';
  preview.style.overflowWrap='anywhere';
  const status=document.createElement('p');
  status.setAttribute('role','status');
  const save=document.createElement('button');
  save.textContent='另存副本';
  const close=document.createElement('button');
  close.textContent='關閉並捨棄記憶體副本';
  const option=(i:number)=>`${doc.items[i].label} — ${doc.items[i].text.slice(0,80)}`;
  doc.items.forEach((_,i)=>select.add(new Option(option(i))));
  panel.append(help,select,preview,status,save,close);
  document.body.append(panel);

  const viewId=crypto.randomUUID();
  let token=crypto.randomUUID(),revision=1,registered=0,busy=false,closed=false;
  // Keep undo data in the editor only, never in shared workflow state.
  let previous:string|undefined;
  const item=()=>doc.items[select.selectedIndex];
  const title={docx:'WorkDoc',xlsx:'WorkSheets',pptx:'WorkSlides'}[format];
  preview.after(chatActions(title,viewId,()=>item() && ({range:item().label,text:item().text}),doc.targets,format==='xlsx',()=>{
    const expected=revision,target=item();
    return value=>{
      if(closed||save.disabled||revision!==expected||target!==item())throw Error('OFFICE_CHANGED');
      const before=target.text;
      target.replace(value);previous=before;revision++;render();void sync();
      status.textContent='已更新選取內容，尚未另存。';
    };
  }));
  // A formula-only workbook supports range sharing but has no editable literal.
  if(!doc.items.length){
    select.hidden=help.hidden=save.hidden=true;
    close.onclick=()=>{panel.remove();done();};
    return;
  }
  const render=()=>{
    select.options[select.selectedIndex].text=option(select.selectedIndex);
    preview.textContent=item().text;
  };
  async function saveAs(){
    close.disabled=select.disabled=save.disabled=true;
    revision++;
    try {
      status.textContent=await saveCopy(format,doc.exportCopy())?'已另存副本。':'已取消另存。';
    } catch { status.textContent='無法另存副本，請檢查檔名、格式及大小。'; }
    finally { close.disabled=select.disabled=save.disabled=false; }
  }
  async function sync(){
    if(busy || closed || save.disabled || document.hidden)return;
    busy=true;
    const snapshot={viewId,token,revision,format,label:item().label,text:item().text,canUndo:previous!==undefined};
    const current=()=>!closed && !document.hidden && revision===snapshot.revision && token===snapshot.token;
    try {
      const request=await syncSelection(snapshot,current,workflow.run,registered!==revision);
      if(!current())return;
      registered=revision;
      if(request?.operation==='edit_selection'||request?.operation==='undo_edit'){
        revision++;
        try {
          const before=item().text;
          const next=request.operation==='edit_selection'?request.text:previous;
          if(next===undefined)throw Error('OFFICE_CHANGED');
          item().replace(next);
          previous=request.operation==='edit_selection'?before:undefined;
          render(); status.textContent='已更新選取內容，尚未另存。';
        }
        catch { status.textContent='未套用編輯，請檢查內容或數字格式。'; }
      } else if(request?.operation==='save_copy')await saveAs();
      // Publish the new revision promptly, without waiting for the next heartbeat.
      if(request)queueMicrotask(()=>void sync());
    } catch {
      registered=0;
      if(current())status.textContent='目前無法連接助理，請確認只開啟一個編輯視窗。';
    } finally { busy=false; }
  }
  function leave(){
    previous=undefined;
    const input={viewId,token};
    token=crypto.randomUUID();
    revision++;
    void workflow.run({operation:'leave',input}).catch(()=>{});
  }
  select.onchange=()=>{ leave(); render(); void sync(); };
  save.onclick=()=>void saveAs();
  const visibility=()=>{ if(document.hidden)leave(); else void sync(); };
  document.addEventListener('visibilitychange',visibility);
  const timer=setInterval(()=>void sync(),1000);
  close.onclick=()=>{
    closed=true;
    clearInterval(timer);
    document.removeEventListener('visibilitychange',visibility);
    leave(); panel.remove(); done();
  };
  render(); void sync();
}
