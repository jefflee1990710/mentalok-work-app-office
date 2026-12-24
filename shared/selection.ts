/** @module office/selection — compare the local selection again after every IPC round trip. */
import {workflow} from '@mentalok.io/app-sdk/workflow';

type View={viewId:string;token:string;revision:number;format:string;label:string;text:string};
type Request={token:string;revision:number} & ({operation:'edit_selection';text:string}|{operation:'save_copy'|'undo_edit'});
export async function syncSelection(input:View,current:()=>boolean,run=workflow.run,register=true){
  if(register && await run({operation:'register',input})!==true)throw Error('OFFICE_INACTIVE');
  if(!current())return null;
  const pending=await run({operation:'take',input:{viewId:input.viewId,token:input.token,revision:input.revision}}) as Request|null;
  if(!current() || pending===null)return null;
  if(pending.token!==input.token || pending.revision!==input.revision ||
    !(pending.operation==='save_copy' || pending.operation==='undo_edit' || (pending.operation==='edit_selection' && typeof pending.text==='string')))throw Error('OFFICE_CHANGED');
  return pending;
}
