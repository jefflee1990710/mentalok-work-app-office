/** @module tests/office-suite */
import { expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseWebManifest } from '@mentalok.io/app-sdk/web-manifest';
import { validateOffice } from '../scripts/validate.js';

const root = resolve(import.meta.dir, '..');
const json = (path: string) => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const names = ['WorkDoc', 'WorkSheets', 'WorkSlides'];

test('Office is a single private package with exactly three runtime and file-enabled web manifests', () => {
  expect(existsSync(resolve(root, 'package.json'))).toBe(true);
  const pkg = json('package.json');
  expect(pkg.private).toBe(true);
  expect(pkg.mentalokPackage).toEqual({ id: 'mentalok.office', name: 'Work Office' });
  expect(existsSync(resolve(root, 'mentalok.json'))).toBe(false);
  expect(readdirSync(root).filter(dir => existsSync(resolve(root, dir, 'mentalok.json'))).sort()).toEqual(['workdoc', 'worksheets', 'workslides']);
  for (const name of names) {
    const slug = name.toLowerCase();
    const { skills, fileAssociations, ...manifest } = json(`${slug}/mentalok.json`);
    const extension = ['.docx','.xlsx','.pptx'][names.indexOf(name)];
    expect(fileAssociations).toEqual([{extensions:slug==='worksheets'?['.xlsx','.csv','.tsv']:[extension],actions:['open']}]);
    const authoring = readFileSync(resolve(root,slug,skills[0].path),'utf8');
    for (const term of ['main agent','before delegat','create_document','app_open','appId','filePath','fileOpened','save-only','refus',`mentalok.${slug}`]) {
      expect(authoring).toContain(term);
    }
    expect(skills[0].description).toContain('before delegat');
    expect(skills?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(skills.length).toBeLessThanOrEqual(8);
    const seen = new Set<string>();
    for (const { name, description, path } of skills) {
      expect(name).toMatch(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/);
      expect(name.length).toBeLessThanOrEqual(48);
      expect(seen.has(name)).toBe(false);
      seen.add(name);
      expect(description).toMatch(/^[ -~]{1,200}$/);
      expect(description.trim()).not.toBe('');
      expect(path).toBe(`skills/${name}/SKILL.md`);
      const body=readFileSync(resolve(root,slug,path),'utf8');
      expect(body).toContain('app_document');
      if(name==='analyze-cells')for(const op of ['read_range','find_cells','edit_cell','undo_edit'])expect(body).toContain(op);
    }
    expect(parseWebManifest(manifest)).toEqual({
      sdkVersion: 2, id: `mentalok.${slug}`, name, version: pkg.version, icon: 'icon.png',
      runtime: { type: 'web', entry: 'dist/index.html' }, permissions: ['runtime','files','workflow','agent.tools','agent.draft','agent.message','agent.request',...(slug==='worksheets'?['system' as const]:[])],
      tools: ['active_document','selection','edit_selection','save_copy','find_selection','replace_text','append_text','undo_edit','selection_stats',...(slug==='worksheets'?['read_range','find_cells','edit_cell']:[])].map(name=>({name,description:expect.any(String)})),
    });
  }
});

test('Office package has three entries, shared SDK assets and no privileged provider code', async () => {
  const result = Bun.spawnSync([process.execPath, 'run', 'build'], { cwd: root });
  expect(result.exitCode).toBe(0);
  const archive = validateOffice(resolve(root,'dist/app.mentalokapp'));
  expect(archive.apps.map(app=>app.name)).toEqual(names);
  const { unzipSync } = await import('fflate');
  const files = unzipSync(readFileSync(resolve(root,'dist/app.mentalokapp')));
  for (const name of names) {
    const slug = name.toLowerCase();
    const manifest = json(`${slug}/mentalok.json`);
    const decode = new TextDecoder('utf-8', { fatal: true });
    expect(JSON.parse(decode.decode(files[`${slug}/mentalok.json`]))).toEqual(manifest);
    // Verify each packaged launcher loads the themed shared editor stylesheet.
    const html = decode.decode(files[`${slug}/dist/index.html`]);
    const href = html.match(/href="([^"]+\.css)"/)?.[1];
    expect(href).toBeDefined();
    const path = new URL(href!, `https://office.test/${slug}/dist/index.html`).pathname.slice(1);
    const css = decode.decode(files[path]);
    for (const token of ['background','text','surface','accent','accent-foreground','focus-ring','font-family']) {
      expect(css.includes(`var(--mentalok-${token},`)).toBe(true);
    }
    expect(css).toContain('light-dark(');
    for (const { path } of manifest.skills) {
      const bytes = files[`${slug}/dist/${path}`];
      expect(bytes.byteLength).toBeLessThanOrEqual(32 * 1024);
      expect(decode.decode(bytes).trim()).not.toBe('');
      expect(Buffer.from(bytes)).toEqual(readFileSync(resolve(root, slug, path)));
    }
  }
  expect(Object.keys(files).some(key=>key.startsWith('shared/assets/'))).toBe(true);
  for (const bytes of Object.values(files)) expect(new TextDecoder().decode(bytes)).not.toMatch(/child_process|collabora\/code|access_token/);
},15000);

