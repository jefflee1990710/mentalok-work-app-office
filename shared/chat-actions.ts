/** @module office/chat-actions — append to the host composer only on explicit activation. */
import {agent,agentActions} from '@mentalok.io/app-sdk/agent';
import {draft,type Target,type Snapshot} from './chat-targets.js';
import {chatLabels} from './chat-labels.js';

export function chatActions(title:string,viewId:string,current:()=>Snapshot|undefined,targets:Target[]=[],sheet=false,prepare?:()=>((value:string)=>void)){
  const [add,ask,whole,selected,scope,range,added,error]=chatLabels(navigator.language);
  const group=document.createElement('div');
  group.setAttribute('role','group');group.setAttribute('aria-label',scope);
  const select=document.createElement('select');
  select.setAttribute('aria-label',scope);
  select.add(new Option(selected));select.add(new Option(whole));
  for(const target of targets)select.add(new Option(target.label));
  const address=document.createElement('input');
  address.setAttribute('aria-label',range);address.placeholder=`${range} · A1:B3`;address.hidden=true;
  select.onchange=()=>{address.hidden=!sheet || select.selectedIndex<2;};
  const status=document.createElement('span');status.setAttribute('role','status');
  const buttons=[add,ask,'AI'].map((label,index)=>{
    const button=document.createElement('button');button.type='button';button.textContent=label;
    button.onclick=async()=>{
      if(group.getAttribute('aria-busy')==='true')return;
      group.setAttribute('aria-busy','true');status.textContent='';
      // Keep keyboard focus on Add to Chat during the host round trip.
      buttons.forEach(b=>b.setAttribute('aria-disabled','true'));
      try{
        const choice=select.selectedIndex;
        const snapshot=choice===0?current():choice===1?undefined:targets[choice-2].read(address.value);
        if(!choice&&!snapshot)throw Error('OFFICE_EMPTY');
        const input=draft(title,viewId,index===1,snapshot);
        if(index===2){
          const actions=sheet||/\.[ct]sv$/i.test(title)?['Analyze trends and outliers','Explain the data','Suggest formulas','Prepare a summary table']:
            title==='WorkSlides'?['Improve slide copy','Write speaker notes','Summarize the presentation','Suggest a slide outline']:['Improve writing','Summarize','Review clauses','Extract action items'];
          agentActions({context:input.context,actions:[...actions,'Translate'],apply:choice===0?prepare?.():undefined});
          return;
        }
        await agent.draftMessage(input);
        status.textContent=added;
      }catch{status.textContent=error;}
      finally{
        buttons.forEach(b=>b.removeAttribute('aria-disabled'));
        group.removeAttribute('aria-busy');
      }
    };
    return button;
  });
  group.append(select,address,...buttons,status);
  return group;
}
