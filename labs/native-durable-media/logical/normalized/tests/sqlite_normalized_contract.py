"""Actual desktop SQLite DDL/transaction proof, not Android adapter execution."""
import json,os,pathlib,re,sqlite3,subprocess,sys,tempfile,uuid
DDL=[json.loads(s) for s in re.findall(r'^\s*("(?:CREATE TABLE|CREATE INDEX)[^"]+")', (pathlib.Path(__file__).parent.parent/'src/lab/bookhaven/logical/NormalizedSchema.java').read_text(),re.M)]
def open_db(path):
    c=sqlite3.connect(path,isolation_level=None);c.execute('PRAGMA foreign_keys=ON');assert c.execute('PRAGMA journal_mode=DELETE').fetchone()[0]=='delete';c.execute('PRAGMA synchronous=FULL');return c
def midkill(path,phase):
    c=open_db(path);c.execute('BEGIN IMMEDIATE')
    if phase=='stage':
        c.execute("UPDATE entries SET title='wrong interrupted stage' WHERE position=0")
    elif phase=='activate':
        c.execute("UPDATE migration_intent SET phase='ACTIVE',activated_revision=2");c.execute("UPDATE authority SET mode='ACTIVE',revision=2")
    os._exit(93)
if len(sys.argv)>1:midkill(sys.argv[1],sys.argv[2])
with tempfile.TemporaryDirectory(prefix='normalized-sqlite-') as temp:
    p=str(pathlib.Path(temp)/'lab.sqlite');c=open_db(p)
    for ddl in DDL:c.execute(ddl)
    c.execute("INSERT INTO authority VALUES(1,0,'EMPTY',NULL)")
    c.execute('BEGIN IMMEDIATE');digest='a'*64;media=str(uuid.uuid4())
    c.execute("INSERT INTO media VALUES(?,?,?,?)",(media,'b'*64,'pdf',25))
    ids=[]
    for i in range(1200):
        entry,inc=str(uuid.uuid4()),str(uuid.uuid4());ids.append(entry)
        meta=json.dumps({'legacy':'x'*1024})
        c.execute("INSERT INTO entries VALUES(?,?,?,?,?,'LIVE',NULL,?)",(entry,inc,f'Book {i}', 'pdf',meta,i))
        c.execute('INSERT INTO refs VALUES(?,?,?)',(entry,'source',media))
        c.execute('INSERT INTO aliases VALUES(?,?,?)',(entry,0,'alias-'+str(i)))
        c.execute('INSERT INTO collections VALUES(?,?,?)',(entry,0,'Collection'))
        c.execute('INSERT INTO progress VALUES(?,?,?)',(entry,i,'{"notes":["n"],"marks":[1]}'))
        c.execute('INSERT INTO notes VALUES(?,?,?)',(entry,0,'["n"]'));c.execute('INSERT INTO bookmarks VALUES(?,?,?)',(entry,0,'[1]'))
    c.execute("INSERT INTO migration_intent VALUES(1,?,'SHADOW',1,NULL)",(digest,))
    assert c.execute("UPDATE authority SET mode='SHADOW',revision=1,export_digest=? WHERE revision=0",(digest,)).rowcount==1;c.execute('COMMIT')
    assert c.execute('SELECT count(*),sum(length(metadata)) FROM entries').fetchone()[0]==1200
    assert c.execute('SELECT sum(length(metadata)) FROM entries').fetchone()[0]>512*1024
    assert c.execute('SELECT count(*) FROM media').fetchone()==(1,) and c.execute('SELECT count(*) FROM refs').fetchone()==(1200,)
    c.close()
    for phase in ('stage','activate'):
        child=subprocess.run([sys.executable,__file__,p,phase]);assert child.returncode==93
        c=open_db(p);assert c.execute('SELECT revision,mode FROM authority').fetchone()==(1,'SHADOW')
        assert c.execute('SELECT title FROM entries WHERE position=0').fetchone()==('Book 0',)
        assert c.execute('SELECT phase,activated_revision FROM migration_intent').fetchone()==('SHADOW',None);c.close()
    c=open_db(p);c.execute('BEGIN IMMEDIATE');assert c.execute("UPDATE authority SET mode='ACTIVE',revision=2 WHERE revision=1").rowcount==1;c.execute("UPDATE migration_intent SET phase='ACTIVE',activated_revision=2");c.execute('COMMIT')
    assert c.execute("SELECT entry_id,page FROM entries JOIN progress USING(entry_id) WHERE phase='LIVE' ORDER BY position LIMIT 5 OFFSET 1195").fetchall()==[(ids[i],i) for i in range(1195,1200)]
    assert c.execute("UPDATE authority SET revision=3 WHERE revision=1").rowcount==0
    try:c.execute('DELETE FROM media WHERE media_id=?',(media,));raise AssertionError('Deleted live shared media')
    except sqlite3.IntegrityError:pass
    try:c.execute("INSERT INTO media VALUES(?,?,?,?)",(str(uuid.uuid4()),'c'*64,'image/png',8388609));raise AssertionError('Profile quota bypass')
    except sqlite3.IntegrityError:pass
    c.execute('BEGIN IMMEDIATE');c.execute("UPDATE entries SET phase='RETIRED' WHERE entry_id=?",(ids[0],));assert c.execute("UPDATE authority SET revision=3 WHERE revision=2").rowcount==1;c.execute('COMMIT')
    assert c.execute('SELECT count(*) FROM refs WHERE media_id=?',(media,)).fetchone()==(1200,)
    assert c.execute('SELECT page FROM progress WHERE entry_id=?',(ids[0],)).fetchone()==(0,)
    assert c.execute('PRAGMA quick_check').fetchone()==('ok',) and not c.execute('PRAGMA foreign_key_check').fetchall()
    c.close()
    print('PASS actual SQLite DDL',sqlite3.sqlite_version,'1200 entries >512KiB metadata, shared media unique, stage/activation process rollback, CAS, pagination, FK/profile limits, retained retirement.')
