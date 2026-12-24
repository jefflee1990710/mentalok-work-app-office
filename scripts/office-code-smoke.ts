/** @module office/code-smoke — opt-in, synthetic documents only; no host mounts. */
import { CFB, read } from '@e965/xlsx';
import { editorFrame, previewDocument, useLocalWasm } from '../runtime/preview.js';

const build=await Bun.build({entrypoints:[join(import.meta.dir,'office-panel-smoke.ts')],target:'node',format:'cjs',external:['electron']});
if (!build.success) throw new AggregateError(build.logs);
const panel=build.outputs[0]!;
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strict as assert } from 'node:assert';

import { startOffice } from '../runtime/standalone.js';
import { wasmRoot } from './build-standalone.js';
import { sample } from '../runtime/samples.js';

async function exerciseStandalone(ext:'docx'|'xlsx'|'pptx') {
  let saved:Uint8Array | undefined;
  const {server,path}=startOffice(wasmRoot,0,ext,await sample(ext),async bytes=>{ saved=bytes; });
  try {
    await exercise(ext,`http://127.0.0.1:${server.port}${path}`);
    assert.ok(saved,`${ext}: no saved copy`);
    return saved;
  } finally { server.stop(true); }
}

async function exercise(ext:string, editor:string, source?:string, token?:string) {
  const root = mkdtempSync(join(tmpdir(),'office-panel-'));
  try {
    const entry=join(root,'panel.cjs');
    await Bun.write(entry,panel);
    const child = Bun.spawn([require('electron'), `--user-data-dir=${root}/profile`, entry], {
      stdin:'pipe', stdout:'inherit', stderr:'inherit', timeout:45000,
    });
    child.stdin.write(JSON.stringify({ ext, port:Number(new URL(editor).port), frame:source && token ? editorFrame(editor,source,token) : {path:new URL(editor).pathname+new URL(editor).search} }));
    child.stdin.end();
    assert.equal(await child.exited, 0);
  } finally { rmSync(root, { recursive:true, force:true }); }
}

for (const ext of ['docx','xlsx','pptx'] as const) {
  // Exercise the development provider's actual format routing without changing the release gate.
  const wasm = process.argv.includes('--standalone') || (process.argv.includes('--development') && useLocalWasm(ext));
  const saved = wasm ? await exerciseStandalone(ext) : await previewDocument(ext, async (editor, source, token, bytes) => {
    const origin = new URL(editor).origin;
    const body = new FormData();
    body.append('data', new Blob([new Uint8Array(bytes)]), `sample.${ext}`);
    const response = await fetch(`${origin}/cool/convert-to/pdf`, { method:'POST', body, redirect:'error', signal:AbortSignal.timeout(30000) });
    const pdf = Buffer.from(await response.arrayBuffer());
    if (!response.ok || !pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) throw new Error(`${ext}: HTTP ${response.status}`);
    console.log(ext, new URL(editor).pathname, pdf.length, 'PDF bytes');
    await exercise(ext, editor, source, token);
  });
  const zip = CFB.read(Buffer.from(saved), { type:'buffer' });
  if (ext === 'docx') {
    const xml = CFB.find(zip, '/word/document.xml');
    assert.ok(xml && Buffer.from(xml.content).toString().includes('MentalokEdited'), 'Missing saved text');
  } else if (ext === 'xlsx') {
    const sheet = read(saved).Sheets.Smoke!;
    assert.equal(sheet.A1.v, 40);
    assert.equal(sheet.C1.f, 'SUM(A1:B1)');
    assert.equal(sheet.C1.v, 42);
  } else assert.ok(CFB.find(zip, '/ppt/slides/slide2.xml'), 'Missing inserted slide');
  console.log(ext, 'edit verified in saved copy');
}
