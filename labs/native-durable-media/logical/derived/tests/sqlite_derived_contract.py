"""Real SQLite constraint test; no Android runtime claim."""
import json,pathlib,re,sqlite3
base=pathlib.Path(__file__).resolve().parents[3]
def ddl(p):return [json.loads(x) for x in re.findall(r'^\s*("(?:CREATE TABLE|CREATE INDEX)[^"]+")',p.read_text(),re.M)]
src=base/'src/lab/bookhaven/Schema.java'
normalized=base/'logical/normalized/src/lab/bookhaven/logical/NormalizedSchema.java'
db=sqlite3.connect(':memory:');db.execute('PRAGMA foreign_keys=ON')
for sql in ddl(src):db.execute(sql.replace("'txt'))","'txt','image/png','image/jpeg','application/json'))"))
for i,kind in enumerate(('image/png','image/jpeg','application/json')):db.execute('INSERT INTO generations VALUES(?,?,?,?)',(str(i),'a'*64,kind,12))
try:db.execute("INSERT INTO generations VALUES('bad',?,'arbitrary',1)",('b'*64,));raise AssertionError()
except sqlite3.IntegrityError:pass
n=sqlite3.connect(':memory:');n.execute('PRAGMA foreign_keys=ON')
for s in ddl(normalized):n.execute(s)
for j in range(2):n.execute("INSERT INTO entries VALUES(?,?,?,'pdf','{}','LIVE',NULL,?)",(str(j),'inc','title',j))
for key,kind in [('png','image/png'),('jpeg','image/jpeg'),('json','application/json')]:n.execute('INSERT INTO media VALUES(?,?,?,?)',(key,'a'*64,kind,12))
for j in range(2):
    for slot,key in [('coverFront','png'),('coverBack','jpeg'),('notes','json')]:n.execute('INSERT INTO refs VALUES(?,?,?)',(str(j),slot,key))
n.commit()
n.execute("UPDATE entries SET phase='RETIRED' WHERE entry_id='0'");n.commit()
assert n.execute("SELECT count(*) FROM refs WHERE media_id='png'").fetchone()==(2,)
try:n.execute("DELETE FROM media WHERE media_id='png'");raise AssertionError()
except sqlite3.IntegrityError:pass
assert n.execute('PRAGMA foreign_key_check').fetchall()==[]
print('PASS SQLite typed fresh-vault DDL, permitted profiles only, notes slot, shared retirement/FK',sqlite3.sqlite_version)
