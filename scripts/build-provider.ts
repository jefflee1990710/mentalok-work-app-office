/** @module office/build/provider — local Desktop development bundle, never distributed. */
import { resolve } from 'node:path';
import { webFiles } from './build-standalone.js';

const root=resolve('shared/collabora/build/prebuilt/wasm');
webFiles(root);
const build=await Bun.build({entrypoints:['runtime/preview.ts'],target:'bun',outdir:'dist',naming:'provider.mjs',
  define:{OFFICE_WASM_ROOT:JSON.stringify(root)}});
if(!build.success) throw new AggregateError(build.logs);

if (process.argv.includes('--desktop')) {
  const { validateOffice }=await import('./validate.js');
  const { digest,apps }=validateOffice('dist/app.mentalokapp');
  const bundle=resolve('dist/provider.mjs');
  const sha256=new Bun.CryptoHasher('sha256').update(await Bun.file(bundle).arrayBuffer()).digest('hex');
  const pin={digest,bundle,sha256,members:apps.map(app=>app.id),allowCopies:true};
  const cwd=process.env.MENTALOK_DESKTOP_ROOT;
  if (!cwd) throw Error('Set MENTALOK_DESKTOP_ROOT to the local Mentalok Work checkout');
  const child=Bun.spawn([process.execPath,'run','dev:desktop'],{cwd,stdout:'inherit',stderr:'inherit',
    env:{...process.env,MENTALOK_RUNTIME_PROVIDERS:JSON.stringify({[digest]:pin})}});
  process.exit(await child.exited);
}
