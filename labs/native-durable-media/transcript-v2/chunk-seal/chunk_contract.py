"""Isolated host contract experiment: bounded wire chunks, atomic logical PDF page.

No product code, native API, bridge or data migration. A real adapter must provide
independent native proof + ownership lease and retain the existing quotas.
"""
import base64
import hashlib
import json
import re
import sqlite3
import uuid
from contextlib import contextmanager

WIRE_BYTES = 16384  # existing synthetic IPC envelope; never expanded
CHUNK_BYTES = 11000  # base64 + fixed metadata remains < envelope
PDF_BYTES = 64 * 1024 * 1024  # exact product BOOK_IMPORT_LIMITS.pdfBytes
PDF_PAGES = 1200              # exact product BOOK_IMPORT_LIMITS.pdfPages
MAX_NATIVE = 100000
MAX_WORDS = 60000
ANNOTATIONS = 100
ANNOTATION_CHARS = 4000
KINDS = {'heading','paragraph','note','annotation','page-number','running-header','running-footer'}
HEX64 = re.compile('[0-9a-f]{64}')
LANG = re.compile(r'(?i)[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}')

class Denied(ValueError): pass

def require(cond, why):
    if not cond:
        raise Denied(why)

def sha(data): return hashlib.sha256(data).hexdigest()
def js_len(s): return len(s.encode('utf-16-le',errors='strict'))//2

def exact_keys(row, keys):
    require(type(row) is dict and set(row)==set(keys.split()),'exact fields')

def no_duplicate_pairs(items):
    obj={}
    for k,v in items:
        require(k not in obj,'duplicate JSON key')
        obj[k]=v
    return obj

def integer(value, low, high):
    require(type(value) is int and low<=value<=high,'integer bound')
    return value

def parse_document(raw, page):
    """One logical page only; exact original bytes hashed independently of parser.
    Host parser reassembles one page, NOT book. Mobile streaming parser still TBD.
    Derived text-only bounds encompass two OCR regions, native margins and
    spacing at existing extractor limits; actual budget separately injected.
    """
    try:
        d=json.loads(raw.decode('utf-8',errors='strict'),object_pairs_hook=no_duplicate_pairs,
                     parse_constant=lambda _: (_ for _ in ()).throw(Denied('non-finite value')))
        exact_keys(d,'version format sourcePage language extraction ocrConfidence ocrRegions blocks chapters length')
        require(type(d['version']) is int and d['version']==1 and d['format']=='pdf' and type(d['sourcePage']) is int and d['sourcePage']==page,'physical page')
        method=d['extraction']; require(method in ('native','ocr','empty'),'extraction')
        require(type(d['language']) is str and (d['language']=='' or LANG.fullmatch(d['language'])),'language')
        conf=d['ocrConfidence']; regions=integer(d['ocrRegions'],0,2)
        if conf is not None: integer(conf,0,100)
        require((method=='native' and conf is None and regions==0) or (method=='ocr' and regions>=1) or (method=='empty' and conf is None),'OCR metadata')
        require(type(d['blocks']) is list and type(d['chapters']) is list,'lists')
        chapter=None; offset=0; headings=[]; annotations=body_chars=0
        for i,b in enumerate(d['blocks']):
            exact_keys(b,'id kind text sourcePage chapter offset sourceRef')
            require(b['id']==f'p{page}-b{i}' and b['kind'] in KINDS and type(b['sourcePage']) is int and b['sourcePage']==page and type(b['offset']) is int and b['offset']==offset,'stable block')
            require(type(b['text']) is str and bool(b['text'].strip()),'text')
            n=js_len(b['text'])
            if b['kind']=='annotation':
                annotations+=1;require(annotations<=ANNOTATIONS and n<=ANNOTATION_CHARS,'annotation limit')
            else:
                body_chars+=n
            if b['kind']=='heading':
                chapter=b['id']; headings.append({'id':chapter,'title':b['text']})
            require(b['chapter']==chapter and (b['sourceRef'] is None or type(b['sourceRef']) is str),'anchor/source reference')
            if b['sourceRef'] is not None: js_len(b['sourceRef'])
            offset+=n+2
        # Native words+between-word spaces; OCR at most two regions, 100k/60k
        # each, plus optional two margin folios of up to five chars and native
        # unmatched margins at same independently bounded native extraction.
        body_limit=MAX_NATIVE+MAX_WORDS if method=='native' else (regions+1)*(MAX_NATIVE+MAX_WORDS)+5*regions
        require(body_chars<=body_limit,'derived classified text limit')
        for c in d['chapters']:
            exact_keys(c,'id title')
            require(type(c['id']) is str and type(c['title']) is str,'chapter fields')
        require(type(d['length']) is int and d['length']==offset and d['chapters']==headings,'length/chapters')
        return d
    except (UnicodeError, TypeError, KeyError, RecursionError, json.JSONDecodeError) as error:
        raise Denied('invalid logical page') from error

