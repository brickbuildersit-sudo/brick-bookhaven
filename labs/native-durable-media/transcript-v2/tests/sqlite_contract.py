"""Actual SQLite execution on synthetic fixtures only, not Android or parser proof."""
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile

SCHEMA=Path(__file__).absolute().parent.parent/'normalized-schema.sql'
OWNER=('e1','i1','s1')
HASH='a'*64
# Retain the exact legacy table DDL of pinned LAB20.
OLD='CREATE TABLE lab_transcript_pages(entry_id TEXT NOT NULL,incarnation TEXT NOT NULL,source_id TEXT NOT NULL,source_hash TEXT NOT NULL,page INTEGER NOT NULL CHECK(page BETWEEN 1 AND 2),document TEXT NOT NULL,metadata TEXT NOT NULL,digest TEXT NOT NULL,PRIMARY KEY(entry_id,incarnation,source_id,page))'
count=0

def verify(condition, detail):
    global count
    if not condition:
        raise AssertionError(detail)
    count+=1

def open_db(path):
    db=sqlite3.connect(path,isolation_level=None)
    db.execute('PRAGMA foreign_keys=ON')
    db.execute('PRAGMA journal_mode=DELETE')
    db.execute('PRAGMA synchronous=FULL')
    return db

def execute_schema(db):
    # SQLite executescript commits implicitly; never use it for atomic migration.
    sql=''
    for line in SCHEMA.read_text().splitlines(keepends=True):
        sql+=line
        if sqlite3.complete_statement(sql):
            db.execute(sql)
            sql=''
    assert not sql.strip()

def schema_manifest(db):
    return db.execute("SELECT type,name,sql FROM sqlite_master WHERE name LIKE 'lab\\_transcript\\_v2\\_%' ESCAPE '\\' ORDER BY type,name").fetchall()

def apply_schema(db):
    # Existing tables must match exact canonical schema or fail closed.
    canonical=sqlite3.connect(':memory:',isolation_level=None)
    execute_schema(canonical)
    expected=schema_manifest(canonical);canonical.close()
    actual=schema_manifest(db)
    if actual and actual!=expected:
        raise RuntimeError('Existing v2 schema mismatch')
    execute_schema(db)
    if schema_manifest(db)!=expected:
        raise RuntimeError('v2 schema creation mismatch')

def head(db, total, owner=OWNER, **kwargs):
    vals={**dict(entry_id=owner[0],incarnation=owner[1],source_id=owner[2],source_hash=HASH,source_bytes=1000,source_pages=total,language='es'),**kwargs}
    return db.execute('INSERT INTO lab_transcript_v2_heads('+','.join(vals)+') VALUES('+','.join('?' for _ in vals)+')',tuple(vals.values()))

def row(db, page, extraction='NATIVE', confidence=None,regions=0,narrable=1,chars=10,owner=OWNER,doc=None,detected='es', sql='INSERT'):
    doc=doc if doc is not None else json.dumps({'sourcePage':page,'fixture':'typed validator test separate'},separators=(',',':'))
    # Opaque synthetic marker: production MUST use v2 Java canonical digest.
    receipt=hashlib.sha256(doc.encode()).hexdigest()
    db.execute(sql+' INTO lab_transcript_v2_pages VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',(*owner,page,extraction,confidence,regions,narrable,chars,'es',detected,doc,receipt))

def state(db,owner=OWNER):
    return db.execute('SELECT done,text_pages,char_count,ocr_pages,ocr_attempted,ocr_low,ocr_unknown,status FROM lab_transcript_v2_heads WHERE entry_id=? AND incarnation=? AND source_id=?',owner).fetchone()

def deny(fn):
    try:
        fn()
        raise AssertionError('Unexpected SQL admission')
    except sqlite3.IntegrityError:
        verify(True,'negative')

def child(path, case):
    db=open_db(path)
    db.execute('BEGIN IMMEDIATE')
    if case=='schema':
        apply_schema(db)
        head(db,4)
    elif case=='append':
        row(db,2,'OCR',74,2)
    else:
        assert False
    # Real abrupt process loss before transaction completion.
    os._exit(77)

