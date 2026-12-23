/** @module office/runtime/local — Bun host only, never imported by the Web guests. */
import { DOMParser } from '@xmldom/xmldom';
import { setTimeout as delay } from 'node:timers/promises';

const formats = ['docx', 'xlsx', 'pptx'] as const;
type Format = typeof formats[number];
const hostname = '127.0.0.1';

// Discovery templates contain optional WOPI placeholders. Keep only the local editor path.
function editors(xml: string, origin: string) {
  if (/<!DOCTYPE/i.test(xml)) throw new Error('Invalid discovery');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const actions = Array.from(doc.getElementsByTagName('action'));
  return Object.fromEntries(formats.map(ext => {
    const edit = actions.find(a => a.getAttribute('ext') === ext && a.getAttribute('name') === 'edit');
    const src = edit?.getAttribute('urlsrc')?.split('?')[0];
    if (!src?.startsWith(`${origin}/`) || !/^\/browser\/[\w.-]+\/cool\.html$/.test(src.slice(origin.length))) {
      throw new Error(`Missing or non-local editor: ${ext}`);
    }
    return [ext, src];
  }));
}

function launch(port: number) {
  const child = Bun.spawn(['coolwsd', `--port=${port}`, '--o:net.listen=loopback', '--o:net.proto=IPv4',
    '--o:ssl.enable=false', '--o:ssl.termination=false', '--o:admin_console.enable=false',
    '--o:storage.filesystem[@allow]=false'], { stdout:'ignore', stderr:'ignore' });
  return async () => {
    if (child.exitCode !== null) throw new Error('coolwsd exited during discovery');
    child.kill();
    const timer = setTimeout(() => child.kill('SIGKILL'), 5000);
    try { await child.exited; } finally { clearTimeout(timer); }
  };
}

// A readiness check only: never forward a file or access token to a probed port.
export async function probeOffice(start = launch, assignedPort?:number) {
  const reservation = assignedPort ? undefined : Bun.listen({ hostname, port:0, socket:{ data() {} } });
  const port = assignedPort ?? reservation!.port;
  reservation?.stop(true);
  const origin = `http://${hostname}:${port}`;
  const stop = start(port);
  try {
    for (let attempt = 0; attempt < 60; attempt++) {
      const response = await fetch(`${origin}/hosting/discovery`, {
        redirect:'manual', signal:AbortSignal.timeout(1000),
      }).catch(() => null);
      if (response?.ok) return editors(await response.text(), origin);
      if (response) throw new Error(`Discovery HTTP ${response.status}`);
      await delay(200);
    }
    throw new Error('Office discovery timed out');
  } finally { await stop(); }
}

// Single editor, single in-memory copy. The host decides whether to export after closing.
export async function withOfficeCopy(ext: Format, input: Uint8Array, limit: number,
  edit: (source: string, token: string) => Promise<void>, transport: 'local' | 'colima' = 'local', save?: (bytes:Uint8Array)=>Promise<void>) {
  // Lima maps this guest address to macOS loopback; never bind the broker to the LAN.
  const callback = transport === 'colima' ? '192.168.5.2' : hostname;
  if (!formats.includes(ext) || !Number.isSafeInteger(limit) || !input.length || input.length > limit) {
    throw new Error('Invalid Office copy');
  }
  const token = crypto.randomUUID();
  const path = `/wopi/files/${crypto.randomUUID()}`;
  let bytes = new Uint8Array(input);
  let version = 1, saving = false;
  const server = Bun.serve({ hostname, port:0, development:false, maxRequestBodySize:limit,
    async fetch(req, host) {
      const url = new URL(req.url);
      if (req.headers.get('host') !== `${callback}:${host.port}` || url.searchParams.get('access_token') !== token) {
        return new Response(null, { status:403 });
      }
      if (url.pathname === path && req.method === 'GET') {
        return Response.json({ BaseFileName:`document.${ext}`, Size:bytes.length, Version:String(version),
          OwnerId:'local', UserId:'local', UserFriendlyName:'Local', UserCanWrite:true, SupportsUpdate:true,
          SupportsLocks:false, DisablePrint:true, DisableExport:true, DisableCopy:true });
      }
      if (url.pathname !== `${path}/contents`) return new Response(null, { status:404 });
      if (req.method === 'GET') return new Response(bytes, { headers:{ 'Cache-Control':'no-store' } });
      if (req.method !== 'POST' || req.headers.get('X-WOPI-Override') !== 'PUT') return new Response(null, { status:405 });
      const previous = version;
      const next = new Uint8Array(await req.arrayBuffer());
      if (!next.length || next.length > limit) return new Response(null, { status:413 });
      if (saving || previous !== version) return new Response(null, { status:409 });
      saving = true;
      try { await save?.(next); }
      catch { return new Response(null,{status:409}); }
      finally { saving = false; }
      bytes = next;
      return new Response(null, { headers:{ 'X-WOPI-ItemVersion':String(++version) } });
    },
  });
  try {
    await edit(`http://${callback}:${server.port}${path}`, token);
    return bytes;
  } finally { await server.stop(true); }
}

if (import.meta.main) console.log(Object.keys(await probeOffice()));
