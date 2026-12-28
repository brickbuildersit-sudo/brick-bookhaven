"""Isolated CBR FD spool verification; accepts only generated/official test fixtures."""
import argparse,base64,binascii,hashlib,io,json,os,pathlib,re,resource,struct,subprocess,tempfile,time,zlib
from PIL import Image
Image.MAX_IMAGE_PIXELS=40_000_000
def digest_fd(fd,size):
    h=hashlib.sha256()
    for offset in range(0,size,65536):
        b=os.pread(fd,min(65536,size-offset),offset)
        assert len(b)==min(65536,size-offset)
        h.update(b)
    return h.hexdigest()
def bounded_child():
    resource.setrlimit(resource.RLIMIT_AS,(384*1024**2,384*1024**2))
    resource.setrlimit(resource.RLIMIT_FSIZE,(22*1024**2,22*1024**2))
    resource.setrlimit(resource.RLIMIT_CPU,(60,60))
def image_proof(path):
    with Image.open(path) as image:
        assert image.width*image.height<=40_000_000
        image.verify()
    with Image.open(path) as image:
        image.load();return {"width":image.width,"height":image.height,"pixel":list(image.convert("RGB").getpixel((0,0)))}
def sync_dir(path):
    fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY)
    try:os.fsync(fd)
    finally:os.close(fd)
