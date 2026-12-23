/** @module office/build/standalone — compile the offline host; package only a complete COWASM tree. */
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';
import { createWebAssetPaths } from '@mentalok.io/app-sdk/web-manifest';

export const platforms=['darwin-arm64','linux-x64','win32-x64'];
export function webFiles(root:string) {
  const files:Record<string,Uint8Array>=Object.create(null);
  const paths=createWebAssetPaths();
  let expanded=0;
  const names=readdirSync(root,{recursive:true,encoding:'utf8'});
  if(names.length>32767) throw Error('Too many runtime assets');
  for(const name of names.sort()) {
    const path=join(root,name);
    const stat=lstatSync(path);
    if(stat.isDirectory()) continue;
    if(!stat.isFile() || (expanded+=stat.size)>2*1024**3) throw Error('Invalid runtime asset');
    const key='web/'+name.replaceAll('\\','/');
    paths.add(key);
    files[key]=readFileSync(path);
  }
  paths.finish();
  for (const name of ['cool.html','online.js','online.wasm','soffice.data','soffice.data.js.metadata']) {
    if(!files['web/'+name]?.length) throw Error(`Missing COWASM asset: ${name}`);
  }
  if(!WebAssembly.validate(new Uint8Array(files['web/online.wasm']))) throw Error('Invalid COWASM binary');
  return {files,expanded};
}
if(import.meta.main) {
  const web=process.argv.includes('--host-only') ? null : webFiles('shared/collabora/build/online/browser/dist');
  for (const platform of platforms) {
    const entry='office-provider'+(platform.startsWith('win32')?'.exe':'');
    const outfile=`dist/runtime/${platform}/${entry}`;
    execFileSync(process.execPath,['build','--compile',`--target=bun-${platform.replace('win32','windows')}`,'runtime/standalone.ts','--outfile',outfile],{stdio:'inherit'});
    if(!web) continue;
    const binary=readFileSync(outfile);
    if(web.expanded+binary.length>2*1024**3) throw Error('Expanded runtime too large');
    const archive=zipSync({...web.files,[entry]:binary},{mtime:new Date(2000,0,1)});
    if(archive.length>512*1024**2) throw Error('Compressed runtime too large');
    writeFileSync(`dist/office-${platform}.zip`,archive);
  }
}
