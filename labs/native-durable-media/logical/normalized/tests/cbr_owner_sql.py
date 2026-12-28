"""Actual SQLite engine, exact Android query and schema dumped from compiled Java."""
import sqlite3,sys,pathlib,json
lines=pathlib.Path(sys.argv[1]).read_text().splitlines()
ddl,query=lines[:-1],lines[-1]
db=sqlite3.connect(':memory:');db.execute('PRAGMA foreign_keys=ON')
for statement in ddl:db.execute(statement)
h='a'*64;p='b'*64;index='c'*64;metadata=json.dumps({'cbrIndexSha':index,'cbrPageCount':110})
db.execute("INSERT INTO authority VALUES(1,4,'ACTIVE',?)",(h,))
db.execute("INSERT INTO migration_intent VALUES(1,?,'ACTIVE',1,2)",(h,))
db.execute("INSERT INTO entries VALUES('entry','inc','CBR','cbr',?,'LIVE',NULL,0)",(metadata,))
db.execute("INSERT INTO progress VALUES('entry',0,'{}')")
db.execute("INSERT INTO media VALUES('source',?,'cbr',77114319)",(h,))
db.execute("INSERT INTO media VALUES('pack',?,'application/x-bh-cbr-pages-v1',77116924)",(p,))
db.execute("INSERT INTO refs VALUES('entry','source','source')")
db.execute("INSERT INTO refs VALUES('entry','comicPages','pack')")
db.execute("INSERT INTO reader_receipts VALUES('op','entry','inc',3,4,?,'cbr-import')",(index,))
args=['entry','inc',metadata,'source',h,'77114319','pack',p,'application/x-bh-cbr-pages-v1','77116924','4']
assert db.execute(query,args).fetchone()==(1,)
neg=0
for i,wrong in enumerate(['wrong','wrong','{}','wrong','d'*64,'77114318','wrong','e'*64,'cbr','77116923','3']):
 bad=args.copy();bad[i]=wrong;assert db.execute(query,bad).fetchone() is None;neg+=1
for sql in ("UPDATE entries SET phase='RETIRED' WHERE entry_id='entry'","DELETE FROM reader_receipts","DELETE FROM refs WHERE slot='comicPages'","UPDATE authority SET revision=5","UPDATE migration_intent SET activated_revision=5","INSERT INTO entries VALUES('pending','pending-inc','pending','txt','{}','PENDING','pending-op',1)"):
 db.execute('SAVEPOINT negative');db.execute(sql);assert db.execute(query,args).fetchone() is None;db.execute('ROLLBACK TO negative');db.execute('RELEASE negative');neg+=1
for sql in ("INSERT INTO media VALUES('oversize','"+"a"*64+"','application/x-bh-cbr-pages-v1',420479077)","INSERT INTO reader_receipts VALUES('bad','entry','inc',3,5,'"+"a"*64+"','cbr-import')"):
 try:db.execute(sql);raise AssertionError("Accepted invalid")
 except sqlite3.IntegrityError:neg+=1
assert db.execute("PRAGMA integrity_check").fetchone()==('ok',) and not db.execute("PRAGMA foreign_key_check").fetchall()
print("CBR_OWNER_SQL PASS exact query/schema negative="+str(neg)+" SQLite="+sqlite3.sqlite_version)
