/** @module office/editor — open host grants without publishing any AI selection. */
import { bindLaunch } from './launch.js';
import { getTheme, onThemeChange, onLifecycle } from '@mentalok.io/app-sdk/web';
import './editor.css';
import { launchError } from './launch-error.js';
import { runtime } from '@mentalok.io/app-sdk/runtime';
import { files } from '@mentalok.io/app-sdk/files';
import { checkName, openCopy } from './documents.js';
import { showTextEditor } from './text-editor.js';

export function mountEditor(format:'docx'|'xlsx'|'pptx') {
  // Keep the legacy SDK fallback from overwriting a live host theme.
  const theme = (value:string) => {
    const root = document.documentElement;
    if (!root.dataset.mentalokTheme) root.style.colorScheme = value;
  };
  void getTheme().then(theme);
  onThemeChange(theme);
  const open = document.createElement('button');
  const sample = document.createElement('button');
  const status = document.createElement('p');
  status.setAttribute('role','status');
  open.textContent = `開啟 .${format} 並選擇新副本位置（僅限測試文件）`;
  sample.textContent = `新增空白 .${format}`;
  const ai=document.createElement('button');
  ai.textContent=`AI 文字編輯 .${format}（分享選取內容）`;
  const enable=()=>{ open.disabled=sample.disabled=ai.disabled=false; };
  document.body.append(open,sample,ai,status);
  bindLaunch(format, {
    onOpen:files.onOpen, onLifecycle,
    busy:()=>open.disabled,
    blank:()=>start(true),
    async startFile(file) {
      open.disabled=sample.disabled=ai.disabled=true;
      status.textContent='';
      // The host owns discard confirmation, readiness, save-as and grant cleanup.
      try { await runtime.startFile(file); }
      catch (error) { status.textContent='未能開啟文件。'; throw error; }
      finally { enable(); }
    },
  });
  ai.onclick=async()=>{
    open.disabled=sample.disabled=ai.disabled=true;
    status.textContent='';
    try {
      const bytes=await openCopy(format);
      if(bytes)showTextEditor(format,bytes,enable);
      else enable();
    } catch { enable(); status.textContent='無法讀取可編輯文字，請檢查格式、大小或改用完整編輯器。'; }
  };
  async function start(example:boolean) {
    open.disabled = sample.disabled = ai.disabled = true;
    status.textContent = '';
    try {
      if (example) return await runtime.start();
      const input = await files.pickOpen();
      if (!input) return;
      let output;
      try {
        checkName(input.name,format);
        output = await files.pickSave(`copy.${format}`);
        if (!output) { await files.close(input); return; }
        checkName(output.name,format);
        await runtime.startCopy(input,output);
        // Active handles are revoked by the host when the view closes.
      } catch (error) {
        await Promise.allSettled([files.close(input),output && files.close(output)]);
        throw error;
      }
    } catch (error) { status.textContent = launchError(example,error); }
    finally {
      // Keep the file and AI actions available on failure or after leaving the editor.
      enable();
    }
  }
  open.onclick = () => void start(false);
  sample.onclick = () => void start(true);
}
