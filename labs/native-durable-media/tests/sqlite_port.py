"""Desktop real SQLite test adapter. Same schema, independently implements port contract.
Never used by Android APK or production; synthetic fixture data only.
"""
import json, os, pathlib, re, sqlite3, sys
root=pathlib.Path(sys.argv[1]);command=sys.argv[2];args=sys.argv[3:]
ddl=[json.loads(s) for s in re.findall(r'^\s*("(?:CREATE TABLE|CREATE INDEX)[^"]+")', (pathlib.Path(__file__).parent.parent/'src/lab/bookhaven/Schema.java').read_text(), re.M)]
dbfile=root/'authority.sqlite'
if not dbfile.exists() and (root/'media').exists() and any((root/'media').iterdir()):
    raise RuntimeError('Missing authority with media')
db=sqlite3.connect(dbfile, isolation_level=None)
db.execute('PRAGMA foreign_keys=ON');assert db.execute('PRAGMA journal_mode=DELETE').fetchone()[0]=='delete'
db.execute('PRAGMA synchronous=FULL');assert db.execute('PRAGMA synchronous').fetchone()[0]==2
if not db.execute("SELECT 1 FROM sqlite_master WHERE name='entries'").fetchone():
    db.execute('BEGIN IMMEDIATE')
    for sql in ddl:db.execute(sql)
    db.execute('COMMIT')
assert db.execute('PRAGMA quick_check').fetchone()==('ok',)
assert not db.execute('PRAGMA foreign_key_check').fetchall()
entry_select='SELECT e.entry_id,e.generation,g.sha256,g.format,g.size,e.page FROM entries e JOIN generations g ON e.generation=g.generation'
def row(entry):return db.execute(entry_select+' WHERE e.entry_id=?',(entry,)).fetchone()
def validate(entry,prior,h,fmt,size):
    e=row(entry)
    if prior is None:assert e is None
    else:assert e is not None and e[1:5]==(prior,h,fmt,size)
def emit(rows):
    for r in rows: print('\t'.join('-' if x is None else str(x) for x in r))
if command=='entry':
    e=row(args[0]);emit([e] if e else [])
elif command=='entries':emit(db.execute(entry_select))
elif command=='pending':emit(db.execute("SELECT generation,entry_id,prior_generation,sha256,format,size FROM intents WHERE phase='prepared'"))
elif command=='abandon':
    gen,entry,prior,h,fmt,size=args;prior=None if prior=='-' else prior;size=int(size)
    db.execute('BEGIN IMMEDIATE')
    actual=db.execute("SELECT generation,entry_id,prior_generation,sha256,format,size FROM intents WHERE generation=? AND phase='prepared'",(gen,)).fetchone()
    assert actual==(gen,entry,prior,h,fmt,size)
    assert db.execute("UPDATE intents SET phase='abandoned' WHERE generation=? AND phase='prepared'",(gen,)).rowcount==1
    db.execute('COMMIT')
elif command in ('reserve','complete','complete-kill'):
    gen,entry,prior,h,fmt,size=args;prior=None if prior=='-' else prior;size=int(size)
    db.execute('BEGIN IMMEDIATE')
    try:
        validate(entry,prior,h,fmt,size)
        if command=='reserve':
            db.execute("INSERT INTO intents VALUES(?,?,?,?,?,?,'prepared')",(gen,entry,prior,h,fmt,size))
        else:
            actual=db.execute("SELECT generation,entry_id,prior_generation,sha256,format,size FROM intents WHERE generation=? AND phase='prepared'",(gen,)).fetchone()
            assert actual==(gen,entry,prior,h,fmt,size)
            db.execute('INSERT INTO generations VALUES(?,?,?,?)',(gen,h,fmt,size))
            if command=='complete-kill':os._exit(94)  # real process death inside transaction, before ref switch
            if prior is None:db.execute('INSERT INTO entries(entry_id,generation) VALUES(?,?)',(entry,gen))
            else:assert db.execute('UPDATE entries SET generation=? WHERE entry_id=? AND generation=?',(gen,entry,prior)).rowcount==1
            assert db.execute("UPDATE intents SET phase='done' WHERE generation=? AND phase='prepared'",(gen,)).rowcount==1
        db.execute('COMMIT')
    except BaseException: db.execute('ROLLBACK');raise
elif command=='page':
    assert db.execute('UPDATE entries SET page=? WHERE entry_id=?',(int(args[1]),args[0])).rowcount==1
elif command=='share':
    e=row(args[0]);assert e
    db.execute('INSERT INTO entries(entry_id,generation,page) VALUES(?,?,?)',(args[1],e[1],0))
else:raise ValueError(command)
db.close()
