/** @module office/shared/documents — user-selected copies only, no native path access. */
import { files, type Files } from '@mentalok.io/app-sdk/files';

type Format = 'docx' | 'xlsx' | 'pptx';
const limit = 8 * 1024 * 1024;
export function checkName(name:string, format:Format|'csv'|'tsv') {
  if (/[\\/:?#\0]/.test(name) || !name.toLowerCase().endsWith(`.${format}`)) throw Error('OFFICE_FORMAT');
}
// This screens the container header only; it does not certify OOXML contents.
export function checkCopy(bytes:Uint8Array) {
  if (bytes.length > limit) throw Error('OFFICE_SIZE');
  if (bytes[0] !== 80 || bytes[1] !== 75 || bytes[2] !== 3 || bytes[3] !== 4) throw Error('OFFICE_FORMAT');
}
export async function openCopy(format:Format, io:Pick<Files,'pickOpen'|'readStream'|'close'> = files) {
  const file = await io.pickOpen();
  if (!file) return null;
  try {
    checkName(file.name,format);
    const parts:Uint8Array[] = [];
    let size = 0;
    for await (const chunk of io.readStream(file)) {
      size += chunk.length;
      if (size > limit) throw Error('OFFICE_SIZE');
      parts.push(chunk);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) { bytes.set(part,offset); offset += part.length; }
    checkCopy(bytes);
    return bytes;
  } finally { await io.close(file); }
}
export async function saveCopy(format:Format, bytes:Uint8Array, io:Pick<Files,'pickSave'|'writeStream'|'close'> = files) {
  checkCopy(bytes);
  const file = await io.pickSave(`document.${format}`);
  if (!file) return false;
  try {
    checkName(file.name,format);
    await io.writeStream(file,[bytes]);
    return true;
  } finally { await io.close(file); }
}
