/** @module office/runtime/preview — development only, synthetic documents, no workspace mounts. */
import { execFileSync } from 'node:child_process';
import { blank, sample } from './samples.js';
import { startOffice } from './standalone.js';

// The host copies this bundle into a temporary directory. Pin the asset root at build time.
declare const OFFICE_WASM_ROOT:string;
export function useLocalWasm(ext:Format) { return Object.values(previewFormats).includes(ext); }
import { probeOffice, withOfficeCopy } from './local.js';
import type { RuntimePanel } from '@mentalok.io/app-sdk/runtime';
import { checkCopy } from '../shared/documents.js';
import { checkDocument } from './document.js';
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
export { sample };

export async function previewDocument(ext:Format, edit:(editor:string, source:string, token:string, bytes:Uint8Array) => Promise<void>, port?:number,
  copy?:{bytes:Uint8Array;save:(bytes:Uint8Array)=>Promise<void>}) {
  const bytes = copy?.bytes ?? await sample(ext);
  checkDocument(ext,bytes);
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
  const existing = process.argv[4] === 'copy';
  const output = existing ? {} : {newName:`document.${ext}`};
  const copy = {
    bytes:existing ? Buffer.from(await read(),'base64') : await blank(ext),
    async save(bytes:Uint8Array) {
      checkCopy(bytes);
      process.stdout.write(Buffer.from(bytes).toString('base64')+'\n');
      if (await read() !== 'ok') throw Error('Save failed');
    },
  };
  if (useLocalWasm(ext) && typeof OFFICE_WASM_ROOT !== 'undefined') {
    const app=startOffice(OFFICE_WASM_ROOT,port,ext,copy.bytes,copy.save);
    process.stdout.write(JSON.stringify({path:app.path,...output}) + '\n');
    try { await closed; } finally { await app.server.stop(true); }
  } else {
    await previewDocument(ext, async (editor, source, token) => {
      process.stdout.write(JSON.stringify({...editorFrame(editor,source,token),...output}) + '\n');
      await closed;
    },port,copy);
  }
}
