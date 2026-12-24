import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';
test('approved safe V2 email contains exactly three inline art CIDs and public landing link, never private key or address',async()=>{
 const html=await readFile(new URL('../email-v2.template.html',import.meta.url),'utf-8');
 assert.deepEqual([...new Set(html.match(/cid:bookhaven-[a-z-]+/g))].sort(),['cid:bookhaven-envelope','cid:bookhaven-gift-bottom','cid:bookhaven-gift-top']);
 assert.match(html,/\{\{RECIPIENT_NAME\}\}/);assert.match(html,/\{\{SENDER_NAME\}\}/);assert.match(html,/\[REEMPLAZAR POR LA CLAVE PRIVADA\]/);
 assert.match(html,/Una pequeña magia para ti/);assert.match(html,/LA LLAVE DE TU REGALO/);assert.match(html,/Abrir mi regalo/);
 const remote=[...html.matchAll(/https?:\/\/[^"<>\s]+/g)].map(x=>x[0]);assert.ok(remote.length);assert.ok(remote.every(v=>v==='https://brick-bookhaven.brick-ai-os.workers.dev/'));
 assert.doesNotMatch(html,/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|-----BEGIN .*PRIVATE KEY-----|<script|data:image\//i);
});