test('in-memory Vite probe emits three private HTML paths and just one shared COWASM adapter', async () => {
  const probe = resolve(root, 'shared/probe.ts');
  expect(existsSync(probe)).toBe(true);
  const { probeLayout } = await import(probe);
  const files: Map<string, string> = await probeLayout();
  expect([...files.keys()].filter(path => path.endsWith('.html')).sort()).toEqual([
    'workdoc/dist/index.html', 'worksheets/dist/index.html', 'workslides/dist/index.html',
  ]);
  const adapters = [...files].filter(([, content]) => content.includes('OFFICE_FORMAT'));
  expect(adapters).toHaveLength(1);
  expect(adapters[0][0]).toStartWith('shared/assets/');
  for (const name of names) {
    const html = files.get(`${name.toLowerCase()}/dist/index.html`)!;
    expect(html).toContain(`<title>${name}</title>`);
    expect(html).toContain('/shared/assets/');
    expect(html).toContain('rel="stylesheet"');
    expect(html).not.toMatch(/https?:|<iframe/);
  }
}, 15000);

test('blank startup errors never blame the document or save location', async () => {
  const { launchError } = await import('../shared/launch-error.js');
  expect(launchError(true, {code:'SDK_DENIED'})).toContain('引擎');
  expect(launchError(true, {})).not.toContain('8 MiB');
  expect(launchError(false, {})).toContain('8 MiB');
});

test('preflight rejects an unpinned checkout before inspecting runtime artifacts', async () => {
  const path = resolve(root, 'shared/upstream.ts');
  expect(existsSync(path)).toBe(true);
  const { inspectUpstream, revision } = await import(path);
  expect(revision).toBe('d373789284d6d980f7bdbe7ad636e9fffeb2d973');
  expect(() => inspectUpstream(root)).toThrow('OFFICE_UPSTREAM');
});

test('local COWASM launch copies bytes to a fixed MEMFS path, never a URL or caller path', async () => {
  const adapter = resolve(root, 'shared/cowasm.ts');
  expect(existsSync(adapter)).toBe(true);
  const { prepareLocalDocument } = await import(adapter);
  for (const ext of ['docx', 'xlsx', 'pptx']) {
    const bytes = Uint8Array.of(1, 2, 3);
    const launch = prepareLocalDocument(ext, `報告.${ext.toUpperCase()}`, bytes);
    bytes.fill(0);
    const path = `/work.${ext}`;
    expect(launch.arguments).toEqual(['local', path]);
    expect(launch.search).toBe(`?file_path=%2Fwork.${ext}`);
    const fs = new Map<string, Uint8Array>();
    launch.preRun({ FS: { writeFile: fs.set.bind(fs) } });
    expect(fs.get(path)).toEqual(Uint8Array.of(1, 2, 3));
  }
  for (const name of ['file.xlsx', 'https://example.com/x.docx', '../x.docx', 'x.docx?WOPISrc=a']) {
    expect(() => prepareLocalDocument('docx', name, Uint8Array.of(1))).toThrow('OFFICE_FORMAT');
  }
});
