/** @module office/build/pack — SDK validates the original manifests, skills and workers. */
import { validateOffice } from './validate.js';

const result = Bun.spawnSync(['node','node_modules/@mentalok.io/app-sdk/pack.js'], { stderr:'inherit' });
if (result.exitCode !== 0) throw Error('Office SDK packaging failed');
validateOffice('dist/app.mentalokapp');
