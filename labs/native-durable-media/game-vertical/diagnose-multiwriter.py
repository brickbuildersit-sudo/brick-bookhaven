#!/usr/bin/env python3
"""Read-only synthetic lab15 receipts, process outcomes and shared-media invariant."""
import argparse, hashlib, json, pathlib, sqlite3
SHARED="5e7692d2e3eb7381baed408b22c412a37578d86ec956851f7441578cb2e48a4f"
FRESH="b0f736ce15f9730cf1b29fac5d1bbb64794b077192d2714cd58aff5b8c5fe648"

def checked(path):
    c=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True);assert c.execute("pragma integrity_check").fetchone()==("ok",) and c.execute("pragma foreign_key_check").fetchall()==[];return c

def diagnose(path):
    rounds=[]
    for number in range(1,5):
        a,b=[json.loads((path/f"round-{number}-{role}.json").read_text(encoding="utf-8")) for role in ("A","B")]
        assert a["role"]=="A" and b["role"]=="B" and a["pid"]!=b["pid"]
        if number==2: assert a["replay"]==b["replay"]=="PASS" and (a["initial"]=="PASS" or b["initial"]=="PASS")
        else: assert {a["initial"],b["initial"]}=={"PASS","DENIED"}
        rounds.append([a,b])
    collision=rounds[2];winner3=next(x["role"] for x in collision if x["initial"]=="PASS");winner4=next(x["role"] for x in rounds[3] if x["initial"]=="PASS")
    logical=path/"logical.sqlite";vault=path/"authority.sqlite"
    with checked(logical) as c:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(8,"ACTIVE")]
        rows=c.execute("select e.title,e.phase,p.page from entries e join progress p using(entry_id) order by title").fetchall();assert rows==[("competing "+winner4,"LIVE",0),("shared A","RETIRED",31 if winner3=="A" else 32),("shared B","LIVE",3)]
        refs=c.execute("select e.title,r.media_id,m.sha256,m.size from entries e join refs r using(entry_id) join media m using(media_id) order by e.title").fetchall();assert len(refs)==3 and refs[0][2:]==(FRESH,43) and refs[1][1:]==refs[2][1:] and refs[1][2:]==(SHARED,43)
        receipts=c.execute("select before_revision,after_revision,kind,count(*) from reader_receipts group by before_revision,after_revision,kind order by before_revision").fetchall();assert receipts==[(2,3,"page",1),(3,4,"page",1),(4,5,"page",1)]
        assert c.execute("select count(*) from notes").fetchone()==c.execute("select count(*) from bookmarks").fetchone()==(1,)
    with checked(vault) as c:
        intents=c.execute("select phase,sha256,format,size,count(*) from intents group by phase,sha256,format,size").fetchall();assert sorted(intents)==sorted([("done",sha,"txt",43,1) for sha in (FRESH,SHARED)])
    media=[]
    for line in (path/"media-list.txt").read_text(encoding="utf-8-sig").splitlines():
        if line.startswith("-rw"):
            fields=line.split();assert fields[-1].endswith(".bin");media.append(int(fields[4]))
    assert media==[43,43]
    return {"logicalSha256":hashlib.sha256(logical.read_bytes()).hexdigest(),"vaultSha256":hashlib.sha256(vault.read_bytes()).hexdigest(),"integrity":"both OK; no FK violations","authority":state,"entries":rows,"refs":refs,"receipts":receipts,"notes":1,"marks":1,"intents":intents,"mediaSizes":media,"rounds":rounds}

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-lab15-copy",required=True,type=pathlib.Path);print(json.dumps(diagnose(p.parse_args().synthetic_lab15_copy),indent=2))
