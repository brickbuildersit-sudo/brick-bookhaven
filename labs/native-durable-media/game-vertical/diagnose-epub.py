#!/usr/bin/env python3
"""Read only the explicit synthetic lab16 SQLite copies; never user data."""
import argparse, hashlib, json, pathlib, sqlite3

EXPECTED={"legacy":("txt",78,"4aa54505e01c9b03b2f3b2e428b457a46d0bc1569bf89b887bdb6bfeb2577268"),"legacy PDF fixture":("pdf",955,"70f874f2dcc7e1a5fa6056186686e5d7625cda9a688a0cd25058d170728457d1"),"QA EPUB reflow":("epub",4443,"b4c26049c630d218404daea27f7fa4ff80df5b2b449f29e875725cb1c1e9d1fc")}

def checked(path):
    c=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert c.execute("pragma integrity_check").fetchall()==[("ok",)] and not c.execute("pragma foreign_key_check").fetchall()
    return c

def diagnose(path):
    logical=path/"epub16-logical.sqlite";vault=path/"epub16-authority.sqlite"
    with checked(logical) as c:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(6,"ACTIVE")]
        rows=c.execute("select e.title,e.format,m.size,m.sha256,e.entry_id,e.incarnation,e.phase,p.page,p.reader_record from entries e join progress p using(entry_id) join refs r using(entry_id) join media m using(media_id) order by e.title").fetchall()
        assert len(rows)==3 and all(row[6]=="LIVE" and tuple(row[1:4])==EXPECTED[row[0]] for row in rows)
        epub=next(r for r in rows if r[0]=="QA EPUB reflow");record=json.loads(epub[8])["text"]
        assert record["marks"]==[{"block":"b0","offset":0}] and len(record["notes"])==1 and record["notes"][0]["text"]=="NotaEPUBQA"
        legacy=next(r for r in rows if r[0]=="legacy");assert json.loads(legacy[8])["text"]["notes"][0]["text"]=="Nota anterior"
        pdf=next(r for r in rows if r[1]=="pdf");assert pdf[7]==2 and json.loads(pdf[8])["graphic"]["index"]==1
        receipts=c.execute("select entry_id,incarnation,before_revision,after_revision,kind from reader_receipts order by before_revision").fetchall();assert receipts==[(epub[4],epub[5],4,5,"text"),(epub[4],epub[5],5,6,"text")]
    with checked(vault) as c:
        intents=c.execute("select format,size,sha256,phase from intents order by format").fetchall();assert sorted(intents)==sorted((*v,"done") for v in EXPECTED.values())
    return {"authority":state,"entries":[list(r[:8]) for r in rows],"epubMark":record["marks"],"epubNote":{k:v for k,v in record["notes"][0].items() if k!="created"},"receipts":receipts,"vaultIntents":intents,"integrity":"both OK; no foreign-key violations","sqliteHashes":[hashlib.sha256(p.read_bytes()).hexdigest() for p in (logical,vault)]}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-lab16-copy",required=True,type=pathlib.Path);print(json.dumps(diagnose(p.parse_args().synthetic_lab16_copy),indent=2))
