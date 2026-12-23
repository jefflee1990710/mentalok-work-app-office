import { expect, test } from 'bun:test';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { probeOffice, withOfficeCopy } from '../runtime/local.js';

test('failed save never acknowledges or advances WOPI version', async () => {
  await withOfficeCopy('docx',Uint8Array.of(1),16,async (source,token) => {
    const query = `?access_token=${token}`;
    const result = await fetch(source+'/contents'+query,{method:'POST',headers:{'X-WOPI-Override':'PUT'},body:'new'});
    expect(result.status).toBe(409);
    expect(await (await fetch(source+query)).json()).toMatchObject({Version:'1',Size:1});
  },'local',async () => { throw Error('conflict'); });
});

import { useLocalWasm } from '../runtime/preview.js';

test('development provider routes slides to prebuilt CODE, never to the incompatible nightly', () => {
  expect(useLocalWasm('docx')).toBe(true);
  expect(useLocalWasm('xlsx')).toBe(true);
  expect(useLocalWasm('pptx')).toBe(false);
});

const formats = ['docx', 'xlsx', 'pptx'];
test('native probe resolves all three edit actions and stops the service even on invalid discovery', async () => {
  for (const path of ['/browser/hash/cool.html?', '//outside.invalid/browser/hash/cool.html?']) {
    const server = createServer((req, res) => {
      expect(req.url).toBe('/hosting/discovery');
      res.end(`<wopi-discovery><net-zone name="external-http"><app>${formats.map(ext => `<action name="edit" ext="${ext}" urlsrc="http://${req.headers.host}${path}&lt;ui=UI_LLCC&amp;&gt;"/>`).join('')}</app></net-zone></wopi-discovery>`);
    });
    const probe = probeOffice(port => {
      server.listen(port, '127.0.0.1');
      return async () => { server.close(); await once(server, 'close'); };
    });
    if (path.startsWith('//')) await expect(probe).rejects.toThrow('editor');
    else expect(Object.keys(await probe)).toEqual(formats);
    expect(server.listening).toBe(false);
  }
});

test('temporary WOPI copy limits access to one file, saves a bounded revision and closes', async () => {
  const original = new Uint8Array([1]);
  let endpoint = '';
  const result = await withOfficeCopy('docx', original, 2, async (source, token) => {
    expect((await fetch(source)).status).toBe(403);
    const query = `?access_token=${token}`;
    endpoint = source + '/contents' + query;
    expect((await fetch(source + '/other' + query)).status).toBe(404);
    expect(await (await fetch(source + query)).json()).toMatchObject({ BaseFileName:'document.docx', Version:'1', Size:1 });
    const save = (body:string) => fetch(endpoint, { method:'POST', headers:{'X-WOPI-Override':'PUT'}, body });
    expect((await save('ab')).status).toBe(200);
    expect((await save('abc')).status).toBe(413);
    expect(await (await fetch(endpoint)).text()).toBe('ab');
    expect(await (await fetch(source + query)).json()).toMatchObject({ Version:'2', Size:2 });
  });
  expect(new TextDecoder().decode(result)).toBe('ab');
  expect(original[0]).toBe(1);
  await expect(fetch(endpoint)).rejects.toThrow();
});
