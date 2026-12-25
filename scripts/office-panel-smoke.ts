/** @module scripts/office-panel-smoke — drive the real editor against synthetic input. */
import { app, BrowserWindow } from 'electron';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
// Exercise synthetic CODE documents in an isolated Electron view; Desktop integration has a separate smoke.
import { WebContentsView } from 'electron';
import type { RuntimePanel } from '@mentalok.io/app-sdk/runtime';

async function openRuntimePanel(parent:Electron.View,port:number,frame:RuntimePanel) {
  const origin=`http://127.0.0.1:${port}`;
  const url=new URL(frame.path,origin);
  assert.equal(url.origin,origin);
  const view=new WebContentsView({webPreferences:{partition:`panel-${crypto.randomUUID()}`,sandbox:true,nodeIntegration:false,contextIsolation:true}});
  const guest=view.webContents;
  guest.setWindowOpenHandler(()=>({action:'deny'}));
  guest.session.setPermissionRequestHandler((_wc,_permission,done)=>done(false));
  guest.session.webRequest.onBeforeRequest(({url},done)=>done({cancel:![origin,origin.replace('http:', 'ws:')].includes(new URL(url).origin)}));
  let saved=false;
  guest.session.webRequest.onCompleted(event=>{
    if(event.method==='PUT' && event.statusCode===204) saved=true;
  });
  parent.addChildView(view);
  await guest.loadURL(url.href,frame.form ? {postData:[{type:'rawData',bytes:Buffer.from(new URLSearchParams(frame.form).toString())}],extraHeaders:'Content-Type: application/x-www-form-urlencoded\r\n'} : {});
  return {view,saved:()=>saved,dispose:()=>guest.close()};
}

app.whenReady().then(async () => {
  const config = JSON.parse(readFileSync(0,'utf8'));
  const window = new BrowserWindow({ show:false, width:1400, height:900 });
  const panel = await openRuntimePanel(window.contentView, config.port, config.frame);
  const bounds = { x:350, y:0, width:1050, height:850 };
  panel.view.setBounds(bounds);
  assert.deepEqual(panel.view.getBounds(), bounds);
  panel.view.setVisible(false);
  assert.equal(panel.view.getVisible(), false);
  panel.view.setVisible(true);
  panel.view.setBounds({ ...bounds, x:400, width:950 });
  assert.equal(panel.view.getBounds().width, 950);
  const guest = panel.view.webContents;
  try {
    for (let i=0; i<60; i++) {
      // Match Desktop's visible-canvas readiness gate as well as the engine's document layer.
      if (await guest.executeJavaScript(`(() => {
        const canvas = document.querySelector('#document-canvas, canvas.document-canvas');
        const spinner = document.querySelector('.leaflet-progress-spinner-canvas, #leaflet-progress-spinner-canvas');
        return !!window.app?.map?._docLayer && !!canvas?.offsetWidth && !!canvas.offsetHeight && !spinner?.offsetWidth;
      })()`)) break;
      if (i%10 === 9) console.log(await guest.executeJavaScript(`JSON.stringify({map:!!window.app?.map,canvas:document.querySelectorAll('canvas').length,dialog:document.querySelector('.jsdialog')?.id})`));
      if (i===59) throw new Error('CODE document did not load');
      await delay(400);
    }
    await delay(1000);
    assert.ok(await guest.executeJavaScript('window.app.map.isEditMode()'), 'Expected editing mode on open');
    assert.ok(await guest.executeJavaScript('window.enableOnboardingTour === false && !window.app.onboardingTour?.isRunning()'), 'Unexpected startup tour');
    if (!config.frame.form) {
      assert.equal(await guest.executeJavaScript('window.app.map.sidebar.isVisible()'), false, `${config.ext}: sidebar open at startup`);
    }
    if (config.ext === 'docx' && !config.frame.form) {
      assert.ok(await guest.executeJavaScript(`document.querySelector('#toolbar-up [id^="home-bold"][id$="-button"]')?.offsetHeight > 0`), 'Missing Writer formatting toolbar');
    }
    if(config.live)await guest.executeJavaScript(config.live);
    if (config.ext === 'xlsx') {
      await guest.executeJavaScript(`window.app.map.sendUnoCommand('.uno:EnterString', {StringName:{type:'string',value:'40'}});void 0`);
    } else if (config.ext === 'pptx') {
      await guest.executeJavaScript(`window.app.map.sendUnoCommand('.uno:InsertPage');void 0`);
    } else {
      await guest.executeJavaScript(`app.map.sendUnoCommand('.uno:GoToEndOfDoc');void 0`);
      await delay(200);
      await guest.executeJavaScript(`app.socket.sendMessage('textinput id=0 text=MentalokEdited');void 0`);
    }
    await delay(700);
    if(config.live){
      const a=await guest.executeJavaScript(config.live);
      panel.view.setVisible(false);
      const b=await guest.executeJavaScript(config.live);
      panel.view.setVisible(true);
      assert.ok(a.length&&b.length&&!panel.saved());
      const {writeFileSync}=await import('node:fs');
      const {dirname}=await import('node:path');
      const root=dirname(app.getPath('userData'));
      writeFileSync(root+'/first',a);writeFileSync(root+'/second',b);
    }
    await guest.executeJavaScript(`window.app.map.save(false,false);void 0`);
    // Standalone writes are complete only when the local host acknowledges the copy.
    if (config.frame.form) await delay(3000);
    else {
      for(let i=0;i<120 && !panel.saved();i++) await delay(100);
      assert.ok(panel.saved(), `${config.ext}: no save acknowledgement`);
    }
  } finally { panel.dispose(); }
  app.exit(0);
}).catch(error => { console.error(error.message); app.exit(1); });
