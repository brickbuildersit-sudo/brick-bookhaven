import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOriginalDriveClient } from '../../prototype/qa/bookhaven-original-drive.mjs';

test('original Drive client rejects other origins without sending requests', () => {
  for (const url of ['http://127.0.0.1:8765', 'https://brick-bookhaven-audiolibros-qa.brick-ai-os.workers.dev/']) {
    assert.throws(() => createOriginalDriveClient({ location: new URL(url) }), /DRIVE_NOT_SAME_ORIGIN/);
  }
});
test('catalog returns validated opaque records; read supports a controlled range', async () => {
  const calls = [];
  const client = createOriginalDriveClient({transport: async (url, opts) => {
    calls.push([url,opts]);
    return url.endsWith('/catalog') ? Response.json({books:[{id:'opaque-1',title:'PDF sintético',theme:'fondo',internal:'ignored'}]}) :
      new Response('%PDF', {status:206,headers:{'Content-Type':'application/pdf','Content-Range':'bytes 0-3/12'}});
  }});
  assert.deepEqual(await client.catalog(), [{id:'opaque-1',title:'PDF sintético',theme:'fondo'}]);
  const r=await client.pdf('opaque-1',{range:'bytes=0-3'});
  assert.equal(await r.text(),'%PDF');
  assert.deepEqual(calls.map(([u])=>u),['/__bookhaven/catalog','/__bookhaven/pdf/opaque-1']);
  assert.deepEqual(calls[1][1].headers,{Range:'bytes=0-3'});
  assert.ok(calls.every(([,o])=>o.method==='GET' && o.mode==='same-origin' && o.redirect==='error'));
  await assert.rejects(client.pdf('../unsafe'), TypeError);
  await assert.rejects(client.pdf('opaque-1',{range:'bytes=0-3,8-9'}), TypeError);
});
test('unauthorized catalog and non-PDF body fail closed', async () => {
  const rejected=createOriginalDriveClient({transport:async()=>new Response(null,{status:404})});
  await assert.rejects(rejected.catalog(), e=>e.status===404);
  const html=createOriginalDriveClient({transport:async()=>new Response('<html>')});
  await assert.rejects(html.pdf('safe'), /DRIVE_UNEXPECTED_CONTENT/);
});
