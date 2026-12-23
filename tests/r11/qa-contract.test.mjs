import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQAClient } from '../../prototype/qa/bookhaven-qa-client.mjs';

test('the lab fails closed before any live QA request', () => {
  assert.throws(() => createQAClient({ location: new URL('http://127.0.0.1:8765') }), /QA_NOT_SAME_ORIGIN/);
});
test('synthetic adapter exercises observed routes and does not send user books', async () => {
  const calls = [];
  const client = createQAClient({ transport: async (u, init) => {
    calls.push([u, init]);
    return Response.json({ synthetic: true });
  } });
  assert.equal(client.mode, 'synthetic');
  await client.request();
  await client.status();
  await client.index(1);
  await client.block(1, 2);
  await client.progress();
  await client.saveProgress({ chapter: 1, block: 2, paragraph: 3, revision: '9', book: 'unwanted' });
  assert.deepEqual(calls.map(([u, i]) => [u.split('sample%3A2')[1], i.method]), [['/request', 'POST'], ['/status','GET'], ['/index/1','GET'], ['/block/1/2','GET'], ['/progress','GET'], ['/progress','PUT']]);
  assert.ok(calls.every(([u, i]) => u.startsWith('/__bookhaven/audio/sample%3A2') && i.mode === 'same-origin' && i.credentials === 'same-origin' && i.redirect === 'error'));
  assert.equal(calls[0][1].body, undefined);
  assert.deepEqual(JSON.parse(calls.at(-1)[1].body), { chapter:1, block:2, paragraph:3, revision:'9' });
  assert.throws(() => client.block(1, 'foo'), TypeError);
  assert.throws(() => client.saveProgress({ chapter:1, block:2, paragraph:3, revision:'?' }), TypeError);
});
test('preserves QA stale revision and unauthorized responses without body leaks', async () => {
  for (const [status, error] of [[409,'STALE_PROGRESS'],[401,'SIGN_IN_REQUIRED']]) {
    const client = createQAClient({ transport:async () => Response.json({ error, more:'do not expose' }, { status }) });
    await assert.rejects(client.status(), e => e.status === status && e.message === error);
  }
});
