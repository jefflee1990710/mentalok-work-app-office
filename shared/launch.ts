/** @module office/launch — keep file delivery active across visibility changes. */
import type { FileHandle } from '@mentalok.io/app-sdk/files';
import type { onLifecycle } from '@mentalok.io/app-sdk/web';
import { checkName } from './documents.js';
import type { Format } from './text-copy.js';

interface Launcher {
  onOpen(handler:(file:FileHandle)=>Promise<void>):()=>void;
  onLifecycle:typeof onLifecycle;
  busy():boolean;
  blank():void | Promise<void>;
  startFile(file:FileHandle):Promise<void>;
  startTable?(file:FileHandle):Promise<void>;
}

export function bindLaunch(format:Format, launcher:Launcher) {
  let initial=true, opening=false;
  let startup:Promise<void> | undefined;
  const unsubscribe=launcher.onOpen(async file=>{
    // A rejected or cancelled open must not fall through to a blank document.
    initial=false;
    if(opening)throw Error('OFFICE_BUSY');
    const table=format==='xlsx' && launcher.startTable && /\.(csv|tsv)$/i.exec(file.name);
    checkName(file.name,table ? (table[1].toLowerCase()==='csv'?'csv':'tsv') : format);
    opening=true;
    try {
      // Visibility may arrive before the host acknowledges suppressing runtime.start().
      if(startup)await startup;
      if(launcher.busy())throw Error('OFFICE_BUSY');
      if(table && launcher.startTable)await launcher.startTable(file);
      else await launcher.startFile(file);
    } finally { opening=false; }
  });
  launcher.onLifecycle(state=>{
    if(state==='disposed')unsubscribe();
    if(state!=='visible' || !initial)return;
    initial=false;
    if(!launcher.busy())startup=Promise.resolve(launcher.blank());
  });
}
