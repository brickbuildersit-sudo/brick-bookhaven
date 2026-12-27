#!/usr/bin/env python3
"""Read-only exact synthetic lab19 state, before and after retry retest."""
import argparse,hashlib,json,pathlib,sqlite3
SOURCE="1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1"
COVER="933678b10b7964e1771ef4ba9964846c8ac3ee07485b1865784935ce32c53c6a"

def checked(path):
    c=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert c.execute("pragma integrity_check").fetchall()==[("ok",)] and not c.execute("pragma foreign_key_check").fetchall();return c

def diagnose(path):
    logical=path/"cover19-logical.sqlite";vault=path/"cover19-authority.sqlite"
    hashes=[]
    for before,after in [(logical,path/"cover19-retry-logical.sqlite"),(vault,path/"cover19-retry-authority.sqlite")]:
        assert before.read_bytes()==after.read_bytes(),"State changed across retry test";hashes.append(hashlib.sha256(before.read_bytes()).hexdigest())
    with checked(logical) as c:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(5,"ACTIVE")]
        entries=c.execute("select title,phase,entry_id,incarnation,metadata from entries order by title").fetchall();assert len(entries)==3 and all(x[1]=="LIVE" for x in entries)
        comic=next(r for r in entries if r[0]=="new");record=json.loads(comic[4]);assert record["coverFrontHash"]==COVER and record["coverFrontSize"]==57153 and record["coverFrontSourceHash"]==SOURCE and record["coverFrontSourcePage"]==1
        links=c.execute("select r.slot,m.media_id,m.sha256,m.kind,m.size from refs r join media m using(media_id) where r.entry_id=? order by r.slot",(comic[2],)).fetchall();assert links==[("coverFront",record["coverFront"],COVER,"image/png",57153),("source",record["comicKey"],SOURCE,"cbz",114490)]
        page,reader=c.execute("select page,reader_record from progress where entry_id=?",(comic[2],)).fetchone();assert page==0 and json.loads(reader)["graphic"]["index"]==1
        receipts=c.execute("select entry_id,incarnation,before_revision,after_revision,kind from reader_receipts").fetchall();assert receipts==[(comic[2],comic[3],4,5,"graphic")]
        assert c.execute("select count(*) from notes").fetchone()==c.execute("select count(*) from bookmarks").fetchone()==(1,)
        pdf=next(r for r in entries if r[0]=="legacy PDF fixture");assert c.execute("select page from progress where entry_id=?",(pdf[2],)).fetchone()==(2,)
    with checked(vault) as c:
        intents=c.execute("select format,size,sha256,phase from intents order by format").fetchall();assert len(intents)==4 and all(r[3]=="done" for r in intents) and ("image/png",57153,COVER,"done") in intents and ("cbz",114490,SOURCE,"done") in intents
    return {"authority":state,"entry":comic[2],"incarnation":comic[3],"refs":links,"reader":json.loads(reader),"receipts":receipts,"vaultIntents":intents,"oldNoteMarkAndPdf2":"PASS","byteIdenticalAfterRetry":True,"sqliteHashes":hashes,"integrity":"Both OK; no FK violations"}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-lab19-copy",required=True,type=pathlib.Path);print(json.dumps(diagnose(p.parse_args().synthetic_lab19_copy),indent=2))
