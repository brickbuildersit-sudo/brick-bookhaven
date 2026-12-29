"""Host SQLite transaction tests with actual product classifier fixtures.
Original source proof mocked deliberately; no Android or production claims.
"""
from pathlib import Path
import hashlib
import json
import os
import signal
import sqlite3
import subprocess
import sys
import tempfile
import uuid

from chunk_contract import Store,Denied,sha,CHUNK_BYTES,PDF_BYTES,parse_document

FIX=Path(os.environ.get('TRANSCRIPT_SEAL_FIXTURES',Path(__file__).with_name('fixtures')))
DENSE=(FIX/'dense.json').read_bytes()
MANY=(FIX/'many.json').read_bytes()
SPREAD=(FIX/'spread.json').read_bytes()
EMPTY=(FIX/'empty.json').read_bytes()
U=lambda n:str(uuid.UUID(int=n))
OWNER=(U(1),U(2),U(3),'a'*64,PDF_BYTES,1200,1)
QUOTA=len(DENSE)+len(MANY)+len(SPREAD)+len(EMPTY)+100
CHECKS=0

def check(ok):
    global CHECKS;assert ok;CHECKS+=1

def deny(fn):
    global CHECKS
    try:fn()
    except (Denied,sqlite3.IntegrityError):CHECKS+=1
    else:raise AssertionError('unexpected positive')

def chunks(raw):return [raw[n:n+CHUNK_BYTES] for n in range(0,len(raw),CHUNK_BYTES)]
def stage(s,owner,page,raw):
    kind,token=s.begin(owner,page,len(raw),sha(raw));check(kind=='stage')
    for i,data in enumerate(chunks(raw)):s.push(owner,token,i,data,sha(data))
    return token

def crash(path,mode,token):
    # Actual process termination after transactional writes but before durable ACK.
    s=Store(path,QUOTA)
    if mode=='append':
        s.db.execute('BEGIN IMMEDIATE')
        s.db.execute('INSERT INTO chunks VALUES(?,?,?,?)',(OWNER[0],1,sha(chunks(DENSE)[1]),chunks(DENSE)[1]))
        s.db.execute('UPDATE stage SET received=received+?,next=next+1 WHERE entry=?',(len(chunks(DENSE)[1]),OWNER[0]))
    else:
        s.db.execute('BEGIN IMMEDIATE')
        row=s.stage(OWNER,token)
        s.db.execute('INSERT INTO sealed VALUES(?,?,?,?,?)',(OWNER[0],row[2],row[4],'b'*64,row[3]))
        s.db.execute('INSERT INTO sealed_chunks SELECT entry,?,idx,digest,data FROM chunks WHERE entry=?',(row[2],OWNER[0]))
        s.db.execute('UPDATE authority SET done=1,used=? WHERE entry=?',(row[3],OWNER[0]))
        s.db.execute('DELETE FROM stage WHERE entry=?',(OWNER[0],))
    os.kill(os.getpid(),signal.SIGKILL)

