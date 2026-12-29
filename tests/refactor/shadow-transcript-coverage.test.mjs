// Actual SQLite executes the exact Java coverage SQL/DDL. Host query oracle,
// not Android SQLite runtime or a substitute for the typed sealed-page parser.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
const root=new URL('../../android-build/src/lab/bookhaven/logical/',import.meta.url);
const src=readFileSync(new URL('CatalogTranscriptStore.java',root),'utf8');
const normalized=readFileSync(new URL('NormalizedSchema.java',root),'utf8');
const journal=readFileSync(new URL('ProductMigrationJournal.java',root),'utf8');
const ddl=s=>[...s.matchAll(/^\s*("(?:CREATE TABLE |CREATE TRIGGER |CREATE INDEX ).*?"),?\s*$/gm)].map(m=>JSON.parse(m[1]));
const method=(name,next)=>src.slice(src.indexOf(name),src.indexOf(next,src.indexOf(name)+1));
const queries=s=>[...s.matchAll(/exists\(("(?:SELECT .*?)")/g)].map(m=>JSON.parse(m[1]));
const authority=queries(method('private boolean shadowAuthority','private boolean shadowHeadsOwned'))[0];
const owners=queries(method('private boolean shadowHeadsOwned','private boolean shadowPageCoverage'))[0];
const pages=queries(method('private boolean shadowPageCoverage','boolean shadowCoverage'));
assert.equal(pages.length,4);
const journalDdl=JSON.parse(journal.match(/execSQL\(("(?:CREATE TABLE IF NOT EXISTS product_migration_journal.*?)")\)/)[1]);
const hash='a'.repeat(64),other='b'.repeat(64);
const entry='11111111-1111-4111-8111-111111111111',inc='22222222-2222-4222-8222-222222222222',media='33333333-3333-4333-8333-333333333333';
function db(){
 const d=new DatabaseSync(':memory:');d.exec('PRAGMA foreign_keys=ON');
 for(const query of [...ddl(normalized),...ddl(src),journalDdl])d.exec(query);
 d.prepare("INSERT INTO authority VALUES(1,1,'SHADOW',?)").run(hash);
 d.prepare("INSERT INTO product_migration_journal VALUES(1,?,?,?,'COPYING')").run(hash,hash,hash);
 d.exec('INSERT INTO lab_transcript2_quota VALUES(1,0,0)');
 return d;
}
function has(d,q,...args){return !!d.prepare(q).get(...args);}
function coverage(d,exportSha=hash,revision='1'){
 if(!has(d,authority,revision,exportSha)||has(d,owners)||pages.some(q=>has(d,q)))return false;
 for(const table of ['stage','chunks','migration'])if(has(d,'SELECT 1 FROM lab_transcript2_'+table+' LIMIT 1'))return false;
 if(has(d,"SELECT 1 FROM sqlite_master WHERE type='table' AND name='lab_transcript_pages'")&&has(d,'SELECT 1 FROM lab_transcript_pages LIMIT 1'))return false;
 const q=d.prepare('SELECT used,reserved FROM lab_transcript2_quota').get();
 const total=(table,column)=>d.prepare('SELECT COALESCE(sum('+column+'),0) AS n FROM lab_transcript2_'+table).get().n;
 return q.reserved===0&&q.used===total('heads','used')&&q.used===total('pages','total');
}
function addHead(d,incarnation=inc){
 d.prepare("INSERT INTO entries VALUES(?,?,?,'pdf','{}','LIVE',NULL,0)").run(entry,inc,'fixture');
 d.prepare("INSERT INTO media VALUES(?,?,'pdf',50000)").run(media,hash);
 d.prepare("INSERT INTO refs VALUES(?,'source',?)").run(entry,media);
 d.prepare('INSERT INTO lab_transcript2_heads(entry_id,incarnation,source_id,source_hash,source_size,pages) VALUES(?,?,?,?,50000,2)').run(entry,incarnation,media,hash);
}
function seal(d){
 d.prepare("INSERT INTO lab_transcript2_pages VALUES(?,?,?,1,3,?,?,?,'native',NULL,0,1,3,1,0,'es',1,3,0,0,0,0,3,'')").run(entry,inc,media,hash,hash,'');
 d.prepare('INSERT INTO lab_transcript2_sealed VALUES(?,?,?,1,0,?,?)').run(entry,inc,media,hash,Buffer.from('abc'));
 d.exec('UPDATE lab_transcript2_heads SET done=1,used=3,text_pages=1,chars=3;UPDATE lab_transcript2_quota SET used=3');
}
test('empty and owned contiguous sealed shadow; COPYING or SEALED exact identity',()=>{
 const d=db();try{
  assert.equal(coverage(d),true);assert.equal(coverage(d,other),false);assert.equal(coverage(d,hash,'2'),false);
  addHead(d);assert.equal(coverage(d),true);seal(d);assert.equal(coverage(d),true);
  d.exec("UPDATE product_migration_journal SET phase='SEALED'");assert.equal(coverage(d),true);
  d.exec("UPDATE authority SET mode='ACTIVE'");assert.equal(coverage(d),false);
 }finally{d.close();}
});
test('wrong incarnation, source hash, retired head, and orphan in empty catalog denied',()=>{
 for(const mutate of [
  d=>d.exec("UPDATE lab_transcript2_heads SET incarnation='stale'"),
  d=>d.prepare('UPDATE lab_transcript2_heads SET source_hash=?').run(other),
  d=>d.exec("UPDATE entries SET phase='RETIRED'"),
  d=>{d.exec('PRAGMA foreign_keys=OFF;DELETE FROM refs;DELETE FROM entries;DELETE FROM media;PRAGMA foreign_keys=ON');}
 ]){const d=db();try{addHead(d);mutate(d);assert.equal(coverage(d),false);}finally{d.close();}}
});
test('extra/missing sealed chunk, mismatched cursor, outstanding stage and quota denied',()=>{
 for(const mutate of [
  d=>d.prepare('INSERT INTO lab_transcript2_sealed VALUES(?,?,?,1,1,?,?)').run(entry,inc,media,hash,Buffer.from('x')),
  d=>d.exec('UPDATE lab_transcript2_heads SET done=0,text_pages=0'),
  d=>d.exec('UPDATE lab_transcript2_quota SET used=4'),
  d=>d.prepare('INSERT INTO lab_transcript2_stage(entry_id,incarnation,source_id,token,revision,epoch,page,total,digest) VALUES(?,?,?,?,1,1,2,3,?)').run(entry,inc,media,'token',hash),
  d=>{d.exec('DROP TRIGGER lab_transcript2_sealed_delete');d.exec('DELETE FROM lab_transcript2_sealed');}
 ]){const d=db();try{addHead(d);seal(d);assert.equal(coverage(d),true);mutate(d);assert.equal(coverage(d),false);}finally{d.close();}}
});
test('legacy rows cannot hide behind an empty shadow root',()=>{
 const d=db();try{d.exec('CREATE TABLE lab_transcript_pages(x INTEGER);INSERT INTO lab_transcript_pages VALUES(1)');assert.equal(coverage(d),false);}finally{d.close();}
});
