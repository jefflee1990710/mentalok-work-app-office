/** @module office/build/probe — inspect the build graph without writing installable apps. */
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('../', import.meta.url));

export async function probeLayout() {
  const entries = readdirSync(root, { withFileTypes: true })
    .filter(dir => dir.isDirectory() && !/^(?:\.|node_modules$|dist$|shared$)/.test(dir.name))
    .map(dir => dir.name).filter(slug => readdirSync(resolve(root, slug)).includes('mentalok.json'));
  const result = await build({
    root, configFile: false, publicDir: false, logLevel: 'silent', envFile: false,
    build: {
      write: false, minify: false,
      rolldownOptions: {
        input: Object.fromEntries(entries.map(slug => [slug, resolve(root, slug, 'src/index.ts')])),
        preserveEntrySignatures: 'strict',
        output: {
          entryFileNames: '[name]/dist/entry.js', chunkFileNames: 'shared/assets/[name]-[hash].js',
          assetFileNames: 'shared/assets/[name]-[hash][extname]',
        },
      },
    },
  });
  if (Array.isArray(result) || !('output' in result)) throw Error('OFFICE_BUILD_OUTPUT');
  const files = new Map<string, string>();
  // All three launchers use the same editor chrome.
  let styles = '';
  for (const asset of result.output) {
    if (asset.type !== 'asset') continue;
    if (!asset.fileName.endsWith('.css')) throw Error('OFFICE_UNEXPECTED_ASSET');
    files.set(asset.fileName, typeof asset.source === 'string' ? asset.source : new TextDecoder().decode(asset.source));
    styles += `<link rel="stylesheet" href="/${asset.fileName}">`;
  }
  for (const chunk of result.output) {
    if (chunk.type !== 'chunk') continue;
    files.set(chunk.fileName, chunk.code);
    if (!chunk.isEntry) continue;
    const slug = chunk.name;
    const { name } = JSON.parse(readFileSync(resolve(root, slug, 'mentalok.json'), 'utf8'));
    const preload = chunk.imports.map(path => `<link rel="modulepreload" href="/${path}">`).join('');
    files.set(`${slug}/dist/index.html`, `<!doctype html><meta charset="utf-8"><title>${name}</title>${styles}${preload}<script type="module" src="./entry.js"></script>`);
  }
  return files;
}

if (import.meta.main) console.log([...(await probeLayout()).keys()].sort().join('\n'));
