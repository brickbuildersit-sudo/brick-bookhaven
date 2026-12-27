#!/usr/bin/env python3
"""Only copied QA27 synthetic states; exact native restoration audit."""
import argparse
import hashlib
import json
import pathlib
import sqlite3


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def connect(path):
    c = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    assert c.execute("pragma integrity_check").fetchall() == [("ok",)]
    assert not c.execute("pragma foreign_key_check").fetchall()
    return c


def audit(before, pending, failed, committed):
    logical = "combined27-logical.sqlite"
    vault = "combined27-vault.sqlite"
    assert sha(before / vault) == sha(pending / vault) == sha(failed / vault)
    assert sha(pending / logical) == sha(failed / logical)
    with connect(before / logical) as b, connect(pending / logical) as p, connect(committed / logical) as c, connect(committed / vault) as v:
        states = ((b, 9, [("LIVE", 7), ("RETIRED", 1)]), (p, 10, [("LIVE", 7), ("PENDING", 1), ("RETIRED", 1)]), (c, 11, [("LIVE", 8), ("RETIRED", 1)]))
        for db, revision, counts in states:
            assert db.execute("select revision,mode from authority").fetchall() == [(revision, "ACTIVE")]
            assert db.execute("select phase,count(*) from entries group by phase").fetchall() == counts
        first = p.execute("select * from restore_intents").fetchall()
        final = c.execute("select * from restore_intents").fetchall()
        assert len(first) == len(final) == 1 and first[0][:-1] == final[0][:-1]
        op, removed, old, old_inc, new, new_inc, media, rev, digest, kind, size, done = final[0]
        assert first[0][-1] == "pending" and done == "done" and rev == 9 and len({old, old_inc, new, new_inc, media}) == 5
        query = "select title,format,page,reader_record,metadata from entries join progress using(entry_id) where entry_id=?"
        old_row = b.execute(query, (old,)).fetchone()
        assert old_row == c.execute(query, (old,)).fetchone()
        new_row = c.execute(query, (new,)).fetchone()
        assert old_row[:4] == new_row[:4] and new_row[2] == 2
        old_meta, new_meta = json.loads(old_row[4]), json.loads(new_row[4])
        for key in ("entryId", "incarnation", "pdfKey"):
            assert old_meta.pop(key) != new_meta.pop(key)
        assert old_meta == new_meta
        for entry, in b.execute("select entry_id from entries where phase='LIVE'"):
            assert b.execute(query, (entry,)).fetchone() == c.execute(query, (entry,)).fetchone()
        assert c.execute("select op_id,entry_id,incarnation from removal_receipts").fetchall() == [(removed, old, old_inc)]
        gen, got_hash, got_format, got_size = v.execute("select generation,sha256,format,size from entries join generations using(generation) where entry_id=?", (media,)).fetchone()
        payload = committed / ("combined27-" + gen + ".bin")
        assert (sha(payload), payload.stat().st_size, got_hash, got_format, got_size) == (digest, size, digest, kind, size)
        old_files = {x.name: sha(x) for x in before.glob("*.bin")}
        new_files = {x.name: sha(x) for x in committed.glob("*.bin")}
        assert len(old_files) == 7 and len(new_files) == 8 and new_files.pop(payload.name) == digest and old_files == new_files
        assert v.execute("select phase,count(*) from gc_intents group by phase").fetchall() == [("done", 1)]
    return {"restore_same_op": "PASS", "old_tombstone_and_reader": "PASS", "new_original_sha": digest, "new_generation": gen, "retained_media": 7, "logical_sha": sha(committed / logical), "vault_sha": sha(committed / vault)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for name in ("before", "pending", "failed", "committed"):
        parser.add_argument("--" + name, type=pathlib.Path, required=True)
    args = parser.parse_args()
    print(json.dumps(audit(args.before, args.pending, args.failed, args.committed), indent=2))
