#!/usr/bin/env python3
"""Audit copied native Drive synthetic lab SQLite + payloads; never accesses a live/user DB."""
import argparse,hashlib,json,pathlib,sqlite3
HASH="799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46"
TYPE="application/x-bh-legacy"
def sha(b):return hashlib.sha256(b).hexdigest()
def connect(path):
    db=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert db.execute("pragma integrity_check").fetchall()==[("ok",)] and not db.execute("pragma foreign_key_check").fetchall()
    assert db.execute("pragma user_version").fetchone()==(3,)
    return db
def audit(root,prefix):
    logical=root/(prefix+"-logical.sqlite");vault=root/(prefix+"-vault.sqlite")
    with connect(logical) as c,connect(vault) as v:
        revision,mode,digest=c.execute("select revision,mode,export_digest from authority").fetchone();assert mode=="ACTIVE" and revision>=4
        assert c.execute("select digest,phase,started_revision,activated_revision from migration_intent").fetchall()==[(digest,"ACTIVE",1,2)]
        rows=c.execute("select e.entry_id,e.incarnation,title,e.format,metadata,m.media_id,m.sha256,m.kind,m.size,p.reader_record from entries e join refs r using(entry_id) join media m using(media_id) join progress p using(entry_id) where phase='LIVE' and slot='source' order by title").fetchall()
        assert len(rows)==5 and c.execute("select count(*) from entries").fetchone()==(5,)
        entries=[]
        for entry,inc,title,fmt,raw,media,digest2,kind,size,reader in rows:
            meta=json.loads(raw);record=json.loads(reader)
            generation,h,k,n=v.execute("select generation,sha256,format,size from entries join generations using(generation) where entry_id=?",(media,)).fetchone()
            payload=(root/(prefix+"-"+generation+".bin")).read_bytes();assert (h,k,n,sha(payload),len(payload))==(digest2,kind,size,digest2,size)
            result={"title":title,"hash":digest2,"bytes":size,"kind":kind}
            if title=="TXT Drive QA":
                assert fmt==kind=="txt" and h==HASH and size==10519 and meta["driveId"]=="fixture-new-txt" and meta["driveVersion"]=="fixture-v1" and meta["contentHash"]==HASH
                assert meta["collectionPath"]==[{"id":"fixture-parent","title":"Archivo QA"},{"id":"fixture-child","title":"Lecturas QA"}]
                assert "sourceRepresentation" not in meta and payload.startswith("Párrafo 1.".encode("utf8"))
                result.update(driveId=meta["driveId"],version=meta["driveVersion"],path=meta["collectionPath"],markerCount=len(record.get("text",{}).get("marks",[])))
            else:
                assert kind==TYPE and meta["sourceRepresentation"]=="legacy-derived-v1" and meta["contentHash"]!=h and meta["legacyDerivedHash"]==h
                assert c.execute("select value from aliases where entry_id=?",(entry,)).fetchall()==[(meta["contentHash"],)]
                document=json.loads(payload);assert (document["entryId"],document["incarnation"],document["historicalHash"],document["originalFormat"])==(entry,inc,meta["contentHash"],fmt)
                if fmt=="epub":assert record["text"]["notes"][0]["text"]=="Nota anterior EPUB"
                else:assert len(document["pages"])==2 and record["graphic"]["index"]==1
                if title=="new":assert set(document["covers"])=={"front","back"}
            entries.append(result)
        assert v.execute("select count(*) from generations").fetchone()==(5,)
        assert v.execute("select count(*) from intents where phase='done'").fetchone()==(5,)
    return {"revision":revision,"mode":mode,"migrationDigest":digest,"entries":entries,"logicalSha":sha(logical.read_bytes()),"vaultSha":sha(vault.read_bytes()),"integrity":"PASS"}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-copy",type=pathlib.Path,required=True);p.add_argument("--prefix",choices=["drive25","drive26"],required=True);a=p.parse_args();print(json.dumps(audit(a.synthetic_copy,a.prefix),indent=2,ensure_ascii=False))
