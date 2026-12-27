#!/usr/bin/env python3
"""Read-only audit of copied QA27 mixed native source authority, never a live DB."""
import argparse,hashlib,json,pathlib,sqlite3
TYPE="application/x-bh-legacy"
FIXTURES={"legacy":"legacy.txt","legacy PDF fixture":"legacy.pdf","new PDF fixture":"new.pdf","TXT Drive QA":"new.txt"}
def sha(b):return hashlib.sha256(b).hexdigest()
def connect(path):
    db=sqlite3.connect(path.resolve().as_uri()+"?mode=ro",uri=True)
    assert db.execute("pragma integrity_check").fetchall()==[("ok",)] and not db.execute("pragma foreign_key_check").fetchall()
    assert db.execute("pragma user_version").fetchone()==(3,)
    return db
def audit(root,fixtures,expected=8):
    logical=root/"combined27-logical.sqlite";vault=root/"combined27-vault.sqlite"
    with connect(logical) as c,connect(vault) as v:
        revision,mode,digest=c.execute("select revision,mode,export_digest from authority").fetchone();assert mode=="ACTIVE" and revision>=5
        assert c.execute("select digest,phase,started_revision,activated_revision from migration_intent").fetchall()==[(digest,"ACTIVE",1,2)]
        rows=c.execute("select e.entry_id,e.incarnation,title,e.format,metadata,m.media_id,m.sha256,m.kind,m.size,p.page,p.reader_record from entries e join refs r using(entry_id) join media m using(media_id) join progress p using(entry_id) where phase='LIVE' and slot='source' order by title").fetchall()
        assert len(rows)==expected and c.execute("select count(*) from entries").fetchone()==(expected,)
        entries=[]
        for entry,inc,title,fmt,raw,media,h,kind,size,page,reader in rows:
            meta=json.loads(raw);record=json.loads(reader)
            generation,gh,gk,gs=v.execute("select generation,sha256,format,size from entries join generations using(generation) where entry_id=?",(media,)).fetchone()
            payload=(root/("combined27-"+generation+".bin")).read_bytes();assert (gh,gk,gs,sha(payload),len(payload))==(h,kind,size,h,size)
            result={"title":title,"hash":h,"bytes":size,"kind":kind,"page":page}
            if title in FIXTURES:
                assert fmt==kind and h==meta["contentHash"] and "sourceRepresentation" not in meta and payload==(fixtures/FIXTURES[title]).read_bytes()
                if title=="legacy":assert record["text"]["notes"][0]["text"]=="Nota anterior"
                if title.endswith("PDF fixture"):assert page==2 and record["graphic"]["index"]==1
                if title=="TXT Drive QA":
                    assert meta["driveId"]=="fixture-new-txt" and meta["driveVersion"]=="fixture-v1" and meta["collectionPath"]==[{"id":"fixture-parent","title":"Archivo QA"},{"id":"fixture-child","title":"Lecturas QA"}]
                    assert len(record["text"]["marks"])>=1;result["markers"]=len(record["text"]["marks"])
            else:
                assert kind==TYPE and meta["sourceRepresentation"]=="legacy-derived-v1" and meta["contentHash"]!=h and meta["legacyDerivedHash"]==h
                assert c.execute("select value from aliases where entry_id=?",(entry,)).fetchall()==[(meta["contentHash"],)]
                doc=json.loads(payload);assert (doc["entryId"],doc["incarnation"],doc["historicalHash"],doc["originalFormat"])==(entry,inc,meta["contentHash"],fmt)
                if fmt=="epub":assert record["text"]["notes"][0]["text"]=="Nota anterior EPUB"
                else:assert len(doc["pages"])==2 and record["graphic"]["index"]==1
                if title=="new":assert set(doc["covers"])=={"front","back"}
            entries.append(result)
        assert sum(e["kind"]==TYPE for e in entries)==4
        assert v.execute("select count(*) from generations").fetchone()==(expected,)
        assert v.execute("select count(*) from intents where phase='done'").fetchone()==(expected,)
    return {"revision":revision,"mode":mode,"migrationDigest":digest,"entries":entries,"logicalSha":sha(logical.read_bytes()),"vaultSha":sha(vault.read_bytes()),"integrity":"PASS"}
if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--synthetic-copy",type=pathlib.Path,required=True);p.add_argument("--synthetic-fixtures",type=pathlib.Path,required=True);p.add_argument("--expected",type=int,choices=[7,8],default=8);a=p.parse_args();print(json.dumps(audit(a.synthetic_copy,a.synthetic_fixtures,a.expected),indent=2,ensure_ascii=False))
