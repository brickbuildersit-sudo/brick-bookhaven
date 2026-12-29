"""Actual host SQLite: opt-in fixed witnesses, migration/rollback, indexed timings.
Synthetic row receipts here are SHA256(raw fixture JSON), not Java receipt proof.
"""
import hashlib
import importlib.util
import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import time
import tempfile

ROOT=Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location("v2test",ROOT/'tests/sqlite_contract.py')
v2=importlib.util.module_from_spec(spec)
spec.loader.exec_module(v2)
SCHEMA=ROOT/'witness/witness-schema.sql'
KEY='entry_id=? AND incarnation=? AND source_id=?'
PAGE_QUERY='SELECT * FROM lab_transcript_v3_witness WHERE '+KEY+' AND page=?'
COLS='entry_id,incarnation,source_id,page,text_pages,char_count,ocr_pages,ocr_attempted,ocr_low,ocr_unknown,language,detected_language,status,receipt,prior_receipt'
PREFIX='SELECT COUNT(*),SUM(narrable),SUM(chars),SUM(extraction=\'OCR\'),SUM(extraction!=\'NATIVE\'),SUM(CASE WHEN extraction=\'OCR\' AND confidence<75 THEN 1 ELSE 0 END),SUM(CASE WHEN extraction=\'OCR\' AND confidence IS NULL THEN 1 ELSE 0 END) FROM lab_transcript_v2_pages WHERE '+KEY+' AND page<=?'
OWNER=v2.OWNER
checks=0
def check(ok,msg):
    global checks
    if not ok:raise AssertionError(msg)
    checks+=1
def deny(fn,exception=sqlite3.IntegrityError):
    try:fn()
    except exception:check(True,'denial');return
    raise AssertionError('Expected refusal')
def execute_schema(db):
    partial=''
    for line in SCHEMA.read_text().splitlines(keepends=True):
        partial+=line
        if sqlite3.complete_statement(partial):
            db.execute(partial);partial=''
    assert not partial.strip()
def manifest(db):
    return db.execute("SELECT type,name,sql FROM sqlite_master WHERE name GLOB 'lab_transcript_v3_*' ORDER BY type,name").fetchall()
def admit(db):
    reference=sqlite3.connect(':memory:',isolation_level=None);v2.apply_schema(reference);execute_schema(reference)
    expected=manifest(reference);reference.close();actual=manifest(db)
    if actual and actual!=expected:raise ValueError('Witness schema mismatch')
    execute_schema(db)
    if manifest(db)!=expected:raise ValueError('Witness schema incomplete')
def read(db,owner,n):
    return db.execute(PAGE_QUERY,(*owner,n)).fetchone()
def rows(db,owner):
    return db.execute('SELECT page,extraction,confidence,regions,narrable,chars,language,detected_language,document,receipt FROM lab_transcript_v2_pages WHERE '+KEY+' ORDER BY page',owner)
def cursor_of(db,owner):
    return db.execute('SELECT done,text_pages,char_count,ocr_pages,ocr_attempted,ocr_low,ocr_unknown,language,detected_language,status,source_pages FROM lab_transcript_v2_heads WHERE '+KEY,owner).fetchone()
def backfill(db,owner,kill_after=None):
    admit(db);h=cursor_of(db,owner)
    if h is None:raise ValueError('Head absent')
    total=h[-1]
    text=chars=ocr=attempted=low=unknown=done=0;previous='';detected=''
    for p,e,c,r,n,k,lang,d,doc,digest in rows(db,owner):
        if p!=done+1 or p>total or hashlib.sha256(doc.encode()).hexdigest()!=digest:raise ValueError('Fixture receipt/order corrupted')
        if detected and d!=detected:raise ValueError('Detected language drift')
        done=p;text+=n;chars+=k;ocr+=int(e=='OCR');attempted+=int(e!='NATIVE');low+=int(e=='OCR' and c is not None and c<75);unknown+=int(e=='OCR' and c is None);detected=d
        status='PREPARING' if done<total else 'READY' if text else 'NO_TEXT'
        witness=(*owner,p,text,chars,ocr,attempted,low,unknown,lang,d,status,digest,previous)
        old=read(db,owner,p)
        if old is None:db.execute('INSERT INTO lab_transcript_v3_witness('+COLS+') VALUES('+','.join('?'*len(witness))+')',witness)
        elif old!=witness:raise ValueError('Existing witness mismatch')
        previous=digest
        if kill_after==p:
            os_exit=__import__('os')._exit;os_exit(77)
    if done!=h[0] or (done and (done,text,chars,ocr,attempted,low,unknown,lang,detected,status)!=h[:-1]):raise ValueError('Head projection mismatch')
    return done
