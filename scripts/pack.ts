/** @module office/build/pack — remove this adapter when the pinned SDK accepts skills. */
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { unzipSync, zipSync } from 'fflate';
import { previewFormats } from '../package.json';
import { validateOffice } from './validate.js';

// Keep the SDK's suite, worker and asset checks, without rewriting source manifests.
const stage = mkdtempSync('dist/office-pack-');
try {
  copyFileSync('package.json', `${stage}/package.json`);
  cpSync('dist/.mentalok-suite', `${stage}/dist/.mentalok-suite`, { recursive: true });
  const manifests: Record<string, Uint8Array> = {};
  for (const id of Object.keys(previewFormats)) {
    const slug = id.slice('mentalok.'.length);
    const path = `${slug}/mentalok.json`;
    const bytes = readFileSync(path);
    const { skills, ...base } = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    manifests[path] = bytes;
    mkdirSync(`${stage}/${slug}`);
    writeFileSync(`${stage}/${path}`, JSON.stringify(base));
    copyFileSync(`${slug}/icon.png`, `${stage}/${slug}/icon.png`);
  }
  const result = Bun.spawnSync(['node', resolve('node_modules/@mentalok.io/app-sdk/pack.js')], { cwd: stage, stderr: 'inherit' });
  if (result.exitCode !== 0) throw Error('Office SDK packaging failed');
  const archive = `${stage}/dist/app.mentalokapp`;
  const files = unzipSync(readFileSync(archive));
  writeFileSync(archive, zipSync({ ...files, ...manifests }, { mtime: new Date(2000, 0, 1) }));
  validateOffice(archive);
  renameSync(archive, 'dist/app.mentalokapp');
} finally {
  rmSync(stage, { recursive: true, force: true });
}
