/** @module tests/standalone — exercise the real loopback service without an external server. */
import { expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startOffice } from '../runtime/standalone.js';
import { blank, sample } from '../runtime/samples.js';
import { unzipSync, strFromU8 } from 'fflate';

test('icon launches use empty OOXML documents, not smoke fixtures', async()=>{
  const xml=async (ext:'docx'|'xlsx'|'pptx',path:string)=>strFromU8(unzipSync(await blank(ext))[path]!);
  expect(await xml('docx','word/document.xml')).not.toMatch(/<w:t[ >]/);
  expect(await xml('xlsx','xl/worksheets/sheet1.xml')).not.toMatch(/<c[ >]/);
  expect(await xml('pptx','ppt/slides/slide1.xml')).not.toContain('<a:t>');
});
import { webFiles } from '../scripts/build-standalone.js';

test('host-only output cannot be packaged as a standalone suite',()=>{
  const root=mkdtempSync(join(tmpdir(),'office-assets-'));
  try {
    expect(()=>webFiles(root)).toThrow('Missing COWASM asset');
    for(const file of ['cool.html','online.js','online.wasm','soffice.data','soffice.data.js.metadata']) writeFileSync(join(root,file),'invalid');
    expect(()=>webFiles(root)).toThrow('Invalid COWASM binary');
  } finally { rmSync(root,{recursive:true,force:true}); }
});

for (const ext of ['docx','xlsx','pptx'] as const) test(`local ${ext} opens one authorized document and acknowledges saves`, async()=>{
  const root=mkdtempSync(join(tmpdir(),'office-runtime-'));
  const input=await sample(ext);
  let saved:Uint8Array|undefined;
  try {
    writeFileSync(join(root,'cool.html'),'<head><script src="online.js"></script></head>');
    writeFileSync(join(root,'online.js'),'var createOnlineModule = () => {};');
    const app=startOffice(root,0,ext,input,async bytes=>{ saved=bytes; });
    try {
      const url=new URL(app.path,app.server.url);
      expect(url.searchParams.get('startreadonly')).toBe('false');
      const file=new URL('work.'+ext,url);
      const html=await fetch(url);
      expect(html.headers.get('Cross-Origin-Embedder-Policy')).toBe('require-corp');
      const bridge=(await html.text()).split('<script>')[1]!.split('</script>')[0]!;
      expect(bridge).toContain('collabSaveToServer');
      // Emscripten installs its exports on the original global Module object.
      const options={arguments:['local','example']};
      const launch=new Function('createOnlineModule','location','globalThis',`${bridge};return createOnlineModule;`);
      const docType=({docx:'text',xlsx:'spreadsheet',pptx:'presentation'} as const)[ext];
      const defaults={ShowSidebar:'true',other:'unchanged'};
      const page=Object.assign(new EventTarget(),{enableOnboardingTour:true,uiDefaults:{[docType]:defaults}});
      expect(launch((value:unknown)=>value,url,page)(options)).toBe(options);
      page.dispatchEvent(new Event('DOMContentLoaded'));
      expect(page.enableOnboardingTour).toBe(false);
      expect(page.uiDefaults[docType]).toEqual({ShowSidebar:'false',other:'unchanged'});
      page.uiDefaults[docType]!.ShowSidebar='true';
      page.dispatchEvent(new Event('DOMContentLoaded'));
      expect(page.uiDefaults[docType]!.ShowSidebar).toBe('true');
      expect(options.arguments).toEqual(['collab',file.href]);
      expect((await fetch(new URL('/work.'+ext,url))).status).toBe(404);
      expect((await fetch(new URL('online.js',url))).status).toBe(200);
      expect(Buffer.from(await (await fetch(file)).arrayBuffer()).equals(Buffer.from(input))).toBe(true);
      const put=(origin:string,body:Buffer)=>fetch(file,{method:'PUT',headers:{origin},body:new Uint8Array(body)});
      expect((await put('https://example.org',Buffer.from(input))).status).toBe(403);
      expect((await put(url.origin,Buffer.from('bad'))).status).toBe(400);
      expect(saved).toBeUndefined();
      expect((await put(url.origin,Buffer.from(input))).status).toBe(204);
      expect(Buffer.from(saved!).equals(Buffer.from(input))).toBe(true);
    } finally { app.server.stop(true); }
  } finally { rmSync(root,{recursive:true,force:true}); }
});
