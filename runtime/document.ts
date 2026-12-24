/** @module office/runtime/document — reject mismatched packages before starting a provider. */
import { DOMParser } from '@xmldom/xmldom';
import { unzipSync } from 'fflate';
import { checkCopy } from '../shared/documents.js';
import type { Format } from '../shared/text-copy.js';

const main = {
  docx:['word/document.xml','wordprocessingml.document','document'],
  xlsx:['xl/workbook.xml','spreadsheetml.sheet','workbook'],
  pptx:['ppt/presentation.xml','presentationml.presentation','presentation'],
} as const;

export function checkDocument(format:Format, bytes:Uint8Array) {
  checkCopy(bytes);
  const [path,kind,root]=main[format];
  const types='[Content_Types].xml';
  const seen=new Set<string>();
  let remaining=32*1024*1024;
  try {
    // Inflate only the two identifying XML parts; never follow relationships.
    const parts=unzipSync(bytes,{filter({name,originalSize,size}) {
      const key=name.toLowerCase();
      if(seen.size>=2048 || seen.has(key) || /[\\:\0]|^\/|(?:^|\/)\.{1,2}(?:\/|$)|vbaproject\.bin$/i.test(name) ||
        (remaining-=Math.max(originalSize,size))<0)throw Error();
      seen.add(key);
      return name===types || name===path;
    }});
    const parse=(part:string)=>{
      const xml=new TextDecoder('utf-8',{fatal:true}).decode(parts[part]);
      if(!xml || /<!DOCTYPE|<!ENTITY/i.test(xml))throw Error();
      return new DOMParser({onError(){throw Error();}}).parseFromString(xml,'application/xml');
    };
    const declarations=parse(types).getElementsByTagNameNS('http://schemas.openxmlformats.org/package/2006/content-types','Override');
    if(!Array.from(declarations).some(node=>node.getAttribute('PartName')===`/${path}` &&
      node.getAttribute('ContentType')===`application/vnd.openxmlformats-officedocument.${kind}.main+xml`))throw Error();
    const document=parse(path).documentElement;
    if(document?.localName!==root || document.namespaceURI!==`http://schemas.openxmlformats.org/${kind.split('.')[0]}/2006/main`)throw Error();
  } catch { throw Error('OFFICE_FORMAT'); }
}
