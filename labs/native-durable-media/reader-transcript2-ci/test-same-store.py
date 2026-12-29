"""Real host SQLite DDL/transaction oracle for candidate same-catalog integration.
Not Java Android SQLite execution or the production StreamingPageValidator.
"""
import hashlib,json,os,pathlib,re,sqlite3,struct,subprocess,sys,tempfile,uuid
ROOT=pathlib.Path(os.environ['BH_TRANSCRIPT_STAGE'])/'src/lab/bookhaven/logical'
src=(ROOT/'CatalogTranscriptStore.java').read_text()
base=(ROOT/'NormalizedSchema.java').read_text()
candidate=(ROOT/'NormalizedStateStore.java').read_text()
def ddl(text):return [json.loads(x) for x in re.findall(r'^\s*("CREATE (?:TABLE|INDEX|TRIGGER) .*?")[,]?$',text,re.M)]
GUARD=re.search(r'String sql=("SELECT 1 FROM authority a JOIN entries e ON e.entry_id=.*?");',candidate)[1]
GUARD=json.loads(GUARD)
P='lab_transcript2_';K='entry_id=? AND incarnation=? AND source_id=?'
def sha(data):return hashlib.sha256(data).hexdigest()
def own(i,rev=1,inc=None):
 return (str(uuid.UUID(int=i)),str(uuid.UUID(int=i+100)) if inc is None else inc,str(uuid.UUID(int=i+200)),sha(('fixture'+str(i)).encode()),32768,3,rev)
def key(o):return o[:3]
def admit(db,o):
 e,i,m,h,size,pages,rev=o
 if not db.execute(GUARD,(e,rev,i,m,h,size)).fetchone():raise ValueError('owner')
def tx(db,o,fn):
 db.execute('BEGIN IMMEDIATE')
 try:admit(db,o);v=fn();admit(db,o);db.commit();return v
 except BaseException:db.rollback();raise
def add_book(db,o,pos):
 e,i,m,h,size,pages,rev=o
 db.execute("INSERT INTO entries VALUES(?,?,?,'pdf','{}','LIVE',NULL,?)",(e,i,'fixture',pos))
 db.execute("INSERT INTO media VALUES(?,?,'pdf',?)",(m,h,size))
 db.execute("INSERT INTO refs VALUES(?,'source',?)",(e,m))
 db.execute("INSERT INTO progress VALUES(?,0,'{}')",(e,))
def head(db,o):
 return db.execute('SELECT epoch,done,used,receipt FROM '+P+'heads WHERE '+K,key(o)).fetchone()
def bind(db,o):
 db.execute('INSERT INTO '+P+'heads(entry_id,incarnation,source_id,source_hash,source_size,pages,language) VALUES(?,?,?,?,?,?,?)',o[:6]+('es',))
def begin(db,o,page,body,quota):
 e,i,m,h,size,pages,rev=o;ep,done,used,receipt=head(db,o)
 assert page==done+1
 a,b=db.execute('SELECT used,reserved FROM '+P+'quota').fetchone()
 if len(body)>quota-a-b:raise ValueError('quota')
 token=str(uuid.uuid4())
 db.execute('INSERT INTO '+P+'stage(entry_id,incarnation,source_id,token,revision,epoch,page,total,digest) VALUES(?,?,?,?,?,?,?,?,?)',key(o)+(token,rev,ep,page,len(body),sha(body)))
 db.execute('UPDATE '+P+'quota SET reserved=reserved+?',(len(body),));return token
def push(db,o,token,index,data):
 row=db.execute('SELECT token,revision,total,received,next FROM '+P+'stage WHERE '+K,key(o)).fetchone()
 if not row or row[0]!=token or row[1]!=o[-1]:raise ValueError('stage')
 if index<row[4]:
  existing=db.execute('SELECT digest,data FROM '+P+'chunks WHERE '+K+' AND idx=?',key(o)+(index,)).fetchone()
  if existing!=(sha(data),data):raise ValueError('duplicate')
  return row[4]
 if index!=row[4] or len(data)!=min(11000,row[2]-row[3]):raise ValueError('order')
 db.execute('INSERT INTO '+P+'chunks VALUES(?,?,?,?,?,?)',key(o)+(index,sha(data),data))
 db.execute('UPDATE '+P+'stage SET next=next+1,received=received+? WHERE '+K,(len(data),)+key(o))
 return index+1
