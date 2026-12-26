/** @module office/build — package only the sandboxed launchers, never the provider. */
import { defineConfig } from 'vite';
import { mentalok } from '@mentalok.io/vite-plugin';
import { readFileSync } from 'node:fs';
import pkg from './package.json' with { type: 'json' };
import { officeSkills } from './scripts/skills.js';

const { previewFormats } = pkg;

// Suite builds disable publicDir. Each member needs a private, immutable worker.
// Preserve light-dark() so the old SDK scheme wins over the OS preference.
export default defineConfig({ build:{cssTarget:'chrome123'}, plugins:[mentalok(), {
  name:'office-automation', apply:'build',
  generateBundle(){
    for (const id of Object.keys(previewFormats)) {
      const slug = id.slice('mentalok.'.length);
      const manifest = JSON.parse(readFileSync(new URL(`./${slug}/mentalok.json`, import.meta.url), 'utf8'));
      const emit = (dir: string, file: string) => this.emitFile({
        type: 'asset', fileName: `${slug}/dist/${file}`,
        source: readFileSync(new URL(`./${dir}/${file}`, import.meta.url)),
      });
      emit('shared','automation.js');
      emit(slug==='worksheets'?slug:'shared','automation.json');
      for (const skill of officeSkills(manifest.skills)) emit(slug, skill.path);
    }
  },
}] });
