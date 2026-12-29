/** @module office/chat-targets — keep live nodes, never snapshots or disk paths. */
import type {Document,Element} from '@xmldom/xmldom';
import type {Format} from './text-copy.js';

export type Snapshot={range:string;text:string};
export function draft(title:string,resourceId:string,focus:boolean,selection?:Snapshot){
  if(selection && !selection.text.trim())throw Error('OFFICE_EMPTY');
  const context=selection?{type:'selection' as const,title,resourceId,...selection}:{type:'resource' as const,title,resourceId};
  return {focus,context:[context]};
}
export type Target={label:string;read(address?:string):Snapshot};
const children=(node:Element|Document,tag:string)=>Array.from(node.getElementsByTagName(tag));
const text=(node:Element,tag:string)=>children(node,tag).map(t=>t.textContent).join('');
const address=(ref:string)=>{
  const match=/^([A-Z]{1,3})([1-9]\d{0,6})$/.exec(ref);
  if(!match)throw Error('OFFICE_RANGE');
  const col=[...match[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0),row=Number(match[2]);
  if(col>16384 || row>1048576)throw Error('OFFICE_RANGE');
  return {col,row};
};
export function cellRef(row:number,column:number){
  let col='';
  for(let n=column+1;n>0;n=Math.floor((n-1)/26))col=String.fromCharCode(65+(n-1)%26)+col;
  return col+(row+1);
}

function sheet(doc:Document,label:string,strings:Element[]):Target{
  const cells=new Map(children(doc,'c').map(c=>[c.getAttribute('r'),c]));
  return {label,read(input=''){
    const range=input.trim().toUpperCase();
    const [first,last=first,extra]=range.split(':');
    const a=address(first),b=address(last);
    if(extra!==undefined || b.row<a.row || b.col<a.col || (b.row-a.row+1)*(b.col-a.col+1)>512)throw Error('OFFICE_RANGE');
    const lines:string[]=[];
    for(let row=a.row;row<=b.row;row++)for(let col=a.col;col<=b.col;col++){
      const ref=cellRef(row-1,col-1),cell=cells.get(ref);
      if(!cell)continue;
      const type=cell.getAttribute('t'),raw=text(cell,'v'),formula=text(cell,'f');
      const value=type==='s'?text(strings[Number(raw)],'t'):type==='inlineStr'?text(cell,'t'):raw;
      // Values are saved results; this literal-only editor never evaluates formulas.
      lines.push(`${ref}: ${value}${formula?' (='+formula+')':''}`);
    }
    if(!lines.length)throw Error('OFFICE_RANGE');
    return {range:`${label}!${range}`,text:lines.join('\n')};
  }};
}

export function chatTargets(format:Format,doc:Document,id:string,strings:Element[]){
  if(format==='xlsx')return [sheet(doc,`sheet${id}`,strings)];
  const targets:Target[]=[];
  const add=(label:string,read:()=>string)=>targets.push({label,read:()=>({range:label,text:read()})});
  if(format==='docx'){
    children(doc,'w:p').forEach((p,i)=>add(`P${i+1}`,()=>text(p,'w:t')));
    children(doc,'w:tbl').forEach((table,i)=>add(`T${i+1}`,()=>children(table,'w:tr').map(row=>
      children(row,'w:tc').map(cell=>children(cell,'w:p').map(p=>text(p,'w:t')).join('\n')).join('\t')).join('\n')));
  }else{
    const slide=`S${id}`;
    const paragraphs=(root:Element|Document)=>children(root,'a:p').map(p=>text(p,'a:t')).join('\n');
    add(slide,()=>paragraphs(doc));
    children(doc,'*').filter(el=>['p:sp','p:graphicFrame'].includes(el.tagName)).forEach((shape,i)=>
      add(`${slide}.${i+1}`,()=>paragraphs(shape)));
  }
  return targets;
}
