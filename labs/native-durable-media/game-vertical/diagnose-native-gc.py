#!/usr/bin/env python3
"""Read-only exact QA27 proof; accepts copied synthetic directories, never device paths."""
import argparse
import hashlib
import json
import pathlib
import sqlite3


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def open_copy(path):
    c = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    assert c.execute("pragma integrity_check").fetchall() == [("ok",)]
    assert not c.execute("pragma foreign_key_check").fetchall()
    return c


def gc_audit(before, prepared, done):
    folders = (before, prepared, done)
    logical = [p / "combined27-logical.sqlite" for p in folders]
    vault = [p / "combined27-vault.sqlite" for p in folders]
    assert len(set(map(digest, logical))) == 1
    with open_copy(logical[0]) as c, open_copy(vault[0]) as previous, open_copy(vault[1]) as p, open_copy(vault[2]) as d:
        assert c.execute("select revision,mode from authority").fetchall() == [(9, "ACTIVE")]
        assert c.execute("select phase,count(*) from entries group by phase").fetchall() == [("LIVE", 7), ("RETIRED", 1)]
        retired = c.execute("select entry_id,incarnation,media_id,page from entries join refs using(entry_id) join progress using(entry_id) where phase='RETIRED' and slot='source'").fetchall()
        assert len(retired) == 1
        owner, incarnation, media, page = retired[0]
        assert page == 2
        receipt = c.execute("select op_id,after_revision,digest from removal_receipts where entry_id=? and incarnation=?", (owner, incarnation)).fetchall()
        assert len(receipt) == 1
        op, rev, rdigest = receipt[0]
        generation = previous.execute("select generation,sha256,format,size from entries join generations using(generation) where entry_id=?", (media,)).fetchone()
        gen, sha, fmt, size = generation
        expected = (gen, media, op, owner, incarnation, rev, rdigest, sha, fmt, size)
        assert fmt == "pdf" and size == 946
        assert p.execute("select * from gc_intents").fetchall() == [expected + ("prepared",)]
        assert d.execute("select * from gc_intents").fetchall() == [expected + ("done",)]
        for table in ("entries", "generations", "intents"):
            baseline = previous.execute(f"select * from {table} order by 1").fetchall()
            assert p.execute(f"select * from {table} order by 1").fetchall() == baseline
            assert d.execute(f"select * from {table} order by 1").fetchall() == baseline
        gone = "combined27-" + gen + ".bin"
        files = {f.name: digest(f) for f in before.glob("*.bin")}
        assert len(files) == 8 and files.pop(gone) == sha
        for folder in (prepared, done):
            assert {f.name: digest(f) for f in folder.glob("*.bin")} == files
    return {"logical_sha256": digest(logical[0]), "prepared_vault_sha256": digest(vault[1]), "done_vault_sha256": digest(vault[2]), "retained_files": len(files), "collected_bytes": size, "same_intent_prepared_done": "PASS", "integrity": "PASS"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("before", "prepared", "done"):
        parser.add_argument("--" + name, type=pathlib.Path, required=True)
    args = parser.parse_args()
    print(json.dumps(gc_audit(args.before, args.prepared, args.done), indent=2))
