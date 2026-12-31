# Work Office

WorkDoc, WorkSheets and WorkSlides share a strict TypeScript/Vite launcher suite and a separate Collabora WebAssembly runtime for DOCX, XLSX and PPTX.

## Commands (Node 22.12+, npm 10, Bun 1.3)

- `npm ci` uses pinned tarballs in `vendor/`. Run `npm run typecheck`, `npm run build`, `npm test`, then `npm run validate`. Single file: `bun test ./tests/office-files.test.ts`.
- No `dev` script. `npm run probe` checks the Vite layout in memory. For Desktop development, follow `README.md` after the web build: `bun run build:collabora` verifies local assets; the provider needs a matching Desktop installation.

## Source and conventions

- `workdoc/`, `worksheets/` and `workslides/` each own a `mentalok.json`, entry point and skills. Keep member IDs aligned with `package.json` → `previewFormats`. Follow `@module` headers and `.js` suffixes on relative TypeScript imports.
- `vite.config.ts` emits private workers per member from `shared/automation.js`; WorkSheets has its own `worksheets/automation.json`. `scripts/pack.ts` packages the launchers. Keep the provider in `runtime/` separate.
- `shared/launch.ts` handles file delivery across visibility changes. Preserve host file grants in `shared/editor.ts` and user-selected destinations in `shared/documents.ts`. Opening a file must not publish a selection.
- Use synthetic files for preview testing. Keep `allowCopies` confined to controlled tests and exclude `.preserved-node_modules/` from distribution.
