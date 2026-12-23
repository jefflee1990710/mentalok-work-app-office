/** @module tests/collabora-build — exercise the installer offline with a tiny archive. */
import { expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const script = await Bun.file(new URL('../shared/build-collabora.sh', import.meta.url)).text();

test('install only the verified prebuilt runtime and reject damaged caches', async () => {
  expect(script).toContain('COOL-Wasm-Nightly');
  const cwd=mkdtempSync(join(tmpdir(),'office-install-'));
  try {
    const wasm=join(cwd,'wasm');
    mkdirSync(wasm);
    for(const name of ['cool.html','online.js','online.wasm','soffice.data','soffice.data.js.metadata','online.wasm.debug.wasm','online.wasm.debug.wasm.dwp']) writeFileSync(join(wasm,name),'fixture');
    const archive=join(cwd,'fixture.tar');
    execFileSync('tar',['-cf',archive,'wasm'],{cwd});
    const hash=createHash('sha256').update(readFileSync(archive)).digest('hex');
    const installer=join(cwd,'build-collabora.sh');
    writeFileSync(installer,script.replace(/^sha256=[a-f0-9]{64}$/m,`sha256=${hash}`));
    writeFileSync(join(cwd,'source.ts'),`if(process.argv[2]!=='--web-assets') process.exit(1);`);
    const install=()=>Bun.spawnSync(['bash',installer],{cwd,env:{...process.env,COLLABORA_ARCHIVE:archive}});
    expect(install().exitCode).toBe(0);
    const root=join(cwd,'collabora/build/prebuilt/wasm');
    expect(readFileSync(join(root,'cool.html'),'utf8')).toBe('fixture');
    expect(await Bun.file(join(root,'online.wasm.debug.wasm')).exists()).toBe(false);
    expect(await Bun.file(join(root,'online.wasm.debug.wasm.dwp')).exists()).toBe(false);
    writeFileSync(archive,'invalid');
    expect(install().exitCode).not.toBe(0);
    expect(readFileSync(join(root,'cool.html'),'utf8')).toBe('fixture');
  } finally { rmSync(cwd,{recursive:true,force:true}); }
});
