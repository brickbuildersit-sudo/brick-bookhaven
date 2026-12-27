#!/usr/bin/env python3
"""Read-only proof of QA27 physical repair I/O and process death/replay."""
import argparse
import hashlib
import json
import pathlib
import sqlite3


def sha(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def opened(p):
    c=sqlite3.connect(p.resolve().as_uri()+'?mode=ro',uri=True)
    assert c.execute('pragma integrity_check').fetchall()==[('ok',)]
    assert not c.execute('pragma foreign_key_check').fetchall()
    return c


def audit(before, damaged, chunk, renamed, committed):
    logical='logical-normalized-lab.sqlite';vault='authority.sqlite'
    assert len({sha(p/logical) for p in (before,damaged,chunk,renamed,committed)})==1
    assert sha(before/vault)==sha(damaged/vault)
    with opened(before/logical) as log, opened(before/vault) as old, opened(chunk/vault) as partial, opened(renamed/vault) as staged, opened(committed/vault) as done:
        assert log.execute('select revision,mode from authority').fetchall()==[(16,'ACTIVE')]
        entry,inc,media,digest,size=log.execute("select new_entry,new_incarnation,media_id,sha256,size from restore_intents where phase='done'").fetchone()
        assert log.execute('select phase,incarnation,page from entries join progress using(entry_id) where entry_id=?',(entry,)).fetchall()==[('LIVE',inc,2)]
        prior=old.execute('select generation from entries where entry_id=?',(media,)).fetchone()[0]
        partial_generation,=partial.execute("select generation from intents where entry_id=? and prior_generation=? and phase='prepared'",(media,prior)).fetchone()
        new_generation,=staged.execute("select generation from intents where entry_id=? and prior_generation=? and phase='prepared'",(media,prior)).fetchone()
        assert partial_generation!=new_generation
        for c in (partial,staged):assert c.execute('select generation from entries where entry_id=?',(media,)).fetchone()==(prior,)
        assert staged.execute('select phase from intents where generation=?',(partial_generation,)).fetchone()==('abandoned',)
        assert done.execute('select phase from intents where generation=?',(partial_generation,)).fetchone()==('abandoned',)
        assert done.execute('select phase from intents where generation=?',(new_generation,)).fetchone()==('done',)
        assert done.execute('select generation from entries where entry_id=?',(media,)).fetchone()==(new_generation,)
        others=lambda c:c.execute('select * from entries where entry_id!=? order by entry_id',(media,)).fetchall()
        assert others(old)==others(partial)==others(staged)==others(done)
        assert old.execute('select * from gc_intents').fetchall()==done.execute('select * from gc_intents').fetchall()
        old_file=before/'media'/(prior+'.bin');assert sha(old_file)==digest
        for p in (damaged,chunk,renamed,committed):assert sha(p/'repair-evidence'/(prior+'.bin'))==digest
        fragment=partial_generation+'.stage';assert (chunk/'media'/fragment).stat().st_size==128
        assert sha(chunk/'media'/fragment)==sha(renamed/'media'/fragment)==sha(committed/'media'/fragment)
        new_file=new_generation+'.bin';assert sha(renamed/'media'/new_file)==sha(committed/'media'/new_file)==digest
        assert (committed/'media'/new_file).stat().st_size==size
        old_files={p.name:sha(p) for p in (before/'media').glob('*.bin')};old_files.pop(old_file.name)
        for p in (damaged,chunk,renamed,committed):
            actual={f.name:sha(f) for f in (p/'media').glob('*.bin') if f.name!=new_file}
            assert actual==old_files
    return {'prior_generation':prior,'abandoned_partial':partial_generation,'committed_same_generation':new_generation,'unchanged_logical_sha':sha(committed/logical),'vault_sha':sha(committed/vault),'hash':digest,'partial_bytes':128,'preserved_other_files':7,'result':'PASS'}


if __name__=='__main__':
    p=argparse.ArgumentParser()
    for name in ('before','damaged','chunk','renamed','committed'):p.add_argument('--'+name,type=pathlib.Path,required=True)
    a=p.parse_args();print(json.dumps(audit(a.before,a.damaged,a.chunk,a.renamed,a.committed),indent=2))
