#!/usr/bin/env python3
"""Independent comparison of mixed QA27 actual SQLite quota retry."""
import argparse
import hashlib
import json
import pathlib
import sqlite3


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def open_checked(p):
    c=sqlite3.connect(p.resolve().as_uri()+'?mode=ro',uri=True)
    assert c.execute('pragma integrity_check').fetchall()==[('ok',)]
    assert not c.execute('pragma foreign_key_check').fetchall()
    return c


def audit(before,after):
    logical='logical-normalized-lab.sqlite';vault='authority.sqlite'
    assert sha(before/vault)==sha(after/vault)
    open_checked(after/vault).close()
    with open_checked(before/logical) as old,open_checked(after/logical) as new:
        assert old.execute('select revision,mode from authority').fetchall()==[(16,'ACTIVE')]
        assert new.execute('select revision,mode from authority').fetchall()==[(17,'ACTIVE')]
        tables=lambda c:set(c.execute("select name from sqlite_master where type='table'"))
        assert tables(old)==tables(new) and ('qa_quota_probe',) not in tables(new)
        for t, in tables(old)-{('authority',),('reader_receipts',)}:
            assert set(old.execute('select * from '+t))==set(new.execute('select * from '+t)),t
        previous=set(old.execute('select * from reader_receipts'));current=set(new.execute('select * from reader_receipts'))
        assert previous<current
        receipt,=current-previous
        assert receipt[1]=='1dacc3ac-800e-4d83-b8f0-632cffbf7de2' and receipt[3:5]==(16,17)
        assert new.execute('pragma max_page_count').fetchone()[0]>new.execute('pragma page_count').fetchone()[0]
    files=lambda root:{p.name:sha(p) for p in (root/'media').iterdir()}
    assert files(before)==files(after) and len(files(after))==9
    return {'revision':17,'new_receipt':receipt[0],'previous_rows_unchanged':True,'vault_sha':sha(after/vault),'logical_sha':sha(after/logical),'unchanged_files':9,'result':'PASS'}


if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--before',type=pathlib.Path,required=True);p.add_argument('--after',type=pathlib.Path,required=True);a=p.parse_args();print(json.dumps(audit(a.before,a.after),indent=2))