def main():
    with tempfile.TemporaryDirectory() as scratch:
        path=str(Path(scratch)/'synthetic.sqlite')
        db=open_db(path)
        db.execute(OLD)
        old_doc=json.dumps({"version":1,"format":"pdf","sourcePage":1,"language":"es","extraction":"native","ocrConfidence":None,"ocrRegions":0,"blocks":[{"id":"p1-b0","kind":"paragraph","text":"Hola","sourcePage":1,"chapter":None,"offset":0,"sourceRef":None}],"chapters":[],"length":6},separators=(',',':'))
        old_meta=json.dumps({"schema":2,"total":2,"size":1000,"done":1,"textPages":[1],"emptyPages":0,"charCount":6,"language":"es","status":"preparing","ocrPages":[],"ocrAttemptedPages":0,"ocrLowConfidencePages":0,"error":""},separators=(',',':'))
        old=(*OWNER,HASH,1,old_doc,old_meta,hashlib.sha256((old_doc+'\n'+old_meta).encode()).hexdigest())
        db.execute('INSERT INTO lab_transcript_pages VALUES(?,?,?,?,?,?,?,?)',old)
        db.close()
        p=subprocess.run([sys.executable,__file__,'--child',path,'schema'])
        verify(p.returncode==77,'schema process kill occurred')
        db=open_db(path)
        verify(db.execute("SELECT count(*) FROM sqlite_master WHERE name='lab_transcript_v2_heads'").fetchone()==(0,),'schema rollback')
        verify(db.execute('SELECT * FROM lab_transcript_pages').fetchone()==old,'legacy unchanged')
        db.execute('BEGIN IMMEDIATE')
        apply_schema(db);head(db,4)
        db.execute('COMMIT')
        before=db.execute("SELECT name,sql FROM sqlite_master WHERE name LIKE 'lab_transcript_v2_%' ORDER BY name").fetchall()
        db.execute('BEGIN IMMEDIATE');apply_schema(db);db.execute('COMMIT')
        verify(db.execute("SELECT name,sql FROM sqlite_master WHERE name LIKE 'lab_transcript_v2_%' ORDER BY name").fetchall()==before,'idempotent additive schema')
        deny(lambda: head(db,4))
        deny(lambda: head(db,4,('e2','i2','s2'),source_pages=4.2))
        deny(lambda: head(db,4,('e2','i2','s2'),source_pages=1201))
        deny(lambda: head(db,4,('e2','i2','s2'),source_bytes=4194305))
        deny(lambda: head(db,4,('e2','i2','s2'),done=1))
        deny(lambda: row(db,2))
        deny(lambda: row(db,1,'NATIVE',80))
        deny(lambda: row(db,1,'OCR',-1,2))
        deny(lambda: row(db,1,'OCR',101,2))
        deny(lambda: row(db,1,'OCR',80,3))
        deny(lambda: row(db,1,'OCR',80,0))
        deny(lambda: row(db,1,'EMPTY',80,1))
        deny(lambda: row(db,1,owner=('e1','bad','s1')))
        deny(lambda: row(db,1,doc='x'*16385))
        deny(lambda: row(db,1,chars=16001))
        deny(lambda: row(db,1,chars=10.5))
        row(db,1)
        verify(state(db)==(1,1,10,0,0,0,0,'PREPARING'),'native commit')
        deny(lambda: row(db,1,sql='INSERT OR REPLACE'))
        deny(lambda: db.execute('UPDATE lab_transcript_v2_pages SET document=?',('forged',)))
        deny(lambda: db.execute('DELETE FROM lab_transcript_v2_pages'))
        deny(lambda: db.execute('UPDATE lab_transcript_v2_heads SET source_pages=5'))
        deny(lambda: db.execute('UPDATE lab_transcript_v2_heads SET done=0,text_pages=0,char_count=0'))
        deny(lambda: db.execute('DELETE FROM lab_transcript_v2_heads'))
        db.close()
        p=subprocess.run([sys.executable,__file__,'--child',path,'append'])
        verify(p.returncode==77,'page process kill occurred')
        db=open_db(path)
        verify(state(db)==(1,1,10,0,0,0,0,'PREPARING'),'cursor rollback after process loss')
        verify(db.execute('SELECT count(*) FROM lab_transcript_v2_pages').fetchone()==(1,),'row rollback')
        row(db,2,'OCR',74,2)
        row(db,3,'EMPTY',None,0,0,0)
        row(db,4,'OCR',None,1)
        verify(state(db)==(4,3,30,2,3,1,1,'READY'),'mixed final counters')
        deny(lambda: row(db,5))
        # Reopen and reconstruct arrays without cumulative copies. Query only the index flags.
        db.close();db=open_db(path)
        verify(state(db)==(4,3,30,2,3,1,1,'READY'),'cold reopen')
        verify(db.execute('SELECT page FROM lab_transcript_v2_pages WHERE entry_id=? AND incarnation=? AND source_id=? AND narrable=1 ORDER BY page',OWNER).fetchall()==[(1,),(2,),(4,)],'text projection')
        verify(db.execute("SELECT page FROM lab_transcript_v2_pages WHERE entry_id=? AND incarnation=? AND source_id=? AND extraction='OCR' ORDER BY page",OWNER).fetchall()==[(2,),(4,)],'OCR projection')
        # Real SQLite 1200 rows, variable page payloads, O(N) bytes. Not a performance benchmark.
        large=('e2','i2','s2')
        head(db,1200,large)
        db.execute('BEGIN IMMEDIATE')
        for i in range(1,1201):
            row(db,i,'OCR' if i%2==0 else 'NATIVE',80 if i%2==0 else None,2 if i%2==0 else 0,owner=large)
        db.execute('COMMIT')
        verify(state(db,large)==(1200,1200,12000,600,600,0,0,'READY'),'1200 exact pages')
        total=db.execute('SELECT sum(length(CAST(document AS BLOB))) FROM lab_transcript_v2_pages WHERE entry_id=?',(large[0],)).fetchone()[0]
        verify(total<1200*100,'no cumulative arrays')
        verify(db.execute('SELECT * FROM lab_transcript_pages').fetchone()==old,'legacy data unchanged')
        verify(db.execute('PRAGMA quick_check').fetchone()==('ok',),'integrity')
        tamper=sqlite3.connect(':memory:',isolation_level=None)
        tamper.execute('CREATE TABLE lab_transcript_v2_heads(junk TEXT)')
        try:
            apply_schema(tamper)
            raise AssertionError('Accepted wrong partial schema')
        except RuntimeError:
            verify(tamper.execute('SELECT count(*) FROM sqlite_master').fetchone()==(1,),'schema mismatch fails without mutation')
        tamper.close()
        verify(db.execute('PRAGMA foreign_key_check').fetchall()==[],'foreign keys')
        db.close()
    print('Transcript V2 SQLite',sqlite3.sqlite_version,count,'checks PASS incl two real process-loss rollbacks; Android NOT_RUN')

if __name__=='__main__':
    if len(sys.argv)>1:
        child(sys.argv[2],sys.argv[3])
    else:
        main()
