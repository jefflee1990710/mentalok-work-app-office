/** @module office/runtime/preview — development only, synthetic documents, no workspace mounts. */
import { execFileSync } from 'node:child_process';
import { Document, Packer, Paragraph } from 'docx';
import { utils, write } from '@e965/xlsx';
import PptxGenJS from 'pptxgenjs';
import { probeOffice, withOfficeCopy } from './local.js';
import type { RuntimePanel } from '@mentalok.io/app-sdk/runtime';
import { checkCopy } from '../shared/documents.js';
import { createInterface } from 'node:readline';
import { previewFormats } from '../package.json';

export function editorFrame(editor:string, source:string, token:string):RuntimePanel {
  const url = new URL(editor);
  if (!/^http:\/\/127\.0\.0\.1:\d+\/browser\/[\w.-]+\/cool\.html$/.test(editor) ||
      !/^http:\/\/(127\.0\.0\.1|192\.168\.5\.2):\d+\/wopi\/files\/[a-f0-9-]{36}$/.test(source)) throw new Error('Invalid local Office session');
  url.searchParams.set('WOPISrc',source);
  return { path:url.pathname + url.search, form:{access_token:token} };
}

const image = 'collabora/code@sha256:f3e417a69164b60ac54e20f5349aef998a56104f46c15685466aadfd43dee6bd';
const docker = (...args:string[]) => execFileSync('docker', ['--context','colima', ...args], { encoding:'utf8', timeout:20000 }).trim();
type Format = 'docx' | 'xlsx' | 'pptx';
export async function sample(ext:Format) {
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

export async function previewDocument(ext:Format, edit:(editor:string, source:string, token:string, bytes:Uint8Array) => Promise<void>, port?:number,
  copy?:{bytes:Uint8Array;save:(bytes:Uint8Array)=>Promise<void>}) {
  const bytes = copy?.bytes ?? await sample(ext);
  return withOfficeCopy(ext, bytes, 8*1024*1024, async (source, token) => {
    // A fresh container pins exactly one WOPI origin (including the ephemeral port).
    const name = `mentalok-office-${crypto.randomUUID()}`;
    try {
      const actions = await probeOffice(port => {
        docker('run', '--name', name, '--pull=never', '--rm', '-d', '-p', `127.0.0.1:${port}:9980`,
          '-e', `aliasgroup1=${new URL(source).origin}`,
          '-e', 'extra_params=--o:ssl.enable=false --o:ssl.termination=false --o:admin_console.enable=false', image);
        return async () => {};
      }, port);
      await edit(actions[ext], source, token, bytes);
    } finally { docker('stop', '-t', '5', name); }
  }, 'colima', copy?.save);
}

if (import.meta.main) {
  const id = process.argv[2]!;
  const ext = previewFormats[id as keyof typeof previewFormats] as string;
  const port = Number(process.argv[3]);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid runtime port');
  if (ext !== 'docx' && ext !== 'xlsx' && ext !== 'pptx') throw Error('Invalid Office format');
  // EOF also closes the container if the parent Electron process exits unexpectedly.
  const closed = new Promise<void>(resolve => {
    process.stdin.once('end', resolve);
    process.once('SIGTERM', resolve);
  });
  const lines = createInterface({input:process.stdin})[Symbol.asyncIterator]();
  const read = async () => {
    const line = await lines.next();
    if (line.done) throw Error('Host closed');
    return line.value;
  };
  const copy = process.argv[4] === 'copy' ? {
    bytes:Buffer.from(await read(),'base64'),
    async save(bytes:Uint8Array) {
      checkCopy(bytes);
      process.stdout.write(Buffer.from(bytes).toString('base64')+'\n');
      if (await read() !== 'ok') throw Error('Save failed');
    },
  } : undefined;
  if (copy) checkCopy(copy.bytes);
  await previewDocument(ext, async (editor, source, token) => {
    process.stdout.write(JSON.stringify(editorFrame(editor,source,token)) + '\n');
    await closed;
  },port,copy);
}
