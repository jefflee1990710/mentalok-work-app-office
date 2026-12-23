/** @module office/build — package only the sandboxed launchers, never the provider. */
import { defineConfig } from 'vite';
import { mentalok } from '@mentalok.io/vite-plugin';
export default defineConfig({ plugins:[mentalok()] });
