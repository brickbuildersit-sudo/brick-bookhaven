"""Original CBR fixtures for actual game parser/reader comparison. No personal data."""
import hashlib,json,pathlib,struct,sys,zlib
if len(sys.argv) not in (2,3) or (len(sys.argv)==3 and sys.argv[2]!='--small-only'):raise SystemExit('Usage: game-fixtures.py NEW_OUTPUT [--small-only]')
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=False)
def rh4(kind,flags,body):
    hdr=struct.pack('<BHH',kind,flags,7+len(body))+body;return struct.pack('<H',zlib.crc32(hdr)&0xffff)+hdr
def v(n):
    b=bytearray()
    while n>127:b.append((n&127)|128);n>>=7
    b.append(n);return bytes(b)
def rh5(body):
    raw=v(len(body))+body;return struct.pack('<I',zlib.crc32(raw))+raw
def write(path,version,entries):
    with path.open('wb') as f:
        if version==4:
            f.write(b'Rar!\x1a\x07\x00'+rh4(0x73,0,b'\x00'*6))
            for name,data in entries:
                n=name.encode();body=struct.pack('<IIBIIBBHI',len(data),len(data),3,zlib.crc32(data),0,20,0x30,len(n),0o100644)+n
                f.write(rh4(0x74,0x8000,body));f.write(data)
            f.write(rh4(0x7b,0,b''))
        else:
            f.write(b'Rar!\x1a\x07\x01\x00'+rh5(v(1)+v(0)+v(0)))
            for name,data in entries:
                n=name.encode();body=v(2)+v(2)+v(len(data))+v(4)+v(len(data))+v(0o100644)+struct.pack('<I',zlib.crc32(data))+v(0)+v(1)+v(len(n))+n
                f.write(rh5(body));f.write(data)
            f.write(rh5(v(5)+v(0)+v(0)))
def png(color):
    def chunk(t,d):return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
    w,h=100,150
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+bytes(color)*w)*h))+chunk(b'IEND',b'')
def sha(data):return hashlib.sha256(data).hexdigest()
def make(name,title,version,colors,large=False,hostile=None):
    path=out/name;path.parent.mkdir(exist_ok=True,parents=True)
    images=[('pages/2.png',png(colors[1])),('pages/1.png',png(colors[0]))]
    entries=[('ComicInfo.xml',f'<ComicInfo><Title>{title}</Title><Series>Fixture</Series></ComicInfo>'.encode()),*images]
    if large:
        for i in range(4):entries.append((f'padding/{i}.bin',bytes([i+1])*17*1024*1024))
    if hostile=='traversal':entries.append(('../bad.txt',b'bad'))
    if hostile=='duplicate':entries.append(('pages/1.png',png((0,0,0))))
    write(path,version,entries)
    return {'name':name,'title':title,'version':version,'size':path.stat().st_size,'hash':sha(path.read_bytes()),'pages':[{ 'name':n,'hash':sha(b),'width':100,'height':150} for n,b in sorted(images)],'hostile':hostile}
rows=[make('small4.cbr','QA RAR4',4,[(30,100,200),(20,60,30)]),make('small5.cbr','QA RAR5',5,[(100,40,10),(70,90,20)])]
if len(sys.argv)==2:rows += [make('a/same.cbr','QA same title',4,[(201,35,80),(90,100,80)],True),make('b/same.cbr','QA same title',5,[(25,111,210),(60,80,90)],True),make('bad-path.cbr','QA bad path',4,[(20,20,20),(30,30,30)],hostile='traversal'),make('bad-dupe.cbr','QA bad duplicate',5,[(20,20,20),(30,30,30)],hostile='duplicate')]
(out/'manifest.json').write_text(json.dumps(rows,indent=2));print([(r['name'],r['size'],r['version']) for r in rows])
