#!/usr/bin/env python3
"""Exact synthetic lab23 native activation receipt and payload evidence, read-only."""
import argparse,base64,hashlib,json,pathlib,sqlite3,struct
KIND="application/x-bh-legacy"
def sha(raw):return hashlib.sha256(raw).hexdigest()
def checked(path):
    c=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert c.execute("pragma integrity_check").fetchall()==[("ok",)] and not c.execute("pragma foreign_key_check").fetchall() and c.execute("pragma user_version").fetchone()==(3,)
    return c
def canonical_digest(c):
    # Independent reproduction of exact existing Codec.digestBooks byte contract.
    rows=c.execute("select e.entry_id,e.incarnation,e.title,e.format,p.page,p.reader_record,e.metadata from entries e join progress p using(entry_id) where phase='LIVE' order by position").fetchall();out=bytearray()
    def i(n):out.extend(struct.pack('>i',n))
    def l(n):out.extend(struct.pack('>q',n))
    def s(v):raw=v.encode('utf-8');i(len(raw));out.extend(raw)
    def ls(values):i(len(values));[s(v) for v in values]
    i(len(rows))
    for entry,inc,title,fmt,page,reader,meta in rows:
        for value in (entry,entry,inc,title,fmt):s(value)
        for table in ('aliases','collections'):ls([r[0] for r in c.execute('select value from '+table+' where entry_id=? order by ordinal',(entry,))])
        i(page);s(reader);s(meta);refs=c.execute('select slot,media_id,sha256,kind,size from refs join media using(media_id) where entry_id=? order by slot',(entry,)).fetchall();i(len(refs))
        for slot,media,digest,kind,size in refs:
            for value in (slot,media,digest,kind):s(value)
            l(size)
    return sha(out)
def diagnose(root,phase,prefix="legacy23"):
    assert prefix in ("legacy23","legacy24")
    logical=root/f"{prefix}-{phase}-logical.sqlite";vault=root/f"{prefix}-{phase}-vault.sqlite";result=[]
    with checked(logical) as c,checked(vault) as v:
        rev,mode,digest=c.execute('select revision,mode,export_digest from authority').fetchone();assert (rev,mode)==(2,'ACTIVE')
        migration=c.execute('select digest,phase,started_revision,activated_revision from migration_intent').fetchall();assert migration==[(digest,'ACTIVE',1,2)] and canonical_digest(c)==digest
        rows=c.execute('select e.entry_id,e.incarnation,title,e.format,metadata,m.media_id,m.sha256,m.kind,m.size,p.reader_record from entries e join refs r using(entry_id) join media m using(media_id) join progress p using(entry_id) where phase=\'LIVE\' and slot=\'source\' order by title').fetchall();assert len(rows)==4
        for entry,inc,title,fmt,meta,media,h,kind,size,record in rows:
            meta=json.loads(meta);record=json.loads(record);assert kind==KIND and h==meta['legacyDerivedHash'] and h!=meta['contentHash'] and meta['sourceRepresentation']=='legacy-derived-v1'
            assert c.execute('select value from aliases where entry_id=?',(entry,)).fetchall()==[(meta['contentHash'],)]
            generation,genhash,genkind,gensize=v.execute('select generation,sha256,format,size from entries join generations using(generation) where entry_id=?',(media,)).fetchone();assert (genhash,genkind,gensize)==(h,kind,size)
            raw=(root/f'{prefix}-{generation}.bin').read_bytes();assert sha(raw)==h and len(raw)==size;doc=json.loads(raw);assert (doc['entryId'],doc['incarnation'],doc['historicalHash'],doc['originalFormat'])==(entry,inc,meta['contentHash'],fmt)
            item={'title':title,'derivedHash':h,'size':size,'historicalHash':meta['contentHash']}
            if title=='new':
                assert len(doc['pages'])==2 and record['graphic']['index']==1 and set(doc['covers'])=={'front','back'} and set(meta['legacyCoverManifest'])=={'front','back'}
                covers={}
                for role,p in doc['covers'].items():
                    witness=meta['legacyCoverManifest'][role];data=base64.b64decode(p['bytes'],validate=True);assert len(data)==p['size'] and sha(data)==p['sha256'] and p['mime']=='image/jpeg' and data.startswith(b'\xff\xd8\xff') and witness=={k:p[k] for k in ('key','sha256','size')}
                    assert meta['coverFront' if role=='front' else 'coverBack']==p['key'];covers[role]=witness
                item['covers']=covers
            elif fmt=='epub':assert record['text']['notes'][0]['text']=='Nota anterior EPUB' and len(doc['structure']['blocks'])==26
            else:assert record['graphic']['index']==1 and len(doc['pages'])==2
            result.append(item)
        assert v.execute('select count(*) from intents where phase=\'done\' and format=?',(KIND,)).fetchone()==(4,) and v.execute('select count(*) from generations').fetchone()==(4,)
    return {'authorityRevision':rev,'activationReceiptDigest':digest,'independentCanonicalDigest':'PASS','entries':result,'logicalSha':sha(logical.read_bytes()),'vaultSha':sha(vault.read_bytes()),'integrity':'Both OK/FK clean, schema3'}
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--synthetic-lab23-copy',type=pathlib.Path,required=True);p.add_argument('--phase',choices=['failed','recovered'],default='failed');p.add_argument('--prefix',choices=['legacy23','legacy24'],default='legacy23');a=p.parse_args();print(json.dumps(diagnose(a.synthetic_lab23_copy,a.phase,a.prefix),indent=2))
