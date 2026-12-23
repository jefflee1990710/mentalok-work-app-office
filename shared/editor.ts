/** @module office/editor — only picker capabilities cross the SDK boundary. */
import { runtime } from '@mentalok.io/app-sdk/runtime';
import { files } from '@mentalok.io/app-sdk/files';
import { checkName } from './documents.js';

export function mountEditor(format:'docx'|'xlsx'|'pptx') {
  const open = document.createElement('button');
  const sample = document.createElement('button');
  const status = document.createElement('p');
  status.setAttribute('role','status');
  open.textContent = `開啟 .${format} 並選擇新副本位置（僅限測試文件）`;
  sample.textContent = '試用範例（不儲存）';
  document.body.append(open,sample,status);
  async function start(example:boolean) {
    open.disabled = sample.disabled = true;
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
    } catch { status.textContent = '無法啟動。請檢查格式、8 MiB 大小限制、未使用的新檔名及 Runtime 授權。'; }
    finally { open.disabled = sample.disabled = false; }
  }
  open.onclick = () => void start(false);
  sample.onclick = () => void start(true);
}