def main():
    dense=parse_document(DENSE,1); many=parse_document(MANY,2); spread=parse_document(SPREAD,3)
    check(len(dense['blocks'])==101 and len(dense['blocks'][0]['text'].encode('utf-16-le'))//2==100000 and len(DENSE)>16384)
    check(len(many['blocks'])==500 and len(MANY)>16384)
    check(spread['ocrRegions']==2 and 'IZQUIERDA PRIMERO' in SPREAD.decode() and SPREAD.find(b'IZQUIERDA PRIMERO')<SPREAD.find(b'DERECHA DESPU'))
    with tempfile.TemporaryDirectory() as tmp:
        path=str(Path(tmp)/'fixture.sqlite')
        s=Store(path,QUOTA);s.admit(OWNER)
        deny(lambda:s.admit((*OWNER[:4],PDF_BYTES+1,*OWNER[5:])))
        deny(lambda:s.admit(('bad',*OWNER[1:])))
        deny(lambda:s.admit((*OWNER[:5],1201,1)))
        deny(lambda:s.admit((*OWNER[:3],'b'*64,*OWNER[4:])))
        deny(lambda:s.begin(OWNER,2,len(DENSE),sha(DENSE)))
        deny(lambda:s.begin(OWNER,1,QUOTA+1,sha(DENSE)))
        deny(lambda:s.begin(OWNER,1,len(DENSE),'wrong'))
        _,token=s.begin(OWNER,1,len(DENSE),sha(DENSE))
        same=s.begin(OWNER,1,len(DENSE),sha(DENSE));check(same==('stage',token))
        deny(lambda:s.begin(OWNER,1,len(DENSE),'b'*64))
        other=(U(4),U(5),U(6),'f'*64,1000,1,1)
        s.admit(other);deny(lambda:s.begin(other,1,QUOTA-len(DENSE)+1,'f'*64))
        deny(lambda:next(s.read_chunks(OWNER,1)));deny(lambda:s.seal(OWNER,token))
        pieces=chunks(DENSE);part=pieces[0]
        deny(lambda:s.push(OWNER,token,1,part,sha(part)))
        deny(lambda:s.push(OWNER,token,0,part,'f'*64))
        deny(lambda:s.push(OWNER,token,0,part+b'1',sha(part+b'1')))
        deny(lambda:s.push(OWNER,token,0,b'a',sha(b'a')))
        deny(lambda:s.push(other,token,0,part,sha(part)))
        check(s.push(OWNER,token,0,part,sha(part))==1)
        check(s.push(OWNER,token,0,part,sha(part))==1)
        different=b'b'+part[1:];deny(lambda:s.push(OWNER,token,0,different,sha(different)))
        s.close()
        p=subprocess.run([sys.executable,__file__,'crash',path,'append',token]);check(p.returncode==-signal.SIGKILL)
        s=Store(path,QUOTA);check(s.begin(OWNER,1,len(DENSE),sha(DENSE))==('stage',token));check(s.stage(OWNER,token)[5:]==(len(part),1))
        for i,data in enumerate(pieces[1:],1):s.push(OWNER,token,i,data,sha(data))
        check(s.current(OWNER)==(0,0));s.close()
        p=subprocess.run([sys.executable,__file__,'crash',path,'seal',token]);check(p.returncode==-signal.SIGKILL)
        s=Store(path,QUOTA);check(s.current(OWNER)==(0,0))
        deny(lambda:next(s.read_chunks(OWNER,1)))
        check(s.stage(OWNER,token)[5]==len(DENSE))
        receipt=s.seal(OWNER,token);check(s.begin(OWNER,1,len(DENSE),sha(DENSE))==('sealed',receipt))
        check(b''.join(s.read_chunks(OWNER,1))==DENSE);deny(lambda:s.seal(OWNER,token))
        check(s.current(OWNER)==(1,len(DENSE)))
        # Declared digest wrong after all valid chunk hashes: atomic page invisible.
        _,bad=s.begin(OWNER,2,len(MANY),'d'*64)
        for i,data in enumerate(chunks(MANY)):s.push(OWNER,bad,i,data,sha(data))
        deny(lambda:s.seal(OWNER,bad));check(s.current(OWNER)==(1,len(DENSE)));deny(lambda:next(s.read_chunks(OWNER,2)))
        s.cancel(OWNER,bad);deny(lambda:s.push(OWNER,bad,0,chunks(MANY)[0],sha(chunks(MANY)[0])))
        # Wrong physical page, exact bytes/digest, strict JSON; reject at seal.
        invalid=MANY.replace(b'"sourcePage":2',b'"sourcePage":3',1)
        bad=stage(s,OWNER,2,invalid);deny(lambda:s.seal(OWNER,bad));s.cancel(OWNER,bad)
        # Duplicate key is rejected even if digest correctly supplied.
        invalid=MANY.replace(b'"version":1',b'"version":1,"version":1',1)
        bad=stage(s,OWNER,2,invalid);deny(lambda:s.seal(OWNER,bad));s.cancel(OWNER,bad)
        token=stage(s,OWNER,2,MANY)
        s.revoke(OWNER);new=(*OWNER[:6],2)
        deny(lambda:s.seal(OWNER,token));deny(lambda:s.cancel(OWNER,token));deny(lambda:s.begin(OWNER,2,len(MANY),sha(MANY)))
        check(s.current(new)==(1,len(DENSE)))
        token=stage(s,new,2,MANY);s.seal(new,token);check(b''.join(s.read_chunks(new,2))==MANY)
        for page,raw in ((3,SPREAD),(4,EMPTY)):
            token=stage(s,new,page,raw);s.seal(new,token);check(b''.join(s.read_chunks(new,page))==raw)
        check(s.current(new)==(4,len(DENSE)+len(MANY)+len(SPREAD)+len(EMPTY)))
        s.close()
        s=Store(path,QUOTA)
        check(s.current(new)==(4,len(DENSE)+len(MANY)+len(SPREAD)+len(EMPTY)))
        check(b''.join(s.read_chunks(new,1))==DENSE and s.begin(new,1,len(DENSE),sha(DENSE))==('sealed',receipt))
        deny(lambda:s.begin(new,True,len(DENSE),sha(DENSE)))
        # Privileged corruption injection, absent from transport, should fail before any bytes.
        s.db.execute('UPDATE sealed_chunks SET data=?,digest=? WHERE entry=? AND page=2 AND idx=0',(b'!'+chunks(MANY)[0][1:],sha(b'!'+chunks(MANY)[0][1:]),OWNER[0]))
        deny(lambda:next(s.read_chunks(new,2)))
        # No rollback of already committed valid siblings.
        check(b''.join(s.read_chunks(new,3))==SPREAD)
        s.close()
    print(json.dumps({'checks':CHECKS,'sqlite':sqlite3.sqlite_version,'scope':'host-only synthetic classifier geometry, trusted source proof mocked, actual SQLite crash rollback','fixtures':{'nativeChars':100000,'annotationCount':100,'denseBytes':len(DENSE),'denseChunks':len(chunks(DENSE)),'manyBlocks':len(many['blocks']),'manyBytes':len(MANY),'spreadBytes':len(SPREAD),'emptyBytes':len(EMPTY)},'android':'NOT_RUN'}))
if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='crash':crash(*sys.argv[2:])
    else:main()
