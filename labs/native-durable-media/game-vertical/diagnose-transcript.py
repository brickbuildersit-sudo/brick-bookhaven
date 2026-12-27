#!/usr/bin/env python3
"""Read-only assertions for exact synthetic lab20 SQLite copies."""
import argparse,hashlib,json,pathlib,sqlite3
SOURCE="70f874f2dcc7e1a5fa6056186686e5d7625cda9a688a0cd25058d170728457d1"
def checked(p):
    c=sqlite3.connect(p.resolve().as_uri()+"?mode=ro",uri=True)
    assert c.execute("pragma integrity_check").fetchall()==[("ok",)] and not c.execute("pragma foreign_key_check").fetchall()
    return c
def sha(b):return hashlib.sha256(b).hexdigest()
def diagnose(root,prefix="transcript20"):
    assert prefix in ("transcript20","transcript21")
    original=root/(prefix+"-logical.sqlite");vault=root/(prefix+"-vault.sqlite")
    with checked(original) as c:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(4,"ACTIVE")]
        entry,inc=c.execute("select entry_id,incarnation from entries where title='legacy PDF fixture' and phase='LIVE'").fetchone()
        media,source,size=c.execute("select media_id,sha256,size from media join refs using(media_id) where entry_id=? and slot='source'",(entry,)).fetchone();assert source==SOURCE and size==955
        rows=c.execute("select entry_id,incarnation,source_id,source_hash,page,document,metadata,digest from lab_transcript_pages order by page").fetchall();assert len(rows)==2
        receipts=[]
        for n,row in enumerate(rows,1):
            assert row[:5]==(entry,inc,media,SOURCE,n)
            raw_doc,raw_meta,digest=row[5:];doc,meta=json.loads(raw_doc),json.loads(raw_meta)
            assert sha((raw_doc+"\n"+raw_meta).encode())==digest
            assert doc["sourcePage"]==n and doc["extraction"]=="native" and doc["blocks"]==[{"id":f"p{n}-b0","kind":"paragraph","text":f"legacy synthetic page {n}","sourcePage":n,"chapter":None,"offset":0,"sourceRef":None}]
            assert meta["done"]==n and meta["total"]==2 and meta["textPages"]==list(range(1,n+1)) and meta["status"]==("ready" if n==2 else "preparing") and meta["size"]==size and meta["charCount"]==25*n
            receipts.append({"page":n,"digest":digest})
        page,reader=c.execute("select page,reader_record from progress where entry_id=?",(entry,)).fetchone();reader=json.loads(reader);assert page==2 and reader["graphic"]["index"]==1 and reader["text"]["anchor"]["block"]=="p2-b0"
        assert c.execute("select count(*) from notes").fetchone()==c.execute("select count(*) from bookmarks").fetchone()==(1,)
    with checked(vault) as c:
        intents=c.execute("select format,size,sha256,phase from intents order by format").fetchall();assert len(intents)==2 and all(x[3]=="done" for x in intents) and ("pdf",955,SOURCE,"done") in intents
    out={"authority":state,"sourceHash":SOURCE,"sourceSize":size,"receipts":receipts,"sourcePage2":"PASS both readers","legacyTXTnoteMark":"PASS","integrity":"Both SQLite OK; no FK violations","logicalSha":sha(original.read_bytes()),"vaultSha":sha(vault.read_bytes())}
    after=root/(prefix+"-proof-logical.sqlite");after_vault=root/(prefix+"-proof-vault.sqlite")
    if after.exists() and after_vault.exists():
        assert original.read_bytes()==after.read_bytes() and vault.read_bytes()==after_vault.read_bytes(),"Unexpected DB mutation during proof";out["byteIdenticalAfterNegativeReplayProof"]=True
    return out
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-lab20-copy",type=pathlib.Path,required=True);p.add_argument("--prefix",choices=["transcript20","transcript21"],default="transcript20");a=p.parse_args();print(json.dumps(diagnose(a.synthetic_lab20_copy,a.prefix),indent=2))