def receipt(o,page,total,digest,prior,chars,used,text,ocr,attempted,low,unknown,detected=''):
 fields=['catalog-transcript-seal-v2',*o[:4],digest,prior,detected]
 payload=b''.join(struct.pack('>i',len(x.encode()))+x.encode() for x in fields)
 payload+=struct.pack('>qiiqqqiiiii',o[4],o[5],page,total,chars,used,text,ocr,attempted,low,unknown)
 return sha(payload)
def seal(db,o,token,doc):
 ep,done,used,prior=head(db,o);stage=db.execute('SELECT token,revision,epoch,page,total,digest,received,next FROM '+P+'stage WHERE '+K,key(o)).fetchone()
 if not stage or stage[:3]!=(token,o[-1],ep) or stage[3]!=done+1 or stage[4]!=stage[6]:raise ValueError('seal')
 page,total,h=stage[3:6];chunks=db.execute('SELECT digest,data FROM '+P+'chunks WHERE '+K+' ORDER BY idx',key(o))
 digest=hashlib.sha256();count=0
 for expected,data in chunks:
  if expected!=sha(data):raise ValueError('chunk digest')
  digest.update(data);count+=len(data)
 if count!=total or digest.hexdigest()!=h or doc['sourcePage']!=page:raise ValueError('source mapping')
 # Test oracle for synthetic typed fixture (actual Android must call StreamingPageValidator).
 kind=doc['extraction'];narrable=int(kind!='empty');length=doc['length'];ann=doc.get('annotations',0);blocks=doc.get('blocks',0)
 prev=db.execute('SELECT text_total,char_total,ocr_total,attempted_total,low_total,unknown_total FROM '+P+'pages WHERE '+K+' AND page=?',key(o)+(done,)).fetchone() or (0,0,0,0,0,0)
 text,chars,ocr,attempted,low,unknown=prev;text+=narrable;chars+=length;ocr+=int(kind=='ocr');attempted+=int(kind!='native');low+=int(kind=='ocr');used+=total
 r=receipt(o,page,total,h,prior,chars,used,text,ocr,attempted,low,unknown)
 vals=key(o)+(page,total,h,r,prior,kind,70 if kind=='ocr' else None,1 if kind=='ocr' else 0,narrable,length,blocks,ann,'es',text,chars,ocr,attempted,low,unknown,used,'')
 db.execute('INSERT INTO '+P+'pages VALUES('+','.join('?' for _ in vals)+')',vals)
 db.execute('INSERT INTO '+P+'sealed SELECT entry_id,incarnation,source_id,?,idx,digest,data FROM '+P+'chunks WHERE '+K,(page,)+key(o))
 db.execute('UPDATE '+P+'heads SET done=?,used=?,text_pages=?,chars=?,ocr=?,attempted=?,low=?,unknown=?,receipt=? WHERE '+K,(page,used,text,chars,ocr,attempted,low,unknown,r)+key(o))
 db.execute('UPDATE '+P+'quota SET used=used+?,reserved=reserved-?',(total,total));db.execute('DELETE FROM '+P+'stage WHERE '+K,key(o));return r
def deny(fn):
 try:fn()
 except (ValueError,sqlite3.IntegrityError,AssertionError):return
 raise AssertionError('unexpected admission')
def open_db(path):
 d=sqlite3.connect(path,isolation_level=None);d.execute('PRAGMA foreign_keys=ON');d.execute('PRAGMA journal_mode=DELETE');d.execute('PRAGMA synchronous=FULL');return d
