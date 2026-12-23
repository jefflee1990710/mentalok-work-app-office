/** @module office/runtime/samples — synthetic documents for the non-saving preview. */
import { Document, Packer, Paragraph } from 'docx';
import { utils, write } from '@e965/xlsx';
import PptxGenJS from 'pptxgenjs';

export async function blank(ext:'docx'|'xlsx'|'pptx') {
  if (ext === 'docx') return Packer.toBuffer(new Document({sections:[{children:[new Paragraph({})]}]}));
  if (ext === 'xlsx') {
    const book = utils.book_new();
    utils.book_append_sheet(book,utils.aoa_to_sheet([]),'Sheet1');
    return new Uint8Array(write(book,{bookType:'xlsx',type:'buffer'}));
  }
  const slides = new PptxGenJS();
  slides.addSlide();
  return new Uint8Array(await slides.write({outputType:'arraybuffer'}) as ArrayBuffer);
}

export async function sample(ext:'docx'|'xlsx'|'pptx') {
  if (ext === 'docx') return Packer.toBuffer(new Document({ sections:[{ children:[new Paragraph('Work 文件')] }] }));
  if (ext === 'xlsx') {
    const book = utils.book_new();
    utils.book_append_sheet(book, utils.aoa_to_sheet([[1, 2, { t:'n', f:'SUM(A1:B1)', v:3 }]]), 'Smoke');
    return new Uint8Array(write(book, { bookType:'xlsx', type:'buffer' }));
  }
  const slides = new PptxGenJS();
  slides.addSlide().addText('Work Slides', { x:1, y:1, w:5, h:1 });
  return new Uint8Array(await slides.write({ outputType:'arraybuffer' }) as ArrayBuffer);
}
