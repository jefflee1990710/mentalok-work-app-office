/** @module scripts/office-desktop-smoke — real Work launcher with an empty disposable workspace. */
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join, resolve } from 'node:path';

async function run(require:NodeRequire) {
  const { app, webContents, dialog } = require('electron') as typeof import('electron');
  const assert = require('node:assert/strict');
  // Other Mac windows may occlude the test without changing panel visibility.
  app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
  app.setPath('userData', process.env.TEST_PROFILE!);
  process.argv.push(process.env.MAIN!);
  require(process.env.MAIN!);
  setTimeout(() => app.exit(1), 105000);
  async function until<T>(fn:()=>T|Promise<T>) {
    for (let i=0;i<180;i++) {
      const value = await fn();
      if (value) return value;
      await new Promise(resolve => setTimeout(resolve,100));
    }
    throw Error(`Timeout: ${fn}`);
  }
  await app.whenReady();
  const chat = await until(() => webContents.getAllWebContents().find(c => c.getURL().includes('/renderer/index.html') && !c.getURL().includes('tabs=1') && !c.isLoadingMainFrame()));
  const js = (code:string) => chat!.executeJavaScript(code);
  await until(() => js(`!!document.querySelector('.application-modes > button')`));
  await js(`window.dispatchEvent(new Event('mentalok-application-reveal'))`);
  for (const name of process.env.TEST_APPS!.split(',')) {
    await js(`document.querySelector('.application-modes > button').click()`);
    const button = `[...document.querySelectorAll('.application-launcher button')].find(b=>b.textContent.includes('${name}'))`;
    await until(() => js(`!!${button}`));
    await js(`${button}.click()`);
    const entry = await until(()=>webContents.getAllWebContents().find(c=>c.getURL().startsWith('mentalok-app:') && !c.isLoadingMainFrame() && c.getTitle() === name));
    // The launcher click alone must open the blank document, without a picker.
    const ext = name === 'WorkDoc' ? 'docx' : name === 'WorkSheets' ? 'xlsx' : 'pptx';
    const input = `${process.env.TEST_PROFILE}/input.${ext}`;
    const output = `${process.env.TEST_PROFILE}/output.${ext}`;
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[input]});
    dialog.showSaveDialog = async () => ({canceled:false,filePath:output});
    const {BrowserWindow} = require('electron');
    const win = BrowserWindow.getAllWindows().find((w:Electron.BrowserWindow)=>w.isVisible());
    win?.focus();
    if (process.env.TEST_COPY) {
      const initial = await until(()=>webContents.getAllWebContents().find(c=>c.getURL().includes('/cool.html?') && !c.isLoadingMainFrame()));
      await until(()=>initial!.executeJavaScript('!!window.app?.map?._docLayer'));
      dialog.showMessageBoxSync = () => 1;
      initial!.sendInputEvent({type:'keyDown',keyCode:'O',modifiers:['control']});
      await until(()=>{ entry!.focus(); return initial!.isDestroyed() && entry!.isFocused(); });
      await entry!.executeJavaScript(`document.querySelector('button').click()`);
    }
    const query = ext === 'pptx' ? '/cool.html?WOPISrc=' : `/cool.html?file_path=work.${ext}`;
    const guest = await until(() => webContents.getAllWebContents().find(c => !c.isDestroyed() && c.getURL().includes(query) && !c.isLoadingMainFrame()));
    await until(() => guest!.executeJavaScript('!!window.app?.map?._docLayer'));
    assert(await guest!.executeJavaScript('typeof mentalok === "undefined" && typeof require === "undefined"'));
    assert(!guest!.getURL().includes('access_token'));
    console.log(name,await guest!.executeJavaScript('[document.hidden,innerWidth,innerHeight]'));
    await until(() => guest!.executeJavaScript('!document.hidden && innerWidth>100 && innerHeight>100'));
    await until(()=>guest!.executeJavaScript('window.app.map.isEditMode()'));
    await until(()=>{ guest!.focus(); return guest!.isFocused(); });
    if (ext === 'docx') {
      await until(()=>guest!.executeJavaScript(`document.querySelector('#toolbar-up')?.offsetHeight > 30`));
      console.log('Ribbon',await guest!.executeJavaScript(`Array.from(document.querySelectorAll('[id*="bold"]')).map(b=>[b.id,b.offsetHeight])`));
    }
    await new Promise(resolve=>setTimeout(resolve,1500));
    if (ext === 'pptx') await guest!.executeJavaScript(`window.app.map.sendUnoCommand('.uno:InsertPage');void 0`);
    else {
      await guest!.executeJavaScript('window.app.map.focus();void 0');
      await guest!.insertText(ext === 'docx' ? 'MentalokEdited' : '40');
      if (ext === 'xlsx') {
        await new Promise(resolve=>setTimeout(resolve,500));
        guest!.sendInputEvent({type:'keyDown',keyCode:'Enter'});
        guest!.sendInputEvent({type:'keyUp',keyCode:'Enter'});
      }
    }
    await new Promise(resolve=>setTimeout(resolve,800));
    await guest!.executeJavaScript('window.app.map.save(false,false);void 0');
    await until(()=>require('node:fs').existsSync(output));
    const close = `document.querySelector('.application-tab[data-active=true] button[aria-label]').click()`;
    dialog.showMessageBoxSync = () => 0;
    await js(close);
    assert(!guest!.isDestroyed());
    dialog.showMessageBoxSync = () => 1;
    await js(close);
    await until(() => guest!.isDestroyed());
    console.log('PASS Work launcher, panel and close', name);
  }
  app.exit(0);
}

