/** @module worksheets/table-draft — protect the in-memory copy before allowing edits. */
import { system } from '@mentalok.io/app-sdk/system';

export function tableDraft(host:Pick<typeof system,'setUnsaved'|'confirm'>=system){
  let dirty=false;
  async function mark(value:boolean){
    if(dirty===value)return;
    await host.setUnsaved(value);
    dirty=value;
  }
  return {
    changed:()=>mark(true),
    async save(write:()=>Promise<boolean>){
      if(!await write())return false;
      await mark(false);
      return true;
    },
    async close(){
      if(dirty && !await host.confirm('捨棄尚未另存的表格變更？'))return false;
      await mark(false);
      return true;
    },
  };
}
