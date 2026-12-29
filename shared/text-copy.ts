/** @module office/text-copy — change only existing OOXML literals, never interpret formulas. */
import {DOMParser,XMLSerializer,type Element} from '@xmldom/xmldom';
import {unzipSync,zipSync,strToU8} from 'fflate';
import {chatTargets,type Target} from './chat-targets.js';
import {checkCopy} from './documents.js';

export type Format='docx'|'xlsx'|'pptx';
const paths={docx:/^word\/document\.xml$/,xlsx:/^xl\/worksheets\/sheet(\d+)\.xml$/,pptx:/^ppt\/slides\/slide(\d+)\.xml$/};
const literal=(s:string)=>s.length>0 && s.length<=2048 && !/[\x00-\x1f\uD800-\uDFFF\uFFFE\uFFFF]/u.test(s);
const number=(s:string)=>/^-?\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(s) && Number.isFinite(Number(s));

export function textCopy(format:Format,input:Uint8Array){
  checkCopy(input);
  const seen=new Set<string>();
  let budget=32*1024*1024;
  const files=unzipSync(input,{filter({name,originalSize,size}){
    const key=name.toLowerCase();
    if(seen.size>=2048 || seen.has(key) || /[\\:\0]|^\/|(?:^|\/)\.{1,2}(?:\/|$)|^__proto__$|vbaproject\.bin$/i.test(name) ||
      (budget-=Math.max(originalSize,size))<0)throw Error('OFFICE_FORMAT');
    seen.add(key);
    return true;
  }});
  const parse=(path:string)=>{
    const bytes=files[path];
    if(bytes.length>2*1024*1024)throw Error('OFFICE_SIZE');
    const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
    if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('OFFICE_FORMAT');
    return new DOMParser({onError(){throw Error('OFFICE_FORMAT')}}).parseFromString(xml,'application/xml');
  };
  const strings=format==='xlsx' && files['xl/sharedStrings.xml'] ? Array.from(parse('xl/sharedStrings.xml').getElementsByTagName('si')) : [];
  const items:{label:string;text:string;replace(value:string):void}[]=[];
  const targets:Target[]=[];
  const dirty=new Map<string,ReturnType<typeof parse>>();
  for(const path of Object.keys(files).sort()){
    const match=paths[format].exec(path);
    if(!match)continue;
    const doc=parse(path);
    const scopes=chatTargets(format,doc,match[1],strings);
    if(targets.length+scopes.length>10000)throw Error('OFFICE_SIZE');
    targets.push(...scopes);
    const nodes=doc.getElementsByTagName(format==='docx'?'w:t':format==='pptx'?'a:t':'c');
    let index=0;
    for(const node of Array.from(nodes)){
      if(items.length>=5000)throw Error('OFFICE_SIZE');
      let target:Element=node;
      let label=`${match[1]??1} · ${++index}`;
      let numeric=false,shared=false;
      if(format==='xlsx'){
        const ref=node.getAttribute('r');
        if(!ref || !/^[A-Z]{1,3}\d{1,7}$/.test(ref) || node.getElementsByTagName('f').length)continue;
        const type=node.getAttribute('t')||'n';
        numeric=type==='n'; shared=type==='s';
        if(!numeric && !shared && type!=='inlineStr')continue;
        const values=node.getElementsByTagName(type==='inlineStr'?'t':'v');
        if(values.length!==1)continue;
        target=values[0];
        if(shared){
          const entry=strings[Number(target.textContent)];
          if(!entry || entry.getElementsByTagName('t').length!==1)continue;
          target=entry.getElementsByTagName('t')[0];
        }
        label=`${match[1]} · ${ref}`;
      }
      const text=target.textContent??'';
      if(!literal(text) || (numeric&&!number(text)))continue;
      items.push({label,text,replace(value){
        if(!literal(value) || (numeric&&!number(value)))throw Error('OFFICE_FORMAT');
        // Materialize a private inline string instead of changing every referring cell.
        if(shared){
          node.setAttribute('t','inlineStr');
          const inline=doc.createElementNS(node.namespaceURI,'is');
          target=doc.createElementNS(node.namespaceURI,'t');
          inline.appendChild(target);
          node.replaceChild(inline,node.getElementsByTagName('v')[0]);
          shared=false;
        }
        if(!numeric)target.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
        target.textContent=value;
        this.text=value;
        dirty.set(path,doc);
      }});
    }
  }
  if(!items.length && !(format==='xlsx' && targets.length))throw Error('OFFICE_FORMAT');
  return {items,targets,exportCopy(){
    for(const [path,doc] of dirty)files[path]=strToU8(new XMLSerializer().serializeToString(doc));
    const bytes=zipSync(files);
    checkCopy(bytes);
    return bytes;
  }};
}
