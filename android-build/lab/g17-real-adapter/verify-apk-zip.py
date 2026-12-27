#!/usr/bin/env python3
"""Check ZIP local and central entry names and CRC; no extraction or execution."""
import struct,sys,zipfile
with zipfile.ZipFile(sys.argv[1]) as z,open(sys.argv[1],'rb') as f:
    names=set()
    for entry in z.infolist():
        if entry.filename in names:raise SystemExit('Duplicate ZIP entry')
        names.add(entry.filename)
        f.seek(entry.header_offset);h=f.read(30)
        if len(h)!=30 or h[:4]!=b'PK\x03\x04':raise SystemExit('Invalid local ZIP header')
        n=struct.unpack_from('<H',h,26)[0]
        local=f.read(n).decode('utf-8' if entry.flag_bits&0x800 else 'cp437')
        if local!=entry.filename or '\\' in local:raise SystemExit('ZIP local/central name mismatch')
    if z.testzip() is not None:raise SystemExit('Corrupt ZIP entry CRC')
print('PASS ZIP local/central names, unique names and CRC')
