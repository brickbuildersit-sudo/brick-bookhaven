#!/usr/bin/env python3
"""Read-only, exact synthetic lab13 post-fault invariant; not a general user DB inspector."""
import argparse, hashlib, json, pathlib, sqlite3

EXPECTED=[("legacy","txt",78,"4aa54505e01c9b03b2f3b2e428b457a46d0bc1569bf89b887bdb6bfeb2577268"),("legacy PDF fixture","pdf",955,"70f874f2dcc7e1a5fa6056186686e5d7625cda9a688a0cd25058d170728457d1"),("new","txt",10519,"799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46"),("new PDF fixture","pdf",946,"449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496")]

def checked_db(path):
    connection=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert connection.execute("pragma integrity_check").fetchone()==("ok",)
    assert connection.execute("pragma foreign_key_check").fetchall()==[]
    return connection

def diagnose(path):
    logical=path/"logical.sqlite";authority=path/"authority.sqlite"
    with checked_db(logical) as c:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(6,"ACTIVE")]
        entries=c.execute("select title,phase,position from entries order by title").fetchall();assert entries==[(r[0],"LIVE",i) for i,r in enumerate(EXPECTED)]
        refs=c.execute("select e.title,m.kind,m.size,m.sha256 from entries e join refs r using(entry_id) join media m using(media_id) order by e.title").fetchall();assert refs==EXPECTED
        assert c.execute("select count(*) from sqlite_master where name='lab_quota_probe'").fetchone()==(0,)
        assert c.execute("select count(*) from notes").fetchone()==c.execute("select count(*) from bookmarks").fetchone()==(1,)
    with checked_db(authority) as c:
        intents=c.execute("select phase,format,size,sha256,count(*) from intents group by phase,format,size,sha256").fetchall()
        assert sorted(intents)==sorted([("done",f,size,sha,1) for _,f,size,sha in EXPECTED]+[("abandoned", "txt", EXPECTED[2][2],EXPECTED[2][3],1)])
    sizes={"bin":[],"stage":[]}
    for line in (path/"media-list.txt").read_text(encoding="utf-8-sig").splitlines():
        if not line.startswith("-rw"):continue
        fields=line.split();suffix=fields[-1].split(".")[-1];assert suffix in sizes;sizes[suffix].append(int(fields[4]))
    assert sorted(sizes["bin"])==[78,946,955,10519] and sizes["stage"]==[4096]
    return {"logicalSha256":hashlib.sha256(logical.read_bytes()).hexdigest(),"vaultSha256":hashlib.sha256(authority.read_bytes()).hexdigest(),"integrity":"ok both; no FK violations","authority":state,"entries":entries,"refs":refs,"quotaProbeTableAbsent":True,"notes":1,"bookmarks":1,"intents":intents,"mediaSizes":sizes}

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--synthetic-lab13-copy",type=pathlib.Path,required=True)
    print(json.dumps(diagnose(parser.parse_args().synthetic_lab13_copy),indent=2))
