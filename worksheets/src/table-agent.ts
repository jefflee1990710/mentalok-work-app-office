/** @module worksheets/table-agent — answer against the open table, never an exported copy. */
import {editCell,type Table} from './delimited.js';

type Draft={row:number;column:number;value:string};
const literal=(v:unknown):v is string=>typeof v==='string' && v.length<=2048 && !/[\0\uD800-\uDFFF]/u.test(v);
const positive=(n:unknown):n is number=>typeof n==='number' && Number.isSafeInteger(n) && n>0;

export function tableAgent(table:Table,draft:()=>Draft|undefined,mark:()=>Promise<void>){
  const {rows,format}=table;
  const columns=rows.reduce((n,row)=>Math.max(n,row.length),0);
  let revision=1,undo:(Draft & {expected:string})|undefined;
  function changed(){revision++;undo=undefined;}
  async function answer(operation:string,input:object,token:string,current:()=>boolean){
    const data=input as Record<string,unknown>;
    const size=Object.keys(data).length;
    const invalid={error:'invalid'},conflict={error:'changed'};
    const meta=()=>({token,revision,format,canUndo:!!undo});
    const pending=draft();
    const get=(r:number,c:number)=>pending && pending.row===r && pending.column===c?pending.value:rows[r]?.[c];
    if(!current())return conflict;
    if(operation==='active_document' && !size)return {...meta(),rows:rows.length,columns,editing:!!pending};
    if(data.token!==token || data.revision!==revision)return conflict;
    if(operation==='find_cells'){
      if(size!==3 || !literal(data.query) || !data.query)return invalid;
      const matches=[];
      for(let r=0;r<rows.length;r++)for(let c=0;c<rows[r].length;c++){
        if(!get(r,c).includes(data.query))continue;
        if(matches.length===50)return {...meta(),matches,truncated:true};
        matches.push({row:r+1,column:c+1});
      }
      return {...meta(),matches,truncated:false};
    }
    if(operation==='read_range'){
      const {row,column,rows:height,columns:width}=data;
      if(size!==6 || !positive(row)||!positive(column)||!positive(height)||!positive(width)||height*width>100 ||
        row+height-1>rows.length || column+width-1>columns)return invalid;
      const values=[];
      let remaining=8192;
      for(let r=row-1;r<row-1+height;r++){
        const line=[];
        for(let c=column-1;c<column-1+width;c++){
          const value=get(r,c)??null;
          remaining-=value?.length??0;
          if(remaining<0)return {error:'range_too_large'};
          line.push(value);
        }
        values.push(line);
      }
      return {...meta(),row,column,values};
    }
    if(pending)return {error:'finish_user_edit'};
    let edit;
    if(operation==='undo_edit' && size===2 && undo)edit=undo;
    else if(operation==='edit_cell' && size===6 && positive(data.row) && positive(data.column) && literal(data.expected) && literal(data.value)){
      edit={row:data.row-1,column:data.column-1,expected:data.expected,value:data.value};
    } else return invalid;
    const {row,column,expected,value}=edit;
    // Permission/dirty marking is asynchronous. Check the exact cell again before committing.
    const matches=()=>current() && revision===data.revision && !draft() && rows[row]?.[column]===expected;
    if(!matches() || expected===value)return conflict;
    await mark();
    if(!matches())return conflict;
    editCell(table,row,column,value);
    changed();
    if(operation==='edit_cell')undo={row,column,expected:value,value:expected};
    return {...meta(),row:row+1,column:column+1,value:rows[row][column]};
  }
  return {answer,changed};
}
