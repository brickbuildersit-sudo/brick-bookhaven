#!/usr/bin/env python3
"""Compare copied synthetic QA27 before/after multi-process contention, read only."""
import argparse
import hashlib
import json
import pathlib
import sqlite3


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def db(path):
    c = sqlite3.connect(path.resolve().as_uri() + '?mode=ro', uri=True)
    assert c.execute('pragma integrity_check').fetchall() == [('ok',)]
    assert not c.execute('pragma foreign_key_check').fetchall()
    return c


def rows(c, table):
    return set(c.execute('select * from ' + table))


def audit(before, done):
    old = db(before / 'combined27-logical.sqlite')
    new = db(done / 'logical-normalized-lab.sqlite')
    vault = done / 'authority.sqlite'
    assert sha(before / 'combined27-vault.sqlite') == sha(vault)
    db(vault).close()
    assert old.execute('select revision,mode from authority').fetchone() == (11, 'ACTIVE')
    assert new.execute('select revision,mode from authority').fetchone() == (16, 'ACTIVE')
    alias, = new.execute("select entry_id from entries where title='QA shared source alias' and phase='RETIRED'").fetchone()
    assert new.execute("select count(*) from entries where phase='LIVE'").fetchone() == (8,)
    assert new.execute("select count(*) from entries where phase='RETIRED'").fetchone() == (2,)
    for table in ('media', 'migration_intent', 'restore_intents'):
        assert rows(old, table) == rows(new, table), table
    for table in ('entries', 'refs', 'aliases', 'collections', 'progress', 'notes', 'bookmarks'):
        assert rows(old, table) == {r for r in rows(new, table) if r[0] != alias}, table
    assert rows(old, 'reader_receipts') < rows(new, 'reader_receipts')
    receipts = rows(new, 'reader_receipts') - rows(old, 'reader_receipts')
    assert len(receipts) == 3 and {r[3:5] for r in receipts} == {(11,12),(12,13),(13,14)}
    assert rows(old, 'removal_receipts') < rows(new, 'removal_receipts')
    removal, = rows(new, 'removal_receipts') - rows(old, 'removal_receipts')
    assert removal[1] == alias and removal[3:5] == (15,16)
    assert new.execute('select media_id from refs where entry_id=?', (alias,)).fetchall() == [('858aa097-13a8-41c3-9e4a-a448e3a329a8',)]
    files = {p.name.removeprefix('combined27-'): sha(p) for p in before.glob('*.bin')}
    actual = {p.name: sha(p) for p in (done/'media').glob('*.bin')}
    assert files == actual and len(files) == 8
    return {'revision': 16, 'live': 8, 'retired': 2, 'preserved_prior_rows': True, 'new_reader_receipts':3, 'new_removal_receipts':1, 'same_vault':sha(vault), 'logical':sha(done/'logical-normalized-lab.sqlite'), 'unchanged_files':8, 'result':'PASS'}


if __name__ == '__main__':
    p=argparse.ArgumentParser();p.add_argument('--before',type=pathlib.Path,required=True);p.add_argument('--done',type=pathlib.Path,required=True)
    a=p.parse_args();print(json.dumps(audit(a.before,a.done),indent=2))
