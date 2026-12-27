"""Actual desktop SQLite receipt-schema and process interruption proof; not Android Java runtime."""
import json, pathlib, re, sqlite3, subprocess, sys, tempfile, os
schema=(pathlib.Path(__file__).parent.parent/'src/lab/bookhaven/logical/NormalizedSchema.java').read_text()
ddl=[json.loads(s) for s in re.findall(r'^\s*("(?:CREATE TABLE|CREATE INDEX)[^"]+")',schema,re.M)]
receipt=json.loads(re.search(r'RECEIPTS=("[^"]+")',schema).group(1))
E='11111111-1111-4111-8111-111111111111'
I='22222222-2222-4222-8222-222222222222'
O='33333333-3333-4333-8333-333333333333'
DIGEST='a'*64
RECORD='{"text":{"marks":[{"block":"b1","offset":0}]}}'
def open_db(path):
    c=sqlite3.connect(path,isolation_level=None);c.execute('PRAGMA foreign_keys=ON')
    assert c.execute('PRAGMA journal_mode=DELETE').fetchone()[0]=='delete'
    c.execute('PRAGMA synchronous=FULL');return c
def update(c):
    c.execute('BEGIN IMMEDIATE')
    c.execute('UPDATE progress SET page=1,reader_record=? WHERE entry_id=?',(RECORD,E))
    assert c.execute('UPDATE authority SET revision=3 WHERE revision=2').rowcount==1
    c.execute('INSERT INTO reader_receipts VALUES(?,?,?,?,?,?,?)',(O,E,I,2,3,DIGEST,'text'))
def child(path,phase):
    c=open_db(path);update(c)
    if phase=='committed':c.execute('COMMIT')
    os._exit(93)
if len(sys.argv)>1:child(sys.argv[1],sys.argv[2])
with tempfile.TemporaryDirectory(prefix='receipt-sqlite-') as tmp:
    p=str(pathlib.Path(tmp)/'lab.sqlite');c=open_db(p)
    for statement in ddl:c.execute(statement)
    c.execute("INSERT INTO authority VALUES(1,2,'ACTIVE',?)",(DIGEST,))
    c.execute("INSERT INTO entries VALUES(?,?,?,?,?,'LIVE',NULL,0)",(E,I,'fixture','txt','{}'))
    c.execute("INSERT INTO progress VALUES(?,0,'{}')",(E,))
    c.execute("PRAGMA user_version=1")
    c.execute('BEGIN IMMEDIATE');c.execute(receipt);c.execute('PRAGMA user_version=2');c.execute('COMMIT')
    assert c.execute('PRAGMA user_version').fetchone()==(2,)
    c.close()
    assert subprocess.run([sys.executable,__file__,p,'pending']).returncode==93
    c=open_db(p);assert c.execute('SELECT revision FROM authority').fetchone()==(2,)
    assert c.execute('SELECT page,reader_record FROM progress').fetchone()==(0,'{}')
    assert c.execute('SELECT count(*) FROM reader_receipts').fetchone()==(0,);c.close()
    assert subprocess.run([sys.executable,__file__,p,'committed']).returncode==93
    c=open_db(p);assert c.execute('SELECT revision FROM authority').fetchone()==(3,)
    assert c.execute('SELECT page,reader_record FROM progress').fetchone()==(1,RECORD)
    assert c.execute('SELECT op_id,entry_id,incarnation,before_revision,after_revision,digest,kind FROM reader_receipts').fetchone()==(O,E,I,2,3,DIGEST,'text')
    c.execute('BEGIN IMMEDIATE')
    try:
        c.execute('UPDATE progress SET page=2')
        c.execute('INSERT INTO reader_receipts VALUES(?,?,?,?,?,?,?)',(O,E,I,3,4,DIGEST,'page'))
        raise AssertionError('Duplicate receipt accepted')
    except sqlite3.IntegrityError:c.execute('ROLLBACK')
    assert c.execute('SELECT page,reader_record FROM progress').fetchone()==(1,RECORD)
    assert c.execute('PRAGMA quick_check').fetchone()==('ok',) and not c.execute('PRAGMA foreign_key_check').fetchall()
    c.close()
    print('PASS desktop SQLite',sqlite3.sqlite_version,'v1->v2 additive receipt, actual process halt before and after COMMIT; revision+reader+receipt atomic; duplicate rollback')
