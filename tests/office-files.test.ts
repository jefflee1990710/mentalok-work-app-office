/** @module tests/office-files */
import { test, expect } from 'bun:test';
import { openCopy, saveCopy } from '../shared/documents.js';

const data = new Uint8Array([80,75,3,4,1]);
function picker(name:string) {
  const closed:string[] = [];
  const writes:Uint8Array[] = [];
  return {
    closed, writes,
    async pickOpen() { return {handle:'read', name}; },
    async pickSave() { return {handle:'write', name}; },
    async *readStream() { yield data.slice(0,2); yield data.slice(2); },
    async writeStream(_file:unknown, chunks:Iterable<Uint8Array> | AsyncIterable<Uint8Array>) { for await(const part of chunks) writes.push(part); },
    async close(file:{handle:string}) { closed.push(file.handle); },
  };
}

test('SDK opens a bounded copy and saves only through a new write handle', async () => {
  const io = picker('report.DOCX');
  const bytes = await openCopy('docx', io);
  expect(bytes).toEqual(data);
  expect(await saveCopy('docx', bytes!, io)).toBe(true);
  expect(io.writes).toEqual([data]);
  expect(io.closed).toEqual(['read','write']);
});

test('cancel, wrong extension, malformed header, oversized stream and write failure release handles', async () => {
  const io = picker('deck.pptx');
  expect(await openCopy('pptx',{...io,pickOpen:async()=>null})).toBeNull();
  expect(await saveCopy('pptx',data,{...io,pickSave:async()=>null})).toBe(false);
  await expect(openCopy('xlsx',io)).rejects.toThrow('OFFICE_FORMAT');
  await expect(openCopy('pptx',{...io,async *readStream(){yield new Uint8Array(2);}})).rejects.toThrow('OFFICE_FORMAT');
  await expect(openCopy('pptx',{...io,async *readStream(){yield new Uint8Array(8*1024*1024+1);}})).rejects.toThrow('OFFICE_SIZE');
  await expect(saveCopy('pptx',data,{...io,writeStream:async()=>{throw Error('SDK_CONFLICT');}})).rejects.toThrow('SDK_CONFLICT');
  expect(io.closed).toEqual(['read','read','read','write']);
  expect(io.writes).toEqual([]);
});
