/** @module office/build/source — unpack only verified, local Collabora sources. */
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rename } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { once } from 'node:events';
import source from './collabora/sources.json';

async function* chunks() {
  for (let i=0;i<source.parts;i++) {
    yield* createReadStream(resolve(import.meta.dir,`collabora/online.tar.gz.${String(i).padStart(3,'0')}`));
  }
}
export async function verifySource() {
  const hash = createHash('sha256');
  for await (const chunk of chunks()) hash.update(chunk);
  if (hash.digest('hex') !== source.sha256) throw Error('Collabora source archive mismatch');
}

// The nightly references unbundled browser dependencies. Copy static files only.
export async function installWebDependencies(stage:string) {
  const { execFileSync } = await import('node:child_process');
  const { copyFile, readFile } = await import('node:fs/promises');
  const { dirname } = await import('node:path');
  const root=resolve(stage,'wasm');
  const html=await readFile(resolve(root,'cool.html'),'utf8');
  const packages=['hammerjs-2.0.8','dompurify-3.5.1','jquery-3.5.1','jquery-ui-1.13.2','smartmenus-1.0.0','fzstd-0.1.0','marked-15.0.6','gl-matrix-3.4.4'];
  // Missing native dialog definitions abort the nightly's Writer and Calc workers.
  const dialogs=['svx/uiconfig/ui/notebookbarshapeline.ui','svx/uiconfig/ui/notebookbarpictureline.ui',
    'svx/uiconfig/ui/themeselectorpanel.ui','sc/uiconfig/scalc/ui/sheetviewbox.ui',
    'starmath/uiconfig/smath/ui/notebookbarelements_math.ui'];
  await verifySource();
  const tar=spawn('tar',['-xzf','-','-C',stage,'./browser/css','./browser/js','./browser/introdocs/introdocs.js',...packages.map(pkg=>`./browser/node_shrinkpack/${pkg}.tar`),...dialogs.map(file=>`./engine/${file}`)],{stdio:['pipe','ignore','inherit']});
  const [[code]]=await Promise.all([once(tar,'close'),pipeline(chunks(),tar.stdin)]);
  if(code!==0) throw Error('Missing browser dependencies');
  const { appendFile, writeFile } = await import('node:fs/promises');
  const data=resolve(root,'soffice.data');
  const metadata=data+'.js.metadata';
  const index=await Bun.file(metadata).json();
  if(Bun.file(data).size!==index.remote_package_size) throw Error('Invalid COWASM data size');
  for(const file of dialogs) {
    const bytes=await readFile(resolve(stage,'engine',file));
    const path=file.replace('svx/uiconfig/','svx/').replace(/^[^/]+\/uiconfig\//,'modules/');
    const start=index.remote_package_size;
    await appendFile(data,bytes);
    index.remote_package_size+=bytes.length;
    index.files.push({filename:`/instdir/share/config/soffice.cfg/${path}`,start,end:index.remote_package_size});
  }
  await writeFile(metadata,JSON.stringify(index));
  const loader=resolve(root,'online.js');
  const js=await readFile(loader,'utf8');
  const marker=`Module['FS_createPath']("/"`;
  if(!js.includes(marker)) throw Error('Unknown COWASM filesystem loader');
  await writeFile(loader,js.replace(marker,`Module['FS_createPath']('/', 'instdir/share/config/soffice.cfg/modules/smath/ui', true, true);\n${marker}`));
  for(const pkg of packages) {
    const dest=resolve(stage,pkg.replace(/-\d.*$/,''));
    await mkdir(dest);
    execFileSync('tar',['-xf',resolve(stage,`browser/node_shrinkpack/${pkg}.tar`),'-C',dest,'--strip-components=1']);
  }
  for(const [,name] of html.matchAll(/(?:src|href)="([\w./-]+\.(?:css|js))"/g)) {
    if(name.includes('..') || name.startsWith('/') || name.startsWith('branding.') || await Bun.file(resolve(root,name)).exists()) continue;
    const src=name.startsWith('node_modules/') ? name.slice(13) : name==='sm-simple.css' ? 'smartmenus/dist/css/sm-simple/sm-simple.css' : name.includes('/') ? `browser/${name}` : `browser/${name.split('.').pop()}/${name}`;
    await mkdir(dirname(resolve(root,name)),{recursive:true});
    await copyFile(resolve(stage,src),resolve(root,name));
  }
}

if (import.meta.main && process.argv[2]==='--web-assets') {
  await installWebDependencies(process.argv[3]!);
} else if (import.meta.main) {
  await verifySource();
  const target = resolve(import.meta.dir,'collabora/build/online');
  await mkdir(resolve(import.meta.dir,'collabora/build'),{recursive:true});
  // Never overwrite an edited or partially built checkout.
  await mkdir(target);
  const tar = spawn('tar',['-xzf','-','-C',target],{stdio:['pipe','ignore','inherit']});
  const [[code]] = await Promise.all([once(tar,'close'),pipeline(chunks(),tar.stdin)]);
  if (code !== 0) throw Error('Collabora source extraction failed');
  // macOS bsdtar decomposes the Unicode filename of a Calc test fixture.
  if (process.platform === 'darwin') {
    const dir = resolve(target,'engine/sc/qa/unit/data/gnumeric');
    for (const name of await readdir(dir)) {
      if (name !== name.normalize()) await rename(resolve(dir,name),resolve(dir,name.normalize()));
    }
  }
  console.log(target);
}
