/** @module office/shared/cowasm — local-only input to browser/src/main.js, not an editor. */
type Format = 'docx' | 'xlsx' | 'pptx';
type OnlineModule = { FS: { writeFile(path: string, data: Uint8Array): void } };

// Inject preRun into upstream's createOnlineModule options before main() opens the file.
// Only an already authorized copy goes into this module's MEMFS. Never pass a host path.
export function prepareLocalDocument(format: Format, name: string, bytes: Uint8Array) {
  if (!['docx', 'xlsx', 'pptx'].includes(format) || /[\\/:?#\0]/.test(name)
    || !name.toLowerCase().endsWith(`.${format}`) || !bytes.length) throw Error('OFFICE_FORMAT');
  const path = `/work.${format}`;
  const copy = new Uint8Array(bytes);
  return {
    search: `?${new URLSearchParams({ file_path: path })}`,
    arguments: ['local', path] as const,
    preRun(module: OnlineModule) { module.FS.writeFile(path, copy); },
  };
}
