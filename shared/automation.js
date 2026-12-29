/** @module office/automation — one transient selection, no handles or document bytes. */
function run({operation,input,state,runId}) {
  const now=Date.now();
  const fail=error=>({output:{error}});
  const views=(state?.views??[]).filter(v=>v.until>now);
  const commit=output=>({state:{views},output});
  const valid=(s,max)=>typeof s==='string' && s.length>0 && s.length<=max && !/[\x00-\x1f\uD800-\uDFFF\uFFFE\uFFFF]/u.test(s);
  if(operation==='leave'){
    return {state:{views:views.filter(v=>v.viewId!==input.viewId||v.token!==input.token)},output:true};
  }
  // The host waits for a response keyed by runId. Never publish the table itself.
  if(operation==='register' && ['csv','tsv'].includes(input.format)){
    const {viewId,token,format}=input;
    if(!valid(viewId,64)||!valid(token,64))return fail('invalid');
    const index=views.findIndex(v=>v.viewId===viewId);
    if(index<0 && views.length>=2)return fail('busy');
    views[index<0?views.length:index]={viewId,token,format,until:now+15000};
    if(views.length!==1)for(const v of views)v.pending=null;
    return commit(views.length===1);
  }
  if(views.length===1 && ['csv','tsv'].includes(views[0].format) && operation!=='register'){
    const view=views[0];
    if(operation==='take'||operation==='ack'){
      if(input.viewId!==view.viewId || input.token!==view.token)return fail('changed');
      view.until=now+15000;
      if(operation==='ack'){
        if(!view.inflight || input.id!==view.inflight)return fail('changed');
        delete view.inflight;
        // Match draft references to the live view, never to a path or an edit token.
        const output=input.output?.format===view.format?{...input.output,resourceId:view.viewId}:input.output;
        return {state:{views,response:{id:input.id,output,until:now+3000}},output:true};
      }
      const pending=view.pending;
      delete view.pending;
      if(pending)view.inflight=pending.id;
      const response=state.response?.until>now?state.response:undefined;
      return {state:{views,response},output:pending??null};
    }
    if(view.pending || view.inflight)return fail('busy');
    if(!valid(runId,64) || !['active_document','read_range','find_cells','edit_cell','undo_edit'].includes(operation))return fail('table_only');
    let data={};
    if(operation==='active_document'){
      if(input!=='')return fail('invalid');
    }else{
      if(typeof input!=='string'||input.length>26000)return fail('invalid');
      try { data=JSON.parse(input); }catch{return fail('invalid');}
      if(data?.token!==view.token||!Number.isSafeInteger(data.revision))return fail('changed');
    }
    view.pending={operation,data,id:runId};
    return commit({awaitEditor:runId});
  }
  if(operation==='register'){
    const {viewId,token,format,revision,label,text}=input;
    if(!valid(viewId,64)||!valid(token,64)||!['docx','xlsx','pptx'].includes(format)||
      !Number.isSafeInteger(revision)||revision<1||!valid(label,100)||!valid(text,2048))return fail('invalid');
    const index=views.findIndex(v=>v.viewId===viewId);
    if(index<0 && views.length>=2)return fail('busy');
    const previous=views[index];
    const same=previous?.token===token && previous.revision===revision && previous.label===label && previous.text===text;
    const view={viewId,token,format,revision,label,text,canUndo:input.canUndo===true,until:now+15000,consumed:same && previous.consumed,pending:same?previous.pending:null};
    views[index<0?views.length:index]=view;
    if(views.length!==1)for(const v of views)v.pending=null;
    return commit(views.length===1);
  }
  if(views.length!==1)return fail('select_one_document');
  const view=views[0];
  const {token,format,revision,label,text}=view;
  if(operation==='take'){
    if(input.viewId!==view.viewId || input.token!==token || input.revision!==revision)return fail('changed');
    // Consume before delivery. A lost reply must never replay a save or edit.
    view.until=now+15000;
    const pending=view.pending;
    if(pending){ view.pending=null; view.consumed=true; }
    return commit(pending);
  }
  if(view.consumed||view.pending)return fail('busy');
  if(operation==='active_document')return {output:{token,format,revision,resourceId:view.viewId}};
  if(operation==='selection')return {output:{token,revision,label,text}};
  if(operation==='selection_stats')return {output:{token,revision,label,format,characters:Array.from(text).length,canUndo:!!view.canUndo}};
  let data;
  try {data=JSON.parse(input)} catch {return fail('invalid')}
  if(data?.token!==token||data.revision!==revision)return fail('changed');
  const size=Object.keys(data).length;
  if(operation==='undo_edit' && size===2 && view.canUndo){
    view.pending={operation,token,revision};
    return commit({queued:true});
  }
  let next;
  if(operation==='find_selection' || operation==='replace_text'){
    if(!valid(data.query,2048))return fail('invalid');
    const pieces=text.split(data.query);
    const count=pieces.length-1;
    if(operation==='find_selection')return size===3?{output:{count,token,revision}}:fail('invalid');
    if(!count)return fail('not_found');
    if(size!==4 || !(data.text==='' || valid(data.text,2048)) || text.length+count*(data.text.length-data.query.length)>2048)return fail('invalid');
    next=pieces.join(data.text);
  }else if(size===3 && valid(data.text,2048)){
    if(operation==='append_text')next=text+data.text;
    if(operation==='edit_selection')next=data.text;
  }
  if(valid(next,2048)){
    view.pending={operation:'edit_selection',token,revision,text:next};
    return commit({queued:true});
  }
  if(operation==='save_copy' && Object.keys(data).length===2){
    view.pending={operation,token,revision};
    return commit({queued:true,requiresUser:true});
  }
  return fail('invalid');
}
