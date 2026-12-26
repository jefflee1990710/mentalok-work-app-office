/** @module worksheets/delimited — bounded UTF-8 text, never interpreted by Calc. */
import { files, type FileHandle, type Files } from '@mentalok.io/app-sdk/files';
import { checkName } from '../../shared/documents.js';

const limit=8*1024*1024;
export function parseTable(name:string,bytes:Uint8Array) {
  const format=name.toLowerCase().endsWith('.tsv')?'tsv' as const:'csv' as const;
  checkName(name,format);
  if(bytes.length>limit)throw Error('OFFICE_SIZE');
  const bom=bytes[0]===239 && bytes[1]===187 && bytes[2]===191;
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  if(text.includes('\0'))throw Error('TABLE_FORMAT');
  const separator=format==='csv'?',':'\t';
  const rows:string[][]=[];
  let row:string[]=[],i=0,eol='',terminated=false,cells=0;
  // Scan fields, not lines: quotes can contain delimiters, CRLF and doubled quotes.
  do {
    if(++cells>200000 || row.length>=256 || rows.length>=50000)throw Error('OFFICE_SIZE');
    let value='';
    if(text[i]==='"') {
      let start=++i;
      while(true){
        i=text.indexOf('"',start);
        if(i<0)throw Error('TABLE_FORMAT');
        value+=text.slice(start,i++);
        if(text[i]!=='"')break;
        value+='"';start=++i;
      }
    } else {
      const start=i;
      while(i<text.length && text[i]!==separator && text[i]!=='\r' && text[i]!=='\n'){
        if(text[i]==='"')throw Error('TABLE_FORMAT');
        i++;
      }
      value=text.slice(start,i);
    }
    row.push(value);
    if(text[i]===separator){i++;continue;}
    rows.push(row);row=[];
    if(i===text.length)break;
    if(text[i]!=='\r' && text[i]!=='\n')throw Error('TABLE_FORMAT');
    const line=text[i]==='\r' && text[i+1]==='\n'?'\r\n':text[i];
    eol ||= line;i+=line.length;
    if(i===text.length){terminated=true;break;}
  } while(true);
  return {name,format,separator,rows,bom,eol:eol||'\n',terminated};
}
export type Table=ReturnType<typeof parseTable>;

export function encodeTable({rows,bom,separator,eol,terminated}:Table){
  const lines=rows.map(row=>row.map(value=>value.includes(separator)||/^[\ufeff]|["\r\n]/.test(value)
    ?`"${value.replaceAll('"','""')}"`:value).join(separator));
  // A final empty record must not become just a trailing newline.
  if(!terminated && lines.length>1 && !lines.at(-1))lines[lines.length-1]='""';
  const bytes=new TextEncoder().encode((bom?'\ufeff':'')+lines.join(eol)+(terminated?eol:''));
  if(bytes.length>limit)throw Error('OFFICE_SIZE');
  return bytes;
}

// Validate the full exported size before committing an edit to the memory copy.
export function editCell(table:Table,row:number,column:number,value:string){
  const record=table.rows[row];
  if(typeof record?.[column]!=='string' || value.includes('\0') || value.length>=limit)throw Error('TABLE_FORMAT');
  const original=record[column];
  record[column]=value;
  try { encodeTable(table); }
  catch(error){record[column]=original;throw error;}
}

export async function readTable(file:FileHandle,io:Pick<Files,'readStream'>=files){
  const chunks:Uint8Array[]=[];
  let size=0;
  for await(const chunk of io.readStream(file)){
    size+=chunk.length;
    if(size>limit)throw Error('OFFICE_SIZE');
    chunks.push(chunk);
  }
  const data=new Uint8Array(size);
  let offset=0;
  for(const chunk of chunks){data.set(chunk,offset);offset+=chunk.length;}
  return parseTable(file.name,data);
}

export async function saveTable(table:Table,io:Pick<Files,'pickSave'|'writeStream'|'close'>=files){
  const bytes=encodeTable(table);
  const target=await io.pickSave(`copy.${table.format}`);
  if(!target)return false;
  try {
    checkName(target.name,table.format);
    await io.writeStream(target,[bytes]);
    return true;
  } finally { await io.close(target); }
}

// Sorting and filtering only change the view. Edits always target original row indices.
export function viewRows(rows:string[][],query:string,column:number,direction:number){
  const match=query.toLocaleLowerCase();
  const indices=rows.map((_,i)=>i).filter(i=>i>0 && (!match || rows[i].some(s=>s.toLocaleLowerCase().includes(match))));
  if(direction){
    const collator=new Intl.Collator(undefined,{numeric:true});
    indices.sort((a,b)=>direction*collator.compare(rows[a][column]??'',rows[b][column]??''));
  }
  return indices;
}
