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
# Restored entries have a completed restore_intents receipt, not a cbr-import
# reader_receipts row. Use the exact same query and schema with fresh identities.
db.execute("UPDATE entries SET phase='RETIRED' WHERE entry_id='entry'")
db.execute("UPDATE authority SET revision=7")
db.execute("INSERT INTO removal_receipts VALUES('remove','entry','inc',4,5,?,'remove')",(index,))
db.execute("INSERT INTO entries VALUES('new','new-inc','CBR','cbr',?,'LIVE',NULL,1)",(metadata,))
db.execute("INSERT INTO progress VALUES('new',110,'{}')")
db.execute("INSERT INTO media VALUES('new-source',?,'cbr',77114319)",(h,))
db.execute("INSERT INTO media VALUES('new-pack',?,'application/x-bh-cbr-pages-v1',77116924)",(p,))
db.execute("INSERT INTO refs VALUES('new','source','new-source')")
db.execute("INSERT INTO refs VALUES('new','comicPages','new-pack')")
restored=['new','new-inc',metadata,'new-source',h,'77114319','new-pack',p,'application/x-bh-cbr-pages-v1','77116924','7']
assert db.execute(query,restored).fetchone() is None  # missing receipt
neg+=1
db.execute("INSERT INTO restore_intents VALUES('restore','remove','entry','inc','new','new-inc','new-source',5,?,'cbr',77114319,'pending')",(h,))
assert db.execute(query,restored).fetchone() is None
neg+=1
db.execute("UPDATE restore_intents SET phase='done'")
assert db.execute(query,restored).fetchone()==(1,)
assert db.execute(query,args[:-1]+['7']).fetchone() is None  # retired owner
neg+=1
for i,wrong in enumerate(['entry','inc','{}','source','d'*64,'77114318','pack','e'*64,'cbr','77116923','6']):
 bad=restored.copy();bad[i]=wrong;assert db.execute(query,bad).fetchone() is None;neg+=1
for sql in ("UPDATE restore_intents SET new_incarnation='inc'","UPDATE restore_intents SET old_incarnation='wrong'","UPDATE restore_intents SET media_id='source'","UPDATE restore_intents SET sha256='"+'d'*64+"'","UPDATE restore_intents SET format='pdf'","UPDATE restore_intents SET size=77114318","UPDATE restore_intents SET before_revision=6","UPDATE removal_receipts SET incarnation='wrong'","UPDATE entries SET phase='LIVE' WHERE entry_id='entry'","UPDATE media SET sha256='"+'d'*64+"' WHERE media_id='pack'","DELETE FROM refs WHERE entry_id='entry' AND slot='comicPages'","DELETE FROM refs WHERE entry_id='new' AND slot='comicPages'"):
 db.execute('SAVEPOINT restore_negative');db.execute(sql);assert db.execute(query,restored).fetchone() is None,sql;db.execute('ROLLBACK TO restore_negative');db.execute('RELEASE restore_negative');neg+=1
# A subsequent reader progress write may advance the live revision; restore is
# still a durable witness, but all previous revision grants become stale.
db.execute('UPDATE authority SET revision=8');assert db.execute(query,restored).fetchone() is None
assert db.execute(query,restored[:-1]+['8']).fetchone()==(1,)
neg+=1
assert db.execute("PRAGMA integrity_check").fetchone()==('ok',) and not db.execute("PRAGMA foreign_key_check").fetchall()
print("CBR_OWNER_SQL PASS initial+restored+advance exact query/schema negative="+str(neg)+" SQLite="+sqlite3.sqlite_version)
