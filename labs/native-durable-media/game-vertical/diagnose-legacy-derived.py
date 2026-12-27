#!/usr/bin/env python3
"""Read-only proof of exact synthetic lab22 native derived records and vault."""
import argparse,base64,hashlib,json,pathlib,sqlite3
EXPECTED={"new":("cbz","1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1",153026),"QA RAR4":("cbr","ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26",1478),"QA RAR5":("cbr","e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d",1478),"QA EPUB reflow":("epub","b4c26049c630d218404daea27f7fa4ff80df5b2b449f29e875725cb1c1e9d1fc",9000)}
KIND="application/x-bh-legacy"
def sha(data):return hashlib.sha256(data).hexdigest()
def checked(path):
    c=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert c.execute("pragma integrity_check").fetchall()==[("ok",)] and not c.execute("pragma foreign_key_check").fetchall() and c.execute("pragma user_version").fetchone()==(3,)
    return c
def diagnose(root):
    logical=root/"legacy22-logical.sqlite";vault=root/"legacy22-vault.sqlite";out=[]
    with checked(logical) as c,checked(vault) as v:
        state=c.execute("select revision,mode from authority").fetchall();assert state==[(2,"ACTIVE")]
        rows=c.execute("select title,e.format,e.entry_id,e.incarnation,metadata,e.phase,p.page,p.reader_record,r.slot,m.media_id,m.sha256,m.kind,m.size from entries e join progress p using(entry_id) join refs r using(entry_id) join media m using(media_id) order by title").fetchall();assert len(rows)==4
        assert len({r[2] for r in rows})==len({r[3] for r in rows})==len({r[10] for r in rows})==4
        for title,fmt,entry,inc,raw_meta,phase,page,raw_reader,slot,media,digest,kind,size in rows:
            expected_fmt,historical,expected_size=EXPECTED[title];meta=json.loads(raw_meta);reader=json.loads(raw_reader)
            assert (fmt,phase,page,slot,kind,size)==(expected_fmt,"LIVE",0,"source",KIND,expected_size)
            assert meta["sourceRepresentation"]=="legacy-derived-v1" and meta["legacyDerivedHash"]==digest and meta["contentHash"]==historical and historical!=digest
            assert c.execute("select value from aliases where entry_id=?",(entry,)).fetchall()==[(historical,)]
            generation,vault_hash,vault_kind,vault_size=v.execute("select generation,sha256,format,size from entries join generations using(generation) where entry_id=?",(media,)).fetchone();assert (vault_hash,vault_kind,vault_size)==(digest,kind,size)
            raw=(root/("legacy22-"+generation+".bin")).read_bytes();assert len(raw)==size and sha(raw)==digest;doc=json.loads(raw)
            assert (doc["entryId"],doc["incarnation"],doc["historicalHash"],doc["originalFormat"],doc["representation"])==(entry,inc,historical,fmt,"legacy-derived-v1")
            item={"title":title,"historicalHash":historical,"derivedHash":digest,"kind":kind,"size":size}
            if fmt=="epub":
                assert doc["kind"]=="semantic-text" and len(doc["structure"]["blocks"])==26 and "Párrafo EPUB 1.1" in doc["content"]
                assert reader["text"]["anchor"]["block"]=="b1" and reader["text"]["marks"]==[{"block":"b1","offset":0}] and reader["text"]["notes"][0]["text"]=="Nota anterior EPUB";item["blocks"]=26
            else:
                assert doc["kind"]=="decoded-pages" and len(doc["pages"])==2 and reader["graphic"]["index"]==1
                for i,p in enumerate(doc["pages"],1):
                    data=base64.b64decode(p["bytes"],validate=True);assert p["ordinal"]==i and len(data)==p["size"] and sha(data)==p["sha256"]
                item["pageDigests"]=[p["sha256"] for p in doc["pages"]]
            out.append(item)
        assert c.execute("select count(*) from bookmarks").fetchone()==c.execute("select count(*) from notes").fetchone()==(1,)
        assert c.execute("select count(*) from reader_receipts").fetchone()==(0,)
        assert v.execute("select count(*) from intents where phase='done' and format=?",(KIND,)).fetchone()==(4,) and v.execute("select count(*) from generations").fetchone()==(4,)
    return {"authority":state,"entries":out,"legacyReaderNotesMarks":"PASS","sqliteIntegrity":"Both OK, FK clean, version 3","logicalSha":sha(logical.read_bytes()),"vaultSha":sha(vault.read_bytes())}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-lab22-copy",type=pathlib.Path,required=True);print(json.dumps(diagnose(p.parse_args().synthetic_lab22_copy),indent=2))
