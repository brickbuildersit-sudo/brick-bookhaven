#!/usr/bin/env python3
"""Read-only diagnosis of the synthetic lab8 fixture, not a general LevelDB reader."""
import argparse, hashlib, json, pathlib, sqlite3, struct


def varint(data, offset):
    value = 0
    for shift in range(0, 35, 7):
        byte = data[offset]; offset += 1
        value |= (byte & 127) << shift
        if byte < 128:
            return value, offset
    raise ValueError("Varint bound")


def replay_single_log(directory):
    files = list(directory.iterdir())
    assert not any(p.suffix in (".ldb", ".sst") for p in files), "Not the known lab8 shape"
    logs = [p for p in files if p.name == "000003.log"]
    assert len(logs) == 1 and not any(p.suffix == ".log" and p != logs[0] for p in files)
    data = logs[0].read_bytes(); assert 7 <= len(data) < 32768
    keys = {}; batches = []; offset = 0
    while offset < len(data):
        _, length, kind = struct.unpack_from("<IHB", data, offset); offset += 7
        assert kind == 1 and 12 <= length <= len(data)-offset, "Only complete records permitted"
        batch = data[offset:offset+length]; offset += length
        sequence, count = struct.unpack_from("<QI", batch); pos = 12
        for _ in range(count):
            operation = batch[pos]; pos += 1
            n, pos = varint(batch, pos); key = batch[pos:pos+n]; pos += n
            if operation == 1:
                n, pos = varint(batch, pos); value = batch[pos:pos+n]; pos += n; keys[key] = value
            elif operation == 0:
                keys.pop(key, None)
            else:
                raise ValueError("Unknown write kind")
        assert pos == len(batch); batches.append([sequence, count])
    return {"sha256": hashlib.sha256(data).hexdigest(), "batches": batches, "activeKeys": len(keys),
            "importIntent": any(b"bh-native-game-import-intent-v1" in k for k in keys),
            "migrationIntent": any(b"bh-native-game-migration-intent-v1" in k for k in keys),
            "migrationWitness": any(b"bh-native-game-legacy-proof" in k for k in keys)}


def diagnose(path):
    source = path / "logical.sqlite"
    with sqlite3.connect(source.resolve().as_uri()+"?mode=ro", uri=True) as connection:
        authority = connection.execute("select revision,mode from authority").fetchall()
        entries = connection.execute("select title,phase,position from entries order by title").fetchall()
        assert authority == [(3,"ACTIVE")] and entries == [("legacy","LIVE",0),("legacy PDF fixture","LIVE",1),("new","PENDING",0)], "Not lab8 synthetic failure"
        ref = connection.execute("select m.kind,m.size,m.sha256 from entries e join refs r using(entry_id) join media m using(media_id) where e.phase='PENDING'").fetchall()
        integrity = connection.execute("pragma integrity_check").fetchone()[0]
        assert integrity == "ok" and ref == [("txt",10519,"799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46")]
    local = replay_single_log(path / "leveldb")
    assert local["batches"] == [[1,7]] and not local["importIntent"] and local["migrationIntent"] and local["migrationWitness"]
    return {"syntheticPackage":"org.brick.bookhaven.nativegamelab8","sqliteSha256":hashlib.sha256(source.read_bytes()).hexdigest(),"integrity":integrity,"authority":authority,"entries":entries,"pendingRef":ref,"localStorage":local}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(); parser.add_argument("--synthetic-lab8-copy",type=pathlib.Path,required=True)
    print(json.dumps(diagnose(parser.parse_args().synthetic_lab8_copy),indent=2))