def migrate(db,owner):
    db.execute('BEGIN IMMEDIATE')
    try:
        n=backfill(db,owner);db.execute('COMMIT');return n
    except BaseException:
        db.execute('ROLLBACK');raise
def setup(path,n,owner=OWNER):
    db=v2.open_db(path);db.execute('BEGIN IMMEDIATE');v2.apply_schema(db);v2.head(db,n,owner);db.execute('COMMIT');return db
def add_rows(db,owner,n):
    db.execute('BEGIN IMMEDIATE')
    for i in range(1,n+1):
        if i%3==0:v2.row(db,i,'EMPTY',None,0,0,0,owner)
        elif i%2==0:v2.row(db,i,'OCR',74,2,1,11,owner)
        else:v2.row(db,i,'NATIVE',None,0,1,10,owner)
    db.execute('COMMIT')
def snapshot(db,owner):
    return tuple(rows(db,owner))
def explain(db):
    return [x[3] for x in db.execute('EXPLAIN QUERY PLAN '+PAGE_QUERY,(*OWNER,1200))]
def measure(db,n=1200):
    old=[];new=[]
    def prefix(p):
        db.execute(PREFIX,(*OWNER,p)).fetchone()
        db.execute('SELECT language,detected_language FROM lab_transcript_v2_pages WHERE '+KEY+' AND page=?',(*OWNER,p)).fetchone()
    def witness(p):read(db,OWNER,p)
    for cycle in range(3):
        # Alternate order by cycle, same row sequence and warmed DB.
        variants=[(old,prefix),(new,witness)] if cycle%2==0 else [(new,witness),(old,prefix)]
        for times,fn in variants:
            for p in range(1,n+1):
                before=time.perf_counter_ns();fn(p)
                if p>1:fn(p-1)
                times.append(time.perf_counter_ns()-before)
    def stat(values):
        ordered=sorted(values);return {'samples':len(values),'p50_us':round(ordered[int(.50*(len(ordered)-1))]/1000,3),'p95_us':round(ordered[int(.95*(len(ordered)-1))]/1000,3)}
    return {'old_prefix':stat(old),'indexed_witness':stat(new)}
def child(path,mode):
    db=v2.open_db(path);db.execute('BEGIN IMMEDIATE')
    if mode=='migrate':
        backfill(db,OWNER,kill_after=2)
    elif mode=='append':
        v2.row(db,3,'OCR',74,2)
        __import__('os')._exit(77)
    raise AssertionError('Unreached kill')