def run(binary,source,root,label,fixture=False,expect=None):
    # Stage is not visible to readers; only our fresh generated ordinal
    # directory can be atomically published after exact source/output proof.
    stage=pathlib.Path(tempfile.mkdtemp(prefix="stage-",dir=root));final=root/label
    assert not final.exists()
    src=os.open(source,os.O_RDONLY|os.O_NOFOLLOW)
    dst=os.open(stage,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        size=os.fstat(src).st_size;before=digest_fd(src,size)
        start=time.monotonic()
        result=subprocess.run([str(binary),str(src),str(dst),"fixture" if fixture else "comic"],pass_fds=(src,dst),preexec_fn=bounded_child,capture_output=True,text=True,timeout=120)
        elapsed=time.monotonic()-start
        after=digest_fd(src,size);assert before==after and os.fstat(src).st_size==size
    finally:os.close(src);os.close(dst)
    report={"id":label,"sourceBytes":size,"sha":before,"seconds":round(elapsed,3),"exit":result.returncode,"stderr":result.stderr.strip()}
    if result.returncode:
        assert not final.exists();report["published"]=False
        # Retain all failed stages in this private laboratory; never auto-adopt.
        assert expect is None,(label,result.stderr)
        return report
    assert expect is not None,(label,"unexpected success")
    lines=result.stdout.splitlines();done=lines.pop().split("\t")
    assert len(done)==5 and done[0]=="DONE" and int(done[3])==len(lines)
    entries=[]
    for line in lines:
        file,role,n,hexname=line.split("\t");assert re.fullmatch(r"entry-\d{4}\.bin",file)
        name=bytes.fromhex(hexname).decode("utf8");path=stage/file;n=int(n)
        assert path.is_file() and path.stat().st_size==n and n<=22*1024**2
        h=hashlib.sha256(path.read_bytes()).hexdigest()
        item={"file":file,"name":name,"role":role,"bytes":n,"sha256":h}
        if role=="page":item.update(image_proof(path))
        entries.append(item)
    assert {p.name for p in stage.iterdir()}=={x["file"] for x in entries}
    got={x["name"]:x["sha256"] for x in entries}
    assert got==expect,(label,got,expect)
    index={"source":before,"size":size,"parser":"libarchive-3.8.12-cbr-fd-lab1","entries":entries}
    payload=json.dumps(index,sort_keys=True,separators=(",",":")).encode()
    with (stage/"index.json").open("xb") as f:
        f.write(payload);f.flush();os.fsync(f.fileno())
    sync_dir(stage);stage.rename(final);sync_dir(root)
    report.update({"published":True,"rows":len(entries),"pages":int(done[2]),"expanded":int(done[4]),"indexSha":hashlib.sha256(payload).hexdigest(),"images":[{k:x[k] for k in ("name","width","height","pixel")} for x in entries if x["role"]=="page"]})
    return report
def v(n):
    b=bytearray()
    while n>127:b.append((n&127)|128);n>>=7
    b.append(n);return bytes(b)
def rh4(kind,flags,body):
    hdr=struct.pack("<BHH",kind,flags,7+len(body))+body
    return struct.pack("<H",zlib.crc32(hdr)&0xffff)+hdr
def rh5(body):
    raw=v(len(body))+body;return struct.pack("<I",zlib.crc32(raw))+raw
def high_count(path,version):
    expected={}
    def chunk(t,d):return struct.pack(">I",len(d))+t+d+struct.pack(">I",zlib.crc32(t+d)&0xffffffff)
    with path.open("xb") as f:
        f.write(b"Rar!\x1a\x07\x00"+rh4(0x73,0,b"\x00"*6) if version==4 else b"Rar!\x1a\x07\x01\x00"+rh5(v(1)+v(0)+v(0)))
        for i in range(110,0,-1):
            w,h=512,456;color=bytes([i&255,(i*3)&255,(i*7)&255])
            data=b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",w,h,8,2,0,0,0))+chunk(b"IDAT",zlib.compress((b"\x00"+color*w)*h,0))+chunk(b"IEND",b"")
            name=f"pages/{i}.png";n=name.encode()
            if version==4:
                body=struct.pack("<IIBIIBBHI",len(data),len(data),3,zlib.crc32(data),0,20,0x30,len(n),0o100644)+n
                f.write(rh4(0x74,0x8000,body))
            else:
                body=v(2)+v(2)+v(len(data))+v(4)+v(len(data))+v(0o100644)+struct.pack("<I",zlib.crc32(data))+v(0)+v(1)+v(len(n))+n
                f.write(rh5(body))
            f.write(data);expected[name]=hashlib.sha256(data).hexdigest()
        f.write(rh4(0x7b,0,b"") if version==4 else rh5(v(5)+v(0)+v(0)))
    assert 64*1024**2<path.stat().st_size<120*1024**2
    return expected
def read_v(raw,offset):
    value=0;shift=0
    for _ in range(10):
        b=raw[offset];offset+=1;value|=(b&127)<<shift
        if not b&128:return value,offset
        shift+=7
    raise ValueError("vint")
def bad_solid_predecessor(raw):
    """Change only first RAR5 file CRC and repair intact header CRC."""
    raw=bytearray(raw);offset=8
    while offset<len(raw):
        start=offset;length,body=read_v(raw,start+4);end=body+length
        kind,p=read_v(raw,body);flags,p=read_v(raw,p)
        data_size=0
        if flags&1:_,p=read_v(raw,p)
        if flags&2:data_size,p=read_v(raw,p)
        if kind==2:
            file_flags,p=read_v(raw,p);_,p=read_v(raw,p);_,p=read_v(raw,p)
            if file_flags&2:p+=4
            assert file_flags&4 and p+4<=end
            raw[p]^=1
            struct.pack_into("<I",raw,start,zlib.crc32(raw[start+4:end]))
            return bytes(raw)
        offset=end+data_size
    raise AssertionError("No RAR5 CRC")
def unsupported_rar4_solid_flag(raw):
    raw=bytearray(raw);off=7;seen=0
    while off<len(raw):
        kind,flags,n=struct.unpack_from("<BHH",raw,off+2)
        if kind==0x74:
            seen+=1
            packed=struct.unpack_from("<I",raw,off+7)[0]
            if seen==2:
                struct.pack_into("<H",raw,off+3,flags|0x10)
                struct.pack_into("<H",raw,off,zlib.crc32(raw[off+2:off+n])&0xffff)
                return bytes(raw)
        else:packed=0
        off+=n+packed
    raise AssertionError("No second RAR4 entry")
def interrupt_then_retry(binary,source,root,expected):
    stage=pathlib.Path(tempfile.mkdtemp(prefix="kill-stage-",dir=root))
    src=os.open(source,os.O_RDONLY|os.O_NOFOLLOW);dst=os.open(stage,os.O_RDONLY|os.O_DIRECTORY|os.O_NOFOLLOW)
    try:
        before=digest_fd(src,os.fstat(src).st_size)
        with (root/"killed-manifest.txt").open("xb") as log:
            proc=subprocess.Popen([str(binary),str(src),str(dst),"comic"],pass_fds=(src,dst),preexec_fn=bounded_child,stdout=log,stderr=subprocess.DEVNULL)
            deadline=time.monotonic()+5
            while not list(stage.glob("entry-*.bin")) and proc.poll() is None and time.monotonic()<deadline:time.sleep(.001)
            assert proc.poll() is None and list(stage.glob("entry-*.bin")),"did not interrupt in spool"
            proc.kill();assert proc.wait()==-9
        assert before==digest_fd(src,os.fstat(src).st_size)
        assert not (stage/"index.json").exists() and not (root/"kill-retry").exists()
        staged=len(list(stage.glob("entry-*.bin")))
    finally:os.close(src);os.close(dst)
    r=run(binary,source,root,"kill-retry",False,expected)
    return {"killSignal":9,"partialFiles":staged,"priorStageUnpublished":True,"retry":r}
def main():
    p=argparse.ArgumentParser();p.add_argument("binary",type=pathlib.Path);p.add_argument("public",type=pathlib.Path);p.add_argument("game",type=pathlib.Path);p.add_argument("out",type=pathlib.Path);a=p.parse_args()
    a.out.mkdir(exist_ok=False);source=a.out/"sources";source.mkdir();results=[]
    public_rows=json.loads(a.public.read_text())
    for i,row in enumerate(public_rows):
        path=source/f"public-{i}.rar";path.write_bytes(base64.b64decode(row["bytes"]))
        r=run(a.binary,path,a.out,f"public-{i}",True,row["files"]);r["fixtureName"]=row["name"];results.append(r)
    for i,row in enumerate(json.loads((a.game/"manifest.json").read_text())):
        path=a.game/row["name"]
        expected=None if row["hostile"] else {x["name"]:x["hash"] for x in row["pages"]}
        if expected is not None:expected["ComicInfo.xml"]=hashlib.sha256(f'<ComicInfo><Title>{row["title"]}</Title><Series>Fixture</Series></ComicInfo>'.encode()).hexdigest()
        results.append(run(a.binary,path,a.out,f"game-{i}",False,expected))
    solid=next(row for row in public_rows if row["name"]=="rar5_multiple_files_solid")
    damaged=source/"solid-predecessor-bad-crc.rar";damaged.write_bytes(bad_solid_predecessor(base64.b64decode(solid["bytes"])))
    rejection=run(a.binary,damaged,a.out,"solid-predecessor-bad-crc",False,None);assert "data CRC" in rejection["stderr"];results.append(rejection)
    flagged=source/"rar4-solid-flag.rar";flagged.write_bytes(unsupported_rar4_solid_flag((a.game/"small4.cbr").read_bytes()))
    results.append(run(a.binary,flagged,a.out,"rar4-solid-flag",False,None))
    for version in (4,5):
        path=source/f"high{version}.rar";expected=high_count(path,version)
        r=run(a.binary,path,a.out,f"high{version}",False,expected)
        assert r["pages"]==110 and all(x["width"]==512 and x["height"]==456 for x in r["images"])
        for x in r["images"]:
            i=int(pathlib.Path(x["name"]).stem);assert x["pixel"]==[i,(i*3)&255,(i*7)&255]
        results.append(r)
    killed=interrupt_then_retry(a.binary,path,a.out,expected)
    summary={"results":results,"interruption":killed,"passed":sum(r["published"] for r in results),"rejected":sum(not r["published"] for r in results),"childPeakRSSKiB":resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss}
    (a.out/"report.json").write_text(json.dumps(summary,indent=2)+"\n")
    print(json.dumps({k:v for k,v in summary.items() if k not in ("results","interruption")}))
if __name__=="__main__":main()
