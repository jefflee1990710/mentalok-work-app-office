/** @module tests/chat */
import {test,expect} from 'bun:test';
import {zipSync,strToU8} from 'fflate';
import {textCopy} from '../shared/text-copy.js';

import * as chat from '../shared/chat-targets.js';

test('draft only, with explicit focus and a resource instead of content when unselected',()=>{
  expect(chat.draft?.('book','view',false)).toEqual({focus:false,context:[{type:'resource',resourceId:'view',title:'book'}]});
  expect(chat.draft('book','view',true,{range:'AA2',text:'pending'})).toEqual({focus:true,context:[{type:'selection',resourceId:'view',title:'book',range:'AA2',text:'pending'}]});
  expect(chat.cellRef(1,26)).toBe('AA2');
  expect(()=>chat.draft('book','view',true,{range:'B1',text:' '})).toThrow();
});

const copy=(format:'docx'|'xlsx'|'pptx',path:string,xml:string)=>textCopy(format,zipSync({[path]:strToU8(xml)}));
test('paragraph and table snapshots follow unsaved edits without adjacent content',()=>{
  const doc=copy('docx','word/document.xml','<w:body xmlns:w="w"><w:p><w:t>a</w:t><w:t>b</w:t></w:p><w:tbl><w:tr><w:tc><w:p><w:t>c</w:t></w:p></w:tc><w:tc><w:p><w:t>d</w:t></w:p></w:tc></w:tr></w:tbl></w:body>');
  doc.items[0].replace('NEW');
  expect(doc.targets?.[0]?.read()).toEqual({range:'P1',text:'NEWb'});
  expect(doc.targets.find(t=>t.label==='T1')?.read().text).toBe('c\td');
});
test('sheet ranges include updated values and original formulas, not adjacent cells',()=>{
  const doc=copy('xlsx','xl/worksheets/sheet2.xml','<worksheet><row><c r="A1"><v>1</v></c><c r="B1"><f>A1+1</f><v>2</v></c><c r="C1"><v>999</v></c></row></worksheet>');
  doc.items[0].replace('4');
  expect(doc.targets?.[0]?.read('A1:B1')).toEqual({range:'sheet2!A1:B1',text:'A1: 4\nB1: 2 (=A1+1)'});
  expect(()=>doc.targets[0].read('A1:XFD1048576')).toThrow();
});
test('a formula-only workbook can be referenced without making a formula editable',()=>{
  const doc=copy('xlsx','xl/worksheets/sheet1.xml','<worksheet><row><c r="A1"><f>1+2</f><v>3</v></c></row></worksheet>');
  expect(doc.items).toHaveLength(0);
  expect(doc.targets[0].read('A1').text).toBe('A1: 3 (=1+2)');
});
test('slide and shape snapshots have independent scopes',()=>{
  const doc=copy('pptx','ppt/slides/slide3.xml','<p:sld xmlns:p="p" xmlns:a="a"><p:sp><a:p><a:t>a</a:t></a:p></p:sp><p:sp><a:p><a:t>b</a:t></a:p></p:sp></p:sld>');
  doc.items[1].replace('new');
  expect(doc.targets?.map(t=>t.read())).toEqual([{range:'S3',text:'a\nnew'},{range:'S3.1',text:'a'},{range:'S3.2',text:'new'}]);
});