class Store:
    """Trusted source admission is a test port: inputs below must be established
    natively, never received from a WebView claim. Epoch and receiver-generated
    session jointly fence stale clients. SQLite owns atomic publication.
    """
    def __init__(self,path,quota):
        require(type(quota) is int and quota>0,'explicit host fixture quota')
        self.quota=quota
        self.db=sqlite3.connect(path,isolation_level=None,timeout=5)
        self.db.execute('PRAGMA foreign_keys=ON')
        self.db.execute('PRAGMA journal_mode=DELETE')
        self.db.execute('PRAGMA synchronous=FULL')
        self.db.executescript('''
        CREATE TABLE IF NOT EXISTS authority (entry TEXT PRIMARY KEY, incarnation TEXT NOT NULL, source TEXT NOT NULL, hash TEXT NOT NULL,
            bytes INTEGER NOT NULL, pages INTEGER NOT NULL, epoch INTEGER NOT NULL, done INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS stage (entry TEXT PRIMARY KEY REFERENCES authority(entry), epoch INTEGER NOT NULL, token TEXT NOT NULL UNIQUE,
            page INTEGER NOT NULL, total INTEGER NOT NULL, digest TEXT NOT NULL, received INTEGER NOT NULL DEFAULT 0, next INTEGER NOT NULL DEFAULT 0);
        CREATE TABLE IF NOT EXISTS chunks (entry TEXT NOT NULL REFERENCES stage(entry) ON DELETE CASCADE, idx INTEGER NOT NULL,
            digest TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(entry,idx));
        CREATE TABLE IF NOT EXISTS sealed (entry TEXT NOT NULL REFERENCES authority(entry), page INTEGER NOT NULL, digest TEXT NOT NULL,
            receipt TEXT NOT NULL, total INTEGER NOT NULL, PRIMARY KEY(entry,page));
        CREATE TABLE IF NOT EXISTS sealed_chunks (entry TEXT NOT NULL, page INTEGER NOT NULL, idx INTEGER NOT NULL,
            digest TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(entry,page,idx),
            FOREIGN KEY(entry,page) REFERENCES sealed(entry,page));
        ''')
    @contextmanager
    def tx(self):
        self.db.execute('BEGIN IMMEDIATE')
        try:
            yield;self.db.execute('COMMIT')
        except BaseException:
            self.db.execute('ROLLBACK');raise
    def close(self): self.db.close()
    def admit(self,owner):
        e,i,s,h,n,p,epoch=owner
        try: valid=all(type(v) is str and str(uuid.UUID(v))==v for v in (e,i,s))
        except ValueError: valid=False
        require(valid,'exact identity')
        require(type(h) is str and HEX64.fullmatch(h),'source SHA')
        integer(n,1,PDF_BYTES);integer(p,1,PDF_PAGES);integer(epoch,1,2**63-1)
        with self.tx():
            old=self.db.execute('SELECT incarnation,source,hash,bytes,pages,epoch FROM authority WHERE entry=?',(e,)).fetchone()
            if old is None:self.db.execute('INSERT INTO authority(entry,incarnation,source,hash,bytes,pages,epoch) VALUES(?,?,?,?,?,?,?)',owner)
            else:require(old==owner[1:],'authority mismatch')
    def current(self,owner):
        e,*rest=owner
        row=self.db.execute('SELECT incarnation,source,hash,bytes,pages,epoch,done,used FROM authority WHERE entry=?',(e,)).fetchone()
        require(row is not None and tuple(rest)==row[:6],'stale or wrong authority')
        return row[6:]
    def begin(self,owner,page,total,digest):
        integer(page,1,PDF_PAGES)
        require(type(digest) is str and HEX64.fullmatch(digest) and type(total) is int and total>0,'declared digest/length')
        e,*_=owner
        with self.tx():
            done,used=self.current(owner)
            prior=self.db.execute('SELECT digest,total,receipt FROM sealed WHERE entry=? AND page=?',(e,page)).fetchone()
            if prior:
                require(prior[:2]==(digest,total),'conflicting sealed replay')
                return ('sealed',prior[2])
            require(type(page) is int and page==done+1 and page<=owner[5],'ordinal')
            previous=self.db.execute('SELECT epoch,token,page,total,digest FROM stage WHERE entry=?',(e,)).fetchone()
            if previous:
                require(previous[0]==owner[6] and previous[2:]==(page,total,digest),'conflicting stage')
                return ('stage',previous[1])
            committed=self.db.execute('SELECT COALESCE(sum(used),0) FROM authority').fetchone()[0]
            pending=self.db.execute('SELECT COALESCE(sum(total),0) FROM stage').fetchone()[0]
            require(committed+pending+total<=self.quota,'quota')
            token=str(uuid.uuid4())
            self.db.execute('INSERT INTO stage(entry,epoch,token,page,total,digest) VALUES(?,?,?,?,?,?)',(e,owner[6],token,page,total,digest))
            return ('stage',token)
    def stage(self,owner,token):
        self.current(owner)
        row=self.db.execute('SELECT epoch,token,page,total,digest,received,next FROM stage WHERE entry=?',(owner[0],)).fetchone()
        require(row is not None and row[:2]==(owner[6],token),'stale stage')
        return row
    def push(self,owner,token,index,data,digest):
        require(type(token) is str and len(token)==36,'stage token')
        require(type(data) is bytes and 0<len(data)<=CHUNK_BYTES and type(index) is int and index>=0 and type(digest) is str and digest==sha(data),'chunk shape/digest')
        # Measure exact proposed JSON wire, not guessed payload-only size.
        envelope=json.dumps({'token':token,'index':index,'sha256':digest,'bytes':base64.b64encode(data).decode('ascii'),'epoch':owner[6]},separators=(',',':')).encode()
        require(len(envelope)<=WIRE_BYTES,'wire bound')
        with self.tx():
            row=self.stage(owner,token); e=owner[0]; received,nxt=row[5:]
            if index<nxt:
                matched=self.db.execute('SELECT digest,data FROM chunks WHERE entry=? AND idx=?',(e,index)).fetchone()
                require(matched==(digest,data),'conflicting duplicate chunk')
                return nxt
            require(index==nxt and received+len(data)<=row[3],'order/length')
            # A canonical fragmentation prevents an attack using millions of tiny chunks.
            require(len(data)==min(CHUNK_BYTES,row[3]-received),'canonical chunk size')
            self.db.execute('INSERT INTO chunks VALUES(?,?,?,?)',(e,index,digest,data))
            self.db.execute('UPDATE stage SET received=received+?,next=next+1 WHERE entry=?',(len(data),e))
            return nxt+1
    def seal(self,owner,token):
        e=owner[0]
        with self.tx():
            row=self.stage(owner,token);page,total,digest,received,nxt=row[2:]
            done,used=self.current(owner)
            committed=self.db.execute('SELECT COALESCE(sum(used),0) FROM authority').fetchone()[0]
            pending=self.db.execute('SELECT COALESCE(sum(total),0) FROM stage').fetchone()[0]
            require(page==done+1 and total==received and committed+pending<=self.quota,'seal incomplete/quota')
            # Reassemble only ONE explicitly budgeted logical page, never a book.
            accumulator=bytearray();hasher=hashlib.sha256()
            count=0
            for idx,h,data in self.db.execute('SELECT idx,digest,data FROM chunks WHERE entry=? ORDER BY idx',(e,)):
                require(idx==count and h==sha(data) and len(data)==min(CHUNK_BYTES,total-len(accumulator)),'staged chunk integrity')
                count+=1;hasher.update(data);accumulator.extend(data)
            require(count==nxt and len(accumulator)==total and hasher.hexdigest()==digest,'logical page digest')
            parse_document(accumulator,page)
            receipt=sha(json.dumps(['logical-page-seal-v1',*owner[:6],page,digest,total],separators=(',',':')).encode())
            self.db.execute('INSERT INTO sealed VALUES(?,?,?,?,?)',(e,page,digest,receipt,total))
            self.db.execute('INSERT INTO sealed_chunks SELECT entry,?,idx,digest,data FROM chunks WHERE entry=?',(page,e))
            self.db.execute('UPDATE authority SET done=?,used=used+? WHERE entry=?',(page,total,e))
            self.db.execute('DELETE FROM stage WHERE entry=?',(e,))
            return receipt
    def cancel(self,owner,token):
        with self.tx():self.stage(owner,token);self.db.execute('DELETE FROM stage WHERE entry=?',(owner[0],))
    def revoke(self,owner):
        # Example owner generation rollover; stale clients cannot resume/cancel.
        with self.tx():
            self.current(owner);self.db.execute('DELETE FROM stage WHERE entry=?',(owner[0],))
            self.db.execute('UPDATE authority SET epoch=epoch+1 WHERE entry=?',(owner[0],))
    def read_chunks(self,owner,page):
        integer(page,1,PDF_PAGES)
        # Snapshot/lease test only: verify full page before returning any bytes.
        # The read transaction keeps a consistent SQLite snapshot throughout.
        # Real adapter should use its existing source-revocation lease policy.
        self.db.execute('BEGIN')
        try:
            self.current(owner)
            sealed=self.db.execute('SELECT total,digest FROM sealed WHERE entry=? AND page=?',(owner[0],page)).fetchone()
            require(sealed is not None,'not sealed')
            digest=hashlib.sha256();count=length=0
            for idx,h,data in self.db.execute('SELECT idx,digest,data FROM sealed_chunks WHERE entry=? AND page=? ORDER BY idx',(owner[0],page)):
                require(idx==count and h==sha(data) and 0<len(data)<=CHUNK_BYTES,'stored chunk integrity')
                count+=1;length+=len(data);digest.update(data)
            require((length,digest.hexdigest())==sealed,'stored page digest')
            for _,_,data in self.db.execute('SELECT idx,digest,data FROM sealed_chunks WHERE entry=? AND page=? ORDER BY idx',(owner[0],page)):
                yield data
        finally:self.db.execute('ROLLBACK')
