/** @module tests/office-open — exercise lifecycle ordering without a native window. */
import { expect, test } from 'bun:test';
import type { FileHandle } from '@mentalok.io/app-sdk/files';
import { sample } from '../runtime/samples.js';
import { startOffice } from '../runtime/standalone.js';
import { zipSync, strToU8 } from 'fflate';

for (const format of ['docx','xlsx','pptx'] as const) {
  test(`${format} provider rejects mismatched and fake OOXML before serving a panel`, async()=>{
    const wrong=await sample(format==='docx'?'xlsx':'docx');
    const fake=zipSync({'word/document.xml':strToU8('<fake/>')});
    for(const input of [wrong,fake]) {
      expect(()=>startOffice('missing-root',0,format,input)).toThrow('OFFICE_FORMAT');
    }
  });
  test(`${format} launch awaits native readiness, survives repeated opens and protects edits`, async()=>{
    const { bindLaunch } = await import('../shared/launch.js');
    let open!:(file:FileHandle)=>Promise<void>, show!:(state:'visible'|'hidden')=>void;
    let busy=false, blanks=0;
    const opened:FileHandle[]=[];
    const ready=Promise.withResolvers<void>();
    bindLaunch(format,{
      onOpen(handler){ open=handler; return ()=>{}; },
      onLifecycle(handler){ show=handler; return ()=>{}; },
      busy:()=>busy,
      blank(){ blanks++; },
      async startFile(file){ opened.push(file); if(file.handle==='denied')throw Error('SDK_DENIED'); await ready.promise; },
    });
    const file={handle:'opaque',name:`report.${format.toUpperCase()}`};
    let done=false;
    const first=open(file).then(()=>{done=true;});
    show('visible');
    await Promise.resolve();
    expect(done).toBe(false);
    expect(opened).toEqual([file]);
    await expect(open(file)).rejects.toThrow('OFFICE_BUSY');
    ready.resolve(); await first;
    show('visible');
    expect(blanks).toBe(0);
    busy=true;
    await expect(open(file)).rejects.toThrow('OFFICE_BUSY');
    busy=false;
    await expect(open({...file,name:'bad.zip'})).rejects.toThrow('OFFICE_FORMAT');
    await expect(open({...file,handle:'denied'})).rejects.toThrow('SDK_DENIED');
    await open(file);
    expect(opened.map(f=>f.handle)).toEqual(['opaque','denied','opaque']);
  });
}

test('file delivery waits for the host to acknowledge suppressing the initial blank',async()=>{
  const { bindLaunch } = await import('../shared/launch.js');
  let open!:(file:FileHandle)=>Promise<void>, show!:(state:'visible')=>void;
  const ack=Promise.withResolvers<void>();
  let busy=false, opened=false;
  bindLaunch('docx',{
    onOpen(handler){open=handler;return ()=>{};},
    onLifecycle(handler){show=handler;return ()=>{};},
    busy:()=>busy,
    async blank(){busy=true; await ack.promise; busy=false;},
    async startFile(){opened=true;},
  });
  show('visible');
  const pending=open({handle:'opaque',name:'existing.docx'});
  expect(opened).toBe(false);
  ack.resolve(); await pending;
  expect(opened).toBe(true);
});

test('normal icon launch opens one blank, then accepts an existing document',async()=>{
  const { bindLaunch } = await import('../shared/launch.js');
  let open!:(file:FileHandle)=>Promise<void>, show!:(state:'visible'|'hidden')=>void;
  const calls:string[]=[];
  bindLaunch('docx',{
    onOpen(handler){ open=handler; return ()=>{}; },
    onLifecycle(handler){ show=handler; return ()=>{}; },
    busy:()=>false, blank(){calls.push('blank');},
    async startFile(file){calls.push(file.handle);},
  });
  show('hidden'); show('visible'); show('visible');
  await open({handle:'existing',name:'test.docx'});
  expect(calls).toEqual(['blank','existing']);
});