with tempfile.TemporaryDirectory() as td:
 path=pathlib.Path(td)/'one-catalog.sqlite';db=open_db(path)
 for q in ddl(base)+ddl(src):db.execute(q)
 db.execute("INSERT INTO authority VALUES(1,1,'ACTIVE',NULL)");db.execute('INSERT INTO '+P+'quota VALUES(1,0,0)')
 a,b=own(1),own(2);add_book(db,a,0);add_book(db,b,1);tx(db,a,lambda:bind(db,a));tx(db,b,lambda:bind(db,b))
 # Independent source identities and exact source page mapping. Payload spans chunks.
 body=json.dumps({'sourcePage':1,'extraction':'native','length':24000,'annotations':2,'blocks':4,'text':'A'*24000}).encode()
 token=tx(db,a,lambda:begin(db,a,1,body,40000));tx(db,a,lambda:push(db,a,token,0,body[:11000]))
 deny(lambda:tx(db,b,lambda:push(db,b,token,1,body[11000:22000])))
 deny(lambda:tx(db,b,lambda:begin(db,b,1,b'B'*20000,40000)))
 assert tx(db,a,lambda:push(db,a,token,0,body[:11000]))==1
 deny(lambda:tx(db,a,lambda:push(db,a,token,0,b'X'*11000)))
 deny(lambda:tx(db,a,lambda:push(db,a,token,2,body[11000:22000])))
 # Actual process death after uncommitted stage/chunk write: no commit.
 child="""import sqlite3,os,sys
d=sqlite3.connect(sys.argv[1]);d.execute('PRAGMA foreign_keys=ON');d.execute('BEGIN IMMEDIATE');d.execute("UPDATE lab_transcript2_stage SET received=received+1 WHERE token=?",(sys.argv[2],));os._exit(29)
"""
 assert subprocess.run([sys.executable,'-c',child,str(path),token]).returncode==29
 db.close();db=open_db(path);assert db.execute('SELECT received,next FROM '+P+'stage WHERE '+K,key(a)).fetchone()==(11000,1)
 tx(db,a,lambda:push(db,a,token,1,body[11000:22000]));tx(db,a,lambda:push(db,a,token,2,body[22000:]))
 doc=json.loads(body);deny(lambda:tx(db,a,lambda:seal(db,a,token,{**doc,'sourcePage':2})))
 ra=tx(db,a,lambda:seal(db,a,token,doc));assert head(db,a)[1]==1 and head(db,b)[1]==0
 # Stale revision/retirement denies; current exact owner can still read committed receipt.
 db.execute('UPDATE authority SET revision=2');deny(lambda:tx(db,a,lambda:head(db,a)));a2=(*a[:-1],2);b2=(*b[:-1],2)
 assert tx(db,a2,lambda:head(db,a2))[3]==ra
 db.execute("UPDATE entries SET phase='RETIRED' WHERE entry_id=?",(b[0],));deny(lambda:tx(db,b2,lambda:head(db,b2)))
 db.execute("UPDATE entries SET phase='LIVE' WHERE entry_id=?",(b[0],))
 # Independent book, then blank and OCR exact ordinals for first book.
 for owner,page,kind in [(b2,1,'native'),(a2,2,'empty'),(a2,3,'ocr')]:
  payload={'sourcePage':page,'extraction':kind,'length':0 if kind=='empty' else 20,'annotations':0,'blocks':0 if kind=='empty' else 1}
  raw=json.dumps(payload).encode();t=tx(db,owner,lambda:begin(db,owner,page,raw,40000));tx(db,owner,lambda:push(db,owner,t,0,raw));tx(db,owner,lambda:seal(db,owner,t,payload))
 assert head(db,a2)[1]==3 and head(db,b2)[1]==1
 assert db.execute('SELECT page FROM '+P+'pages WHERE '+K+" AND narrable=1 ORDER BY page LIMIT 128",key(a2)).fetchall()==[(1,),(3,)]
 assert db.execute('SELECT page FROM '+P+'pages WHERE '+K+" AND extraction='ocr' ORDER BY page LIMIT 128",key(a2)).fetchall()==[(3,)]
 deny(lambda:db.execute('UPDATE '+P+'sealed SET data=? WHERE '+K+' AND page=1 AND idx=0',(b'forged',)+key(a2)))
 deny(lambda:db.execute('DELETE FROM '+P+'pages WHERE '+K+' AND page=1',key(a2)))
 # Explicit incomplete stage reset/cancel, fresh revision only.
 raw=b'new stage';t=tx(db,b2,lambda:begin(db,b2,2,raw,40000));tx(db,b2,lambda:push(db,b2,t,0,raw))
 db.execute('UPDATE authority SET revision=3');deny(lambda:tx(db,b2,lambda:seal(db,b2,t,{'sourcePage':2})))
 b3=(*b[:-1],3)
 def reset():
  total=db.execute('SELECT total FROM '+P+'stage WHERE '+K,key(b3)).fetchone()[0]
  db.execute('DELETE FROM '+P+'stage WHERE '+K,key(b3));db.execute('UPDATE '+P+'quota SET reserved=reserved-?',(total,));db.execute('UPDATE '+P+'heads SET epoch=epoch+1 WHERE '+K,key(b3))
 prefix=head(db,b3)[3];sealed_before=db.execute('SELECT * FROM '+P+'sealed WHERE '+K,key(b3)).fetchall()
 def fail_reset():reset();raise ValueError('simulated reset failure')
 deny(lambda:tx(db,b3,fail_reset));assert head(db,b3)[0]==1 and db.execute('SELECT token FROM '+P+'stage WHERE '+K,key(b3)).fetchone()==(t,)
 tx(db,b3,reset);assert head(db,b3)[:2]==(2,1) and head(db,b3)[3]==prefix
 assert db.execute('SELECT * FROM '+P+'sealed WHERE '+K,key(b3)).fetchall()==sealed_before
 deny(lambda:tx(db,b3,lambda:push(db,b3,t,0,raw)))
 fresh=tx(db,b3,lambda:begin(db,b3,2,raw,40000));assert fresh!=t
 deny(lambda:tx(db,b3,lambda:push(db,b3,t,0,raw)))
 # Explicit cancellation of the fresh incomplete stage preserves sealed rows.
 tx(db,b3,reset);assert head(db,b3)[3]==prefix
 assert db.execute('SELECT count(*) FROM '+P+'chunks').fetchone()==(0,)
 q=db.execute('SELECT used,reserved FROM '+P+'quota').fetchone();assert q==(db.execute('SELECT sum(used) FROM '+P+'heads').fetchone()[0],0)
 # Legacy rows and migration map in same database. Rollback of mapping leaves legacy byte-exact.
 db.execute("CREATE TABLE lab_transcript_pages(entry_id TEXT,incarnation TEXT,source_id TEXT,source_hash TEXT,page INTEGER CHECK(page BETWEEN 1 AND 2),document TEXT,metadata TEXT,digest TEXT,PRIMARY KEY(entry_id,incarnation,source_id,page))")
 legacy=(a[0],a[1],a[2],a[3],1,'{"old":1}','{"done":1}',sha(b'legacy'))
 db.execute('INSERT INTO lab_transcript_pages VALUES(?,?,?,?,?,?,?,?)',legacy)
 before=db.execute('SELECT * FROM lab_transcript_pages').fetchall()
 a3=(*a[:-1],3)
 def migration_failure():
  db.execute('INSERT INTO '+P+'migration VALUES(?,?,?,?,?,?)',key(a3)+(1,legacy[-1],ra));raise ValueError('second legacy row corrupt')
 deny(lambda:tx(db,a3,migration_failure));assert db.execute('SELECT * FROM lab_transcript_pages').fetchall()==before and db.execute('SELECT count(*) FROM '+P+'migration').fetchone()==(0,)
 tx(db,a3,lambda:db.execute('INSERT INTO '+P+'migration VALUES(?,?,?,?,?,?)',key(a3)+(1,legacy[-1],ra)))
 assert db.execute('SELECT * FROM lab_transcript_pages').fetchall()==before
 assert db.execute('PRAGMA integrity_check').fetchone()==('ok',) and db.execute('PRAGMA foreign_key_check').fetchall()==[]
 print('PASS same-catalog real SQLite DDL/protocol oracle: 2 owners, 4 typed pages, 2 cold connections, actual interrupted process rollback, stale/retired/quota/cancel/immutability/migration rollback; Java runtime NOT_RUN')
