/** @module office/release — sign the Web suite and each platform's independent native provider. */
import { createHash, createPrivateKey, createPublicKey, sign, type KeyObject } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { mentalokPackage, version } from '../package.json';
import { validateOffice } from './validate.js';
import { platforms } from './build-standalone.js';

export function release(web:KeyObject,native:KeyObject,read:(name:string)=>Buffer) {
  if(web.asymmetricKeyType!=='ed25519' || native.asymmetricKeyType!=='ed25519' || createPublicKey(web).equals(createPublicKey(native))) throw Error('Independent signing keys required');
  const assetFor=(name:string)=>{
    const bytes=read(name);
    if(!bytes.length || bytes.length>512*1024**2) throw Error('Invalid asset size');
    return {name,size:bytes.length,digest:createHash('sha256').update(bytes).digest('hex')};
  };
  const {apps:members,digest}=validateOffice('dist/app.mentalokapp');
  const asset=assetFor('app.mentalokapp');
  if(asset.digest!==digest) throw Error('Archive changed');
  const manifest={...mentalokPackage,version,sdkVersion:2,permissions:[],runtime:{type:'web',entry:'dist/index.html'},members};
  const targets=platforms.map(platform=>{
    const [os,cpu]=platform.split('-');
    const a=assetFor(`office-${platform}.zip`);
    const entry=os==='win32'?'office-provider.exe':'office-provider';
    const message=JSON.stringify([manifest.id,a.name,a.size,a.digest,entry,'native']);
    const signature=sign(null,Buffer.from(message),native).toString('base64');
    return {os,cpu,runtimes:[{...a,entry,kind:'native',signature}]};
  });
  const payload=JSON.stringify({schema:1,repository:'jefflee1990710/mentalok-work-app-office',publisher:'Mentalok',tag:`v${version}`,
    description:'WorkDoc, WorkSheets and WorkSlides with a shared local document engine.',manifest,asset,
    minCore:'1.0.33',minSdk: '0.10.0',os:'targets',cpu:'targets',runtimes:[],targets});
  return {payload,signature:sign(null,Buffer.from(payload),web).toString('base64')};
}
if(import.meta.main) {
  if(process.env.GITHUB_REF_NAME!==`v${version}`) throw Error('Tag mismatch');
  const checksums:string[]=[];
  const meta=release(createPrivateKey(process.env.WORKAPP_SIGNING_KEY!),createPrivateKey(process.env.RUNTIME_SIGNING_KEY!),name=>{
    const bytes=readFileSync(`dist/${name}`);
    checksums.push(`${createHash('sha256').update(bytes).digest('hex')}  ${name}`);
    return bytes;
  });
  writeFileSync('dist/SHA256SUMS',checksums.join('\n')+'\n');
  writeFileSync('dist/workapp-v1.json',JSON.stringify(meta));
}
