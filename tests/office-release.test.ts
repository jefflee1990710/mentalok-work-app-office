/** @module tests/office-release — verify the two independent WorkApp signatures. */
import { test, expect } from 'bun:test';
import { generateKeyPairSync, verify } from 'node:crypto';
import { release } from '../scripts/release.js';

test('each native target is separately signed and the Web key cannot sign native assets',()=>{
  const web=generateKeyPairSync('ed25519');
  const native=generateKeyPairSync('ed25519');
  const bytes=(name:string)=>name==='app.mentalokapp' ? require('node:fs').readFileSync('dist/app.mentalokapp') : Buffer.from(name);
  expect(()=>release(web.privateKey,web.privateKey,bytes)).toThrow();
  const {payload,signature}=release(web.privateKey,native.privateKey,bytes);
  expect(verify(null,Buffer.from(payload),web.publicKey,Buffer.from(signature,'base64'))).toBe(true);
  const {targets,manifest}=JSON.parse(payload);
  expect(manifest.members.length).toBe(3);
  expect(targets.length).toBe(3);
  for (const {runtimes:[a]} of targets) {
    const data=JSON.stringify([manifest.id,a.name,a.size,a.digest,a.entry,a.kind]);
    expect(verify(null,Buffer.from(data),native.publicKey,Buffer.from(a.signature,'base64'))).toBe(true);
  }
});