def main():
    with tempfile.TemporaryDirectory() as temp:
        path=str(Path(temp)/'long.sqlite');db=setup(path,1200);add_rows(db,OWNER,1200)
        before=snapshot(db,OWNER);head=cursor_of(db,OWNER)
        check(migrate(db,OWNER)==1200,'streaming migration')
        check(migrate(db,OWNER)==1200,'idempotent migration')
        check(snapshot(db,OWNER)==before and cursor_of(db,OWNER)==head,'V2 rows/head unchanged')
        check(db.execute('SELECT count(*) FROM lab_transcript_v3_witness').fetchone()==(1200,),'1200 witnesses')
        check(read(db,OWNER,1200)[-3]=='READY','final witness')
        check(read(db,OWNER,1200)[-2]==before[-1][-1] and read(db,OWNER,1200)[-1]==before[-2][-1],'exact latest and predecessor')
        plan=explain(db);check(any('SEARCH' in row and 'page=?' in row for row in plan) and not any('SCAN' in row for row in plan),'exact composite index plan')
        stats=measure(db)
        deny(lambda:db.execute("UPDATE lab_transcript_v3_witness SET char_count=0"))
        deny(lambda:db.execute("DELETE FROM lab_transcript_v3_witness"))
        deny(lambda:db.execute("INSERT OR REPLACE INTO lab_transcript_v3_witness VALUES("+','.join('?'*15)+")",read(db,OWNER,1)))
        check(db.execute('PRAGMA quick_check').fetchone()==('ok',) and not db.execute('PRAGMA foreign_key_check').fetchall(),'integrity')
        db.close()
        # Incremental profile: two pages exist before migration, trigger atomically captures future append.
        partial=str(Path(temp)/'partial.sqlite');db=setup(partial,4);v2.row(db,1);v2.row(db,2);db.close()
        killed=subprocess.run([sys.executable,__file__,'--child',partial,'migrate'])
        check(killed.returncode==77,'migration process loss')
        db=v2.open_db(partial);check(not manifest(db) and cursor_of(db,OWNER)[0]==2,'migration schema+rows rollback')
        check(migrate(db,OWNER)==2,'migration retry');db.close()
        killed=subprocess.run([sys.executable,__file__,'--child',partial,'append'])
        check(killed.returncode==77,'append process loss')
        db=v2.open_db(partial)
        check(cursor_of(db,OWNER)[0]==2 and read(db,OWNER,3) is None and len(snapshot(db,OWNER))==2,'page/head/witness rollback together')
        v2.row(db,3,'OCR',74,2);v2.row(db,4,'OCR',None,1)
        check(cursor_of(db,OWNER)[0]==4 and read(db,OWNER,4)[-3]=='READY','nested trigger captures later append')
        check(read(db,OWNER,4)[-1]==read(db,OWNER,3)[-2],'predecessor link')
        check(read(db,OWNER,4)[9]==1,'unknown confidence counter')
        check(migrate(db,OWNER)==4,'replay after appends');db.close()
        # Corrupt V2 source receipt, not normal writable V2 operation. Validator fails atomically.
        bad=str(Path(temp)/'bad.sqlite');db=setup(bad,3);v2.row(db,1)
        doc='{"synthetic":true,"sourcePage":2}'
        db.execute('INSERT INTO lab_transcript_v2_pages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',(*OWNER,2,'NATIVE',None,0,1,10,'es','es',doc,'0'*64))
        bad_before=snapshot(db,OWNER);bad_head=cursor_of(db,OWNER)
        deny(lambda:migrate(db,OWNER),ValueError)
        check(not manifest(db) and snapshot(db,OWNER)==bad_before and cursor_of(db,OWNER)==bad_head,'corrupt receipt rollback v3 schema/rows')
        db.close()
        # Missing predecessor or forged cursor rejection from DB itself.
        guard=str(Path(temp)/'guard.sqlite');db=setup(guard,3);v2.row(db,1);v2.row(db,2);db.execute('BEGIN IMMEDIATE');admit(db);db.execute('COMMIT')
        fake=(*OWNER,2,2,20,0,0,0,0,'es','es','PREPARING',snapshot(db,OWNER)[-1][-1],snapshot(db,OWNER)[0][-1])
        deny(lambda:db.execute('INSERT INTO lab_transcript_v3_witness('+COLS+') VALUES('+','.join('?'*15)+')',fake))
        # Capture with no verified historical predecessor must rollback entire new page append.
        deny(lambda:v2.row(db,3,'NATIVE'))
        check(cursor_of(db,OWNER)[0]==2 and len(snapshot(db,OWNER))==2 and not read(db,OWNER,3),'migration incomplete fail closed')
        db.close()
        print(json.dumps({'checks':checks,'sqlite':sqlite3.sqlite_version,'query_plan':plan,'latency_host_only':stats,'android':'NOT_RUN'},indent=2))
if __name__=='__main__':
    if len(sys.argv)>1:child(sys.argv[2],sys.argv[3])
    else:main()
