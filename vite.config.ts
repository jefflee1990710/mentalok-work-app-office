/** @module office/build — package only the sandboxed launchers, never the provider. */
import { defineConfig } from 'vite';
import { mentalok } from '@mentalok.io/vite-plugin';
import { readFileSync } from 'node:fs';
import { previewFormats } from './package.json';

// Suite builds disable publicDir. Each member needs a private, immutable worker.
export default defineConfig({ plugins:[mentalok(), {
  name:'office-automation', apply:'build',
  generateBundle(){
    for(const id of Object.keys(previewFormats)) for(const file of ['automation.js','automation.json']){
      this.emitFile({type:'asset',fileName:`${id.slice('mentalok.'.length)}/dist/${file}`,
        source:readFileSync(new URL(`./shared/${file}`,import.meta.url))});
    }
  },
}] });
