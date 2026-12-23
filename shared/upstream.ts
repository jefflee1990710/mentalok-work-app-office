/** @module office/build/upstream — read-only inspection, never run a checkout or its build scripts. */
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';

export const revision = 'd373789284d6d980f7bdbe7ad636e9fffeb2d973';
// Raw SHA-256 of the integration surfaces in CollaboraOnline/online.mirror at revision.
const pins = {
  'browser/src/main.js': 'fbd796d91a5c862d098f626f7195b5e5b69a9ff56c75f4a6ba74cafb53f73410',
  'browser/Makefile.am': '420d6dddc42b6a1dc98cdd8fd3e4262408c19074a029c3c3d47060aee0b814be',
  'wasm/Makefile.am': '4a3d862b8bb0655f220530ac3f44b0098984717552184477bbcb15131bb5e233',
  'wasm/wasmapp.cpp': '95d863eb0b5de7c04211a2f97fdf3a660da777d9a7f65a1f8df74ecaf93e0338',
};
const required = ['cool.html', 'online.js', 'online.wasm', 'soffice.data', 'soffice.data.js.metadata'];

export function inspectUpstream(checkout: string) {
  const root = realpathSync(checkout);
  function regular(path: string) {
    const file = resolve(root, path);
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size || realpathSync(file) !== file) throw Error(`OFFICE_UPSTREAM: ${path}`);
    return file;
  }
  for (const [path, digest] of Object.entries(pins)) {
    const file = regular(path);
    if (lstatSync(file).size > 1024 * 1024 || createHash('sha256').update(readFileSync(file)).digest('hex') !== digest) {
      throw Error(`OFFICE_UPSTREAM: ${path} does not match ${revision}`);
    }
  }
  for (const path of ['COPYING', 'browser/LICENSE', 'browser/branding/LICENSE', ...required.map(name => `browser/dist/${name}`)]) regular(path);
  let files = 0, expandedBytes = 0;
  function measure(dir: string) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = resolve(dir, entry.name);
      if (entry.isDirectory()) measure(path);
      else {
        if (!entry.isFile()) throw Error('OFFICE_UPSTREAM: non-regular asset');
        expandedBytes += lstatSync(path).size;
        if (++files > 4096 || expandedBytes > 128 * 1024 * 1024) throw Error('OFFICE_UPSTREAM: browser/dist exceeds Work package limits');
      }
    }
  }
  measure(resolve(root, 'browser/dist'));
  return { referenceRevision: revision, files, expandedBytes, distributable: false };
}

if (import.meta.main) {
  if (!process.argv[2]) throw Error('Usage: bun run inspect:upstream /absolute/path/to/online.mirror');
  console.log(inspectUpstream(process.argv[2]));
}
