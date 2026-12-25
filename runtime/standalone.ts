/** @module office/runtime/standalone — one bundled COWASM instance, one authorized copy. */
import { dirname, join, sep } from 'node:path';
import { readFileSync, realpathSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { previewFormats } from '../package.json';
import { checkCopy } from '../shared/documents.js';
import { blank } from './samples.js';
import { checkDocument } from './document.js';

type Format = 'docx'|'xlsx'|'pptx';
export function startOffice(root:string,port:number,format:Format,input:Uint8Array,save?:(bytes:Uint8Array)=>Promise<void>) {
  checkDocument(format,input);
  const base = `/${crypto.randomUUID()}/`;
  const name = `work.${format}`;
  // Opt out of the WASM viewer default without overriding document locks.
  const path = `${base}cool.html?file_path=${name}&startreadonly=false`;
  // The upstream local mode does not populate tempFile, so it cannot return saved bytes.
  const bridge = `<script>
    // Collabora reads string defaults per document type. Keep the sidebar toggle available.
    globalThis.addEventListener('DOMContentLoaded', () => {
      globalThis.enableOnboardingTour = false;
      const type = '${({docx:'text',xlsx:'spreadsheet',pptx:'presentation'})[format]}';
      const defaults = globalThis.uiDefaults ??= {};
      defaults[type] = {...defaults[type], ShowSidebar:'false'};
    }, {once:true});
    const loadOffice = createOnlineModule;
    globalThis.collabFilename = '${name}';
    let pending = Promise.resolve();
    globalThis.collabSaveToServer = bytes => {
      pending = pending.then(async () => {
        const result = await fetch('${base}${name}', {method:'PUT',body:bytes});
        if (!result.ok) throw Error('Save failed');
      }).catch(() => { const error=document.createElement('div'); error.role='alert';
        error.style='position:fixed;top:0;left:0;z-index:2147483647;background:white;color:darkred';
        error.textContent='未能儲存副本，請勿關閉文件。'; document.body.append(error); });
    };
    // Keep the same Module object so the page sees Emscripten's native exports.
    createOnlineModule = options => {
      options.arguments = ['collab',location.origin+'${base}${name}'];
      return loadOffice(options);
    };
  </script>`;
  const html = readFileSync(join(root,'cool.html'),'utf8');
  const marker = /<script\b[^>]*src=["'](?:\.\/)?online\.js["'][^>]*><\/script>/i;
  if (!marker.test(html)) throw Error('Missing COWASM loader');
  const page=html.replace(marker,match=>match+bridge);
  const headers={'Cross-Origin-Opener-Policy':'same-origin','Cross-Origin-Embedder-Policy':'require-corp',
    'Cross-Origin-Resource-Policy':'same-origin','Referrer-Policy':'no-referrer','Cache-Control':'no-store',
    'Content-Security-Policy':"default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"};
  let saving=false;
  const server=Bun.serve({hostname:'127.0.0.1',port,maxRequestBodySize:8*1024*1024,async fetch(request,service) {
    const url=new URL(request.url);
    if (request.headers.get('host')!==`127.0.0.1:${service.port}` || !url.pathname.startsWith(base)) return new Response(null,{status:404});
    const file=url.pathname.slice(base.length);
    if (request.method==='PUT' && file===name) {
      if (request.headers.get('origin')!==url.origin) return new Response(null,{status:403});
      if (!save) return new Response(null,{status:204}); // Sample edits are intentionally discarded.
      if (saving) return new Response(null,{status:409});
      saving=true;
      try {
        const bytes=new Uint8Array(await request.arrayBuffer());
        try { checkCopy(bytes); } catch { return new Response(null,{status:400}); }
        await save(bytes);
        return new Response(null,{status:204});
      } catch { return new Response(null,{status:500}); }
      finally { saving=false; }
    }
    if(request.method!=='GET') return new Response(null,{status:405});
    if(file===name) return new Response(new Uint8Array(input),{headers});
    if(file==='cool.html') return new Response(page,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
    try {
      const asset=realpathSync(join(root,decodeURIComponent(file)));
      if(asset.startsWith(realpathSync(root)+sep) && (await Bun.file(asset).stat()).isFile()) return new Response(Bun.file(asset),{headers});
    } catch { /* Unknown resource. */ }
    return new Response(null,{status:404});
  }});
  return {path,server};
}

if(import.meta.main) {
  const [id,rawPort,mode]=process.argv.slice(2);
  const ext=previewFormats[id as keyof typeof previewFormats];
  const port=Number(rawPort);
  if((ext!=='docx' && ext!=='xlsx' && ext!=='pptx') || !Number.isInteger(port) || port<1024 || port>65535 || (mode && mode!=='copy')) throw Error('Invalid launch');
  const lines=createInterface({input:process.stdin});
  const stream=lines[Symbol.asyncIterator]();
  lines.once('close',()=>process.exit(0));
  const input=mode ? Buffer.from((await stream.next()).value ?? '','base64') : await blank(ext);
  const app=startOffice(join(dirname(process.execPath),'web'),port,ext,input,async bytes=>{
    process.stdout.write(Buffer.from(bytes).toString('base64')+'\n');
    if ((await stream.next()).value!=='ok') throw Error('Save failed');
  });
  process.stdout.write(JSON.stringify({path:app.path,newName:mode ? undefined : `document.${ext}`})+'\n');
}
