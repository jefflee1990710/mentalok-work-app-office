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

if (import.meta.main) {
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
