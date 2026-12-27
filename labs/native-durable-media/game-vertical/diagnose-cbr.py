#!/usr/bin/env python3
"""Read only the explicit synthetic lab18 SQLite copies; never user data."""
import argparse, hashlib, json, pathlib, sqlite3

EXPECTED={"legacy":("txt",78,"4aa54505e01c9b03b2f3b2e428b457a46d0bc1569bf89b887bdb6bfeb2577268"),"legacy PDF fixture":("pdf",955,"70f874f2dcc7e1a5fa6056186686e5d7625cda9a688a0cd25058d170728457d1"),"QA RAR4":("cbr",850,"ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26"),"QA RAR5":("cbr",816,"e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d")}

def checked(path):
    c=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert c.execute("pragma integrity_check").fetchall()==[("ok",)] and not c.execute("pragma foreign_key_check").fetchall()
    return c

def diagnose(path):
    logical=path/"cbr18-logical.sqlite";vault=path/"cbr18-authority.sqlite"
    with checked(logical) as c:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(8,"ACTIVE")]
        rows=c.execute("select e.title,e.format,m.size,m.sha256,e.entry_id,e.incarnation,e.phase,p.page,p.reader_record from entries e join progress p using(entry_id) join refs r using(entry_id) join media m using(media_id) order by e.title").fetchall()
        assert len(rows)==4 and all(row[6]=="LIVE" and tuple(row[1:4])==EXPECTED[row[0]] for row in rows)
        comics=[r for r in rows if r[1]=="cbr"];assert len(comics)==2 and len({r[4] for r in comics})==2 and len({r[5] for r in comics})==2
        record={r[0]:json.loads(r[8])["graphic"] for r in comics}
        assert all(r[7]==0 and record[r[0]]["index"]==1 and record[r[0]]["mode"]=="ltr" for r in comics)
        r4,r5=comics
        legacy=next(r for r in rows if r[0]=="legacy");assert json.loads(legacy[8])["text"]["notes"][0]["text"]=="Nota anterior"
        pdf=next(r for r in rows if r[1]=="pdf");assert pdf[7]==2 and json.loads(pdf[8])["graphic"]["index"]==1
        receipts=c.execute("select entry_id,incarnation,before_revision,after_revision,kind from reader_receipts order by before_revision").fetchall();assert receipts==[(r4[4],r4[5],4,5,"graphic"),(r5[4],r5[5],7,8,"graphic")]
    with checked(vault) as c:
        intents=c.execute("select format,size,sha256,phase from intents order by format").fetchall();assert sorted(intents)==sorted((*v,"done") for v in EXPECTED.values())
    return {"authority":state,"entries":[list(r[:8]) for r in rows],"comicGraphic":record,"receipts":receipts,"vaultIntents":intents,"integrity":"both OK; no foreign-key violations","sqliteHashes":[hashlib.sha256(p.read_bytes()).hexdigest() for p in (logical,vault)]}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-lab18-copy",required=True,type=pathlib.Path);print(json.dumps(diagnose(p.parse_args().synthetic_lab18_copy),indent=2))
