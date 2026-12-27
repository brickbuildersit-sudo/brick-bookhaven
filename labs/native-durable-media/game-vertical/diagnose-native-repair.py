#!/usr/bin/env python3
"""Read-only audit for copied synthetic QA27 live repair proof."""
import argparse
import hashlib
import json
import pathlib
import sqlite3


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def checked(path):
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    assert db.execute("pragma integrity_check").fetchall() == [("ok",)]
    assert not db.execute("pragma foreign_key_check").fetchall()
    return db


def audit(before, damaged, done):
    logical = "combined27-logical.sqlite"
    vault = "combined27-vault.sqlite"
    assert len({sha(p / logical) for p in (before, damaged, done)}) == 1
    assert sha(before / vault) == sha(damaged / vault)
    with checked(before / logical) as catalog, checked(before / vault) as old, checked(done / vault) as new:
        assert catalog.execute("select revision,mode from authority").fetchall() == [(11, "ACTIVE")]
        target, inc, media, digest, size = catalog.execute("select new_entry,new_incarnation,media_id,sha256,size from restore_intents where phase='done'").fetchone()
        assert catalog.execute("select phase,incarnation,page from entries join progress using(entry_id) where entry_id=?", (target,)).fetchall() == [("LIVE", inc, 2)]
        old_gen = old.execute("select generation from entries where entry_id=?", (media,)).fetchone()[0]
        new_gen = new.execute("select generation from entries where entry_id=?", (media,)).fetchone()[0]
        assert old_gen != new_gen
        assert new.execute("select entry_id,prior_generation,sha256,size,phase from intents where generation=?", (new_gen,)).fetchall() == [(media, old_gen, digest, size, "done")]
        assert old.execute("select * from entries where entry_id!=? order by entry_id", (media,)).fetchall() == new.execute("select * from entries where entry_id!=? order by entry_id", (media,)).fetchall()
        assert old.execute("select * from gc_intents").fetchall() == new.execute("select * from gc_intents").fetchall()
        source = before / ("combined27-" + old_gen + ".bin")
        repaired = done / ("combined27-" + new_gen + ".bin")
        assert sha(source) == sha(repaired) == sha(damaged / "quarantined.pdf") == sha(done / "quarantined.pdf") == digest
        assert repaired.stat().st_size == size
        old_files = {p.name: sha(p) for p in before.glob("*.bin")}
        new_files = {p.name: sha(p) for p in done.glob("*.bin")}
        assert old_files.pop(source.name) == new_files.pop(repaired.name) == digest and old_files == new_files and len(old_files) == 7
    return {"same_logical": sha(done / logical), "new_vault": sha(done / vault), "old_generation": old_gen, "new_generation": new_gen, "source_hash": digest, "preserved_media": 7, "repair": "PASS"}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("before", "damaged", "done"):
        parser.add_argument("--" + name, type=pathlib.Path, required=True)
    args = parser.parse_args()
    print(json.dumps(audit(args.before, args.damaged, args.done), indent=2))