const root = mkdtempSync(join(tmpdir(),'office-desktop-'));
const workspace = join(root,'project');
mkdirSync(workspace);
process.env.MENTALOK_CONFIG_DIR = join(root,'config');
delete process.env.DB_PATH;
try {
  const desktop = process.env.MENTALOK_DESKTOP_ROOT;
  if (!desktop) throw Error('Set MENTALOK_DESKTOP_ROOT to the external Desktop development build root');
  const { validateOffice } = await import('./validate.js');
  const file = resolve('dist/app.mentalokapp');
  const archive = validateOffice(file);
  // Keep the public CLI approval interactive and isolated from installed apps.
  const install = Bun.spawn([process.env.MENTALOK_CLI || 'mentalok', 'app', 'install', file], {
    cwd: workspace, env:{...process.env}, stdin: 'inherit', stdout: 'inherit', stderr: 'inherit',
  });
  if (await install.exited) throw Error('Office installation not approved');
  const bundle = resolve('dist/provider.mjs');
  const sha256 = new Bun.CryptoHasher('sha256').update(await Bun.file(bundle).arrayBuffer()).digest('hex');
  const { sample } = await import('../runtime/preview.js');
  const formats = ['docx','xlsx','pptx'] as const;
  const originals = new Map<string,Buffer>();
  for (const ext of formats) {
    const bytes = Buffer.from(await sample(ext));
    originals.set(ext,bytes);
    writeFileSync(join(root,`input.${ext}`),bytes);
  }
  const providers = { [archive.digest]:{ allowCopies:true, digest:archive.digest, members:archive.apps.map(app=>app.id), bundle, sha256 } };
  const entry = join(root,'smoke.cjs');
  writeFileSync(entry,`(${run.toString()})(require).catch(e=>{console.error(e.message);require('electron').app.exit(1)})`);
  const apps = ['WorkDoc','WorkSheets','WorkSlides'];
  for (const names of process.argv.includes('--isolated') ? apps : [apps.join(',')]) {
  const child = Bun.spawn([require('electron'),entry], { stdout:'inherit', stderr:'inherit', env:{ TEST_APPS:names, TEST_COPY:process.argv.includes('--copy')?'1':'',
    PATH:process.env.PATH, HOME:homedir(), TMPDIR:tmpdir(), TEST_PROFILE:root,
    MENTALOK_CONFIG_DIR:process.env.MENTALOK_CONFIG_DIR, MENTALOK_WORKSPACE:workspace, MENTALOK_BUN:process.execPath,
    MENTALOK_DESKTOP_DEV:'1', MENTALOK_RUNTIME_PROVIDERS:JSON.stringify(providers), MENTALOK_SOURCE_ROOT:resolve(desktop), MAIN:resolve(desktop,'dist/desktop/main.cjs'),
  } });
  if (await child.exited) throw Error('Office desktop smoke failed');
  }
  const {read,CFB} = await import('@e965/xlsx');
  const assert: typeof import('node:assert/strict') = require('node:assert/strict');
  for (const ext of formats) {
    assert(originals.get(ext)!.equals(await Bun.file(join(root,`input.${ext}`)).bytes()));
    const saved = Buffer.from(await Bun.file(join(root,`output.${ext}`)).arrayBuffer());
    const zip = CFB.read(saved,{type:'buffer'});
    if (ext === 'docx') {
      const text=Buffer.from(CFB.find(zip,'/word/document.xml')!.content).toString().replace(/<[^>]+>/g,'');
      assert(text.includes('MentalokEdited'),`Saved text: ${text}`);
    }
    if (ext === 'xlsx') {
      const sheets = read(saved).Sheets;
      if (process.argv.includes('--copy')) assert.equal(sheets.Smoke!.C1.v,42);
      else assert.equal(Number(sheets.Sheet1!.A1.v),40);
    }
    if (ext === 'pptx') assert(CFB.find(zip,'/ppt/slides/slide2.xml'));
    console.log('PASS unchanged source and saved edit',ext);
  }
} finally { rmSync(root, { recursive:true, force:true }); }
