"""Actual SQLite source-owner query contract for streaming; not Android timing."""
import json,pathlib,re,sqlite3,tempfile,time,uuid,statistics
root=pathlib.Path(__file__).parent.parent/'src/lab/bookhaven/logical'
DDL=[json.loads(x) for x in re.findall(r'^\s*("(?:CREATE TABLE|CREATE INDEX)[^"]+")',(root/'NormalizedSchema.java').read_text(),re.M)]
store=(root/'NormalizedStateStore.java').read_text()
selection=json.loads(re.search(r'SELECTION_SQL=("[^"]+")',store).group(1))
parts=re.search(r'SOURCE_OWNER_SQL=("[^"]+")\+SELECTION_SQL\+("[^"]+")',store)
query=json.loads(parts.group(1))+selection+json.loads(parts.group(2))
legacy_query=json.loads(parts.group(1)).removesuffix(' AND EXISTS (')+" AND NOT EXISTS(SELECT 1 FROM entries WHERE phase='PENDING')"

def uid():return str(uuid.uuid4())
with tempfile.TemporaryDirectory(prefix='range-owner-') as temp:
 path=str(pathlib.Path(temp)/'synthetic.sqlite');db=sqlite3.connect(path,isolation_level=None);db.execute('PRAGMA foreign_keys=ON')
 for ddl in DDL:db.execute(ddl)
 digest='a'*64;media=uid();sha='b'*64;meta='{"content":"fixture"}'
 db.execute("INSERT INTO authority VALUES(1,3,'ACTIVE',?)",(digest,))
 db.execute("INSERT INTO migration_intent VALUES(1,?,'ACTIVE',1,2)",(digest,))
 db.execute("INSERT INTO media VALUES(?,?,?,?)",(media,sha,'cbz',70_000_000))
 db.execute('BEGIN')
 rows=[]
 for i in range(1200):
  row=(uid(),uid(),f'Book {i}','cbz',meta if i==0 else '{"metadata":"'+'x'*1024+'"}',i);rows.append(row)
  db.execute("INSERT INTO entries VALUES(?,?,?,?,?,'LIVE',NULL,?)",row);db.execute('INSERT INTO refs VALUES(?,?,?)',(row[0],'source',media));db.execute('INSERT INTO progress VALUES(?,0,?)',(row[0],'{}'))
 db.execute('COMMIT')
 owner=rows[0];args=(owner[0],owner[1],'cbz',meta,media,sha,'cbz','70000000')
 def legacy(revision=3,values=args):
  db.execute('BEGIN IMMEDIATE')
  try:
   h=db.execute('SELECT revision,mode,export_digest FROM authority WHERE singleton=1').fetchone()
   if h[0]!=revision or h[1]!='ACTIVE':return False
   m=db.execute('SELECT digest,phase,started_revision,activated_revision FROM migration_intent WHERE singleton=1').fetchone()
   if not m or m[0]!=h[2] or m[1]!=h[1] or m[2]>h[0] or m[3] is None or m[3]>h[0]:return False
   return db.execute(legacy_query,values).fetchone()==(1,)
  finally:db.execute('COMMIT')
 def current(revision=3,values=args):return db.execute(query,(*values,str(revision))).fetchone()==(1,)
 def selected(revision=3):return db.execute(selection,(str(revision),)).fetchone()==(1,)
 assert current() and selected() and legacy()
 for index,wrong in enumerate([uid(),uid(),'pdf','{}',uid(),'c'*64,'pdf','70000001']):
  mutated=list(args);mutated[index]=wrong;assert not current(values=mutated) and not legacy(values=mutated) and selected()
 assert not current(revision=2) and not selected(revision=2) and not legacy(revision=2)
 cases=[("UPDATE entries SET phase='RETIRED' WHERE entry_id=?",(owner[0],)),("UPDATE entries SET phase='PENDING',operation_id=? WHERE entry_id=?",(uid(),rows[1][0])),("UPDATE media SET sha256=? WHERE media_id=?",('d'*64,media)),("UPDATE entries SET metadata='{}' WHERE entry_id=?",(owner[0],)),("DELETE FROM progress WHERE entry_id=?",(owner[0],)),("DELETE FROM refs WHERE entry_id=?",(owner[0],)),("UPDATE authority SET revision=4",()),("UPDATE migration_intent SET digest=?",('e'*64,)),("UPDATE authority SET mode='SHADOW'",()),("UPDATE authority SET export_digest=NULL",()),("UPDATE migration_intent SET phase='SHADOW'",()),("UPDATE migration_intent SET started_revision=4",()),("UPDATE migration_intent SET activated_revision=NULL",()),("UPDATE migration_intent SET activated_revision=4",()),("DELETE FROM migration_intent",()),("DELETE FROM authority",())]
 for sql,params in cases:
  db.execute('SAVEPOINT mutation');db.execute(sql,params)
  assert not current()
  governance=sql.startswith(('UPDATE authority','UPDATE migration_intent','DELETE FROM authority','DELETE FROM migration_intent')) or "phase='PENDING'" in sql
  assert selected() is not governance
  db.execute('ROLLBACK TO mutation');db.execute('RELEASE mutation');assert current() and selected()
 other=sqlite3.connect(path,isolation_level=None);other.execute('UPDATE authority SET revision=4');assert not current() and not selected() and not legacy();other.execute('UPDATE authority SET revision=3');assert current() and selected() and legacy()
 other.execute('BEGIN IMMEDIATE');other.execute("UPDATE entries SET phase='PENDING',operation_id=? WHERE entry_id=?",(uid(),rows[1][0]));assert current() and selected();other.execute('COMMIT');assert not current() and not selected() and not legacy();other.execute("UPDATE entries SET phase='LIVE',operation_id=NULL WHERE entry_id=?",(rows[1][0],));assert current() and selected() and legacy();other.close()
 plan=db.execute('EXPLAIN QUERY PLAN '+query,(*args,'3')).fetchall();print('query plan',plan)
 measurements={'legacy':[],'single':[],'selection':[]}
 for _ in range(3):
  for label,fn in [('legacy',legacy),('single',current),('selection',selected)]:
   start=time.perf_counter()
   for _ in range(1000):assert fn()
   measurements[label].append((time.perf_counter()-start)*1000)
 elapsed={k:round(statistics.median(v),1) for k,v in measurements.items()}
 assert db.execute('PRAGMA quick_check').fetchone()==('ok',) and not db.execute('PRAGMA foreign_key_check').fetchall()
 db.close()
 print(f'PASS actual SQLite exact owner query, revision/metadata/pending/retire/ref/media/progress/migration negatives, 1200 rows; 1000 checks {elapsed} ms median (desktop SQL only)')
