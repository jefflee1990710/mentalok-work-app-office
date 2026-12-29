/** @module office/validate — check our own build with the public SDK before host validation. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { unzipSync, strFromU8 } from 'fflate';
import { createWebAssetPaths, parseWebManifest } from '@mentalok.io/app-sdk/web-manifest';
import { discoverWebSuite } from '@mentalok.io/app-sdk/web-suite';
import { mentalokPackage, previewFormats, version } from '../package.json';
import { officeSkills } from './skills.js';

export function validateOffice(file: string) {
  const bytes = readFileSync(file);
  assert(bytes.length <= 32 * 1024 * 1024);
  const paths = createWebAssetPaths();
  let count = 0, remaining = 128 * 1024 * 1024;
  const files = unzipSync(bytes, { filter(entry) {
    paths.add(entry.name);
    remaining -= entry.originalSize;
    assert(++count <= 4096 && remaining >= 0);
    return true;
  } });
  paths.finish();
  const json = (path: string) => JSON.parse(strFromU8(files[path]));
  assert.deepEqual(json('mentalok-package.json'), { formatVersion: 1, ...mentalokPackage, version });
  const apps = discoverWebSuite(Object.keys(files)).map(slug => {
    const manifest = parseWebManifest(json(`${slug}/mentalok.json`));
    const app = { ...manifest, skills: officeSkills(manifest.skills) };
    const format = previewFormats[app.id as keyof typeof previewFormats];
    assert.deepEqual(app.fileAssociations, [{extensions:format==='xlsx'?['.xlsx','.csv','.tsv']:[`.${format}`],actions:['open']}]);
    for (const { path } of app.skills) {
      const body = files[`${slug}/dist/${path}`];
      assert(body?.length && body.length <= 32 * 1024);
      assert(new TextDecoder('utf-8', { fatal: true }).decode(body).trim());
    }
    assert.equal(app.id, `mentalok.${slug}`);
    assert.equal(app.version, version);
    assert.deepEqual(app.permissions, ['runtime', 'files', 'workflow', 'agent.tools', 'agent.draft','agent.message','agent.request', ...(format==='xlsx'?['system']:[])]);
    assert.deepEqual(app.tools?.map(t=>t.name), ['active_document','selection','edit_selection','save_copy','find_selection','replace_text','append_text','undo_edit','selection_stats',...(format==='xlsx'?['read_range','find_cells','edit_cell']:[])]);
    assert.equal(json(`${slug}/dist/automation.json`).toolContext,'active-view');
    assert(files[`${slug}/dist/automation.js`]?.length);
    assert(files[`${slug}/${app.runtime.entry}`]?.length);
    return app;
  });
  assert.deepEqual(apps.map(app => app.id), Object.keys(previewFormats).sort());
  return { apps, digest: createHash('sha256').update(bytes).digest('hex') };
}

if (import.meta.main) console.log(validateOffice('dist/app.mentalokapp'));
