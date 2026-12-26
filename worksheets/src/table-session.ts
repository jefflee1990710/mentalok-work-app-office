/** @module worksheets/table-session — one visible editor, one delivery per host request. */
import {workflow} from '@mentalok.io/app-sdk/workflow';
import type {tableAgent} from './table-agent.js';

type Agent=ReturnType<typeof tableAgent>;
type Request={id:string;operation:string;data:object};
export function tableSession(format:string,agent:Agent,locked:()=>boolean,run:(action:()=>Promise<void>)=>Promise<void>,render:()=>void){
  const viewId=crypto.randomUUID();
  let token=crypto.randomUUID(),registered=false,polling=false,closed=false;
  function leave(){
    const input={viewId,token};
    token=crypto.randomUUID();registered=false;agent.changed();
    void workflow.run({operation:'leave',input}).catch(()=>{});
  }
  async function poll(){
    if(closed || document.hidden || polling || locked())return;
    polling=true;
    const input={viewId,token,format};
    const current=()=>!closed && !document.hidden && token===input.token;
    try {
      if(!registered){
        if(await workflow.run({operation:'register',input})!==true || !current())return;
        registered=true;
      }
      const request=await workflow.run({operation:'take',input}) as Request|null;
      if(!current() || !request)return;
      if(!request.id){registered=false;return;}
      let output:object={error:'busy'};
      const answer=async()=>{
        try {
          output=await agent.answer(request.operation,request.data,token,current);
          if('value' in output)render();
        }catch{output={error:'not_applied'};}
      };
      // Reads must not interrupt typing. Writes share the UI's save/close lock.
      if(!locked()){
        if(request.operation==='edit_cell'||request.operation==='undo_edit')await run(answer);
        else await answer();
      }
      if(current() && await workflow.run({operation:'ack',input:{...input,id:request.id,output}})!==true)registered=false;
    }catch{registered=false;}
    finally{polling=false;}
  }
  const visibility=()=>document.hidden?leave():void poll();
  document.addEventListener('visibilitychange',visibility);
  const timer=setInterval(()=>void poll(),750);
  void poll();
  return ()=>{
    closed=true;clearInterval(timer);
    document.removeEventListener('visibilitychange',visibility);leave();
  };
}
