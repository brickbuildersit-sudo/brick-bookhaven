#!/usr/bin/env python3
"""Read only the explicit synthetic lab17 SQLite copies; never user data."""
import argparse, hashlib, json, pathlib, sqlite3

EXPECTED={"legacy":("txt",78,"4aa54505e01c9b03b2f3b2e428b457a46d0bc1569bf89b887bdb6bfeb2577268"),"legacy PDF fixture":("pdf",955,"70f874f2dcc7e1a5fa6056186686e5d7625cda9a688a0cd25058d170728457d1"),"new":("cbz",114490,"1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1")}

def checked(path):
    c=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert c.execute("pragma integrity_check").fetchall()==[("ok",)] and not c.execute("pragma foreign_key_check").fetchall()
    return c

def diagnose(path):
    logical=path/"cbz17-logical.sqlite";vault=path/"cbz17-authority.sqlite"
    with checked(logical) as c:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(5,"ACTIVE")]
        rows=c.execute("select e.title,e.format,m.size,m.sha256,e.entry_id,e.incarnation,e.phase,p.page,p.reader_record from entries e join progress p using(entry_id) join refs r using(entry_id) join media m using(media_id) order by e.title").fetchall()
        assert len(rows)==3 and all(row[6]=="LIVE" and tuple(row[1:4])==EXPECTED[row[0]] for row in rows)
        comic=next(r for r in rows if r[1]=="cbz");record=json.loads(comic[8])["graphic"]
        assert comic[7]==0 and record["index"]==1 and record["mode"]=="ltr"
        legacy=next(r for r in rows if r[0]=="legacy");assert json.loads(legacy[8])["text"]["notes"][0]["text"]=="Nota anterior"
        pdf=next(r for r in rows if r[1]=="pdf");assert pdf[7]==2 and json.loads(pdf[8])["graphic"]["index"]==1
        receipts=c.execute("select entry_id,incarnation,before_revision,after_revision,kind from reader_receipts order by before_revision").fetchall();assert receipts==[(comic[4],comic[5],4,5,"graphic")]
    with checked(vault) as c:
        intents=c.execute("select format,size,sha256,phase from intents order by format").fetchall();assert sorted(intents)==sorted((*v,"done") for v in EXPECTED.values())
    return {"authority":state,"entries":[list(r[:8]) for r in rows],"comicGraphic":record,"receipts":receipts,"vaultIntents":intents,"integrity":"both OK; no foreign-key violations","sqliteHashes":[hashlib.sha256(p.read_bytes()).hexdigest() for p in (logical,vault)]}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-lab17-copy",required=True,type=pathlib.Path);print(json.dumps(diagnose(p.parse_args().synthetic_lab17_copy),indent=2))
