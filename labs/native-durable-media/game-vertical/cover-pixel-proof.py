#!/usr/bin/env python3
"""Exact lab19 786x1704 screenshot ROI; positive blue/gold original first-page art."""
import struct,zlib,json,hashlib,sys

def paeth(a,b,c):
    p=a+b-c;pa,pb,pc=abs(p-a),abs(p-b),abs(p-c)
    return a if pa<=pb and pa<=pc else b if pb<=pc else c

def check(data):
    assert data[:8]==b"\x89PNG\r\n\x1a\n" and struct.unpack(">IIBBBBB",data[16:29])==(786,1704,8,6,0,0,0)
    off=8;chunks=[]
    while off<len(data):
        size=struct.unpack_from(">I",data,off)[0];kind=data[off+4:off+8];body=data[off+8:off+8+size];off+=12+size
        if kind==b"IDAT":chunks.append(body)
    raw=zlib.decompress(b"".join(chunks));stride=786*4;assert len(raw)==1704*(stride+1)
    prior=bytearray(stride);blue=gold=0
    for y in range(1310):
        start=y*(stride+1);f=raw[start];line=bytearray(raw[start+1:start+1+stride]);assert 0<=f<=4
        if f:
            for i in range(stride):
                a=line[i-4] if i>=4 else 0;b=prior[i];c=prior[i-4] if i>=4 else 0
                v=a if f==1 else b if f==2 else (a+b)//2 if f==3 else paeth(a,b,c);line[i]=(line[i]+v)&255
        if 1020<=y<1310:
            for x in range(300,482):
                r,g,b,_=line[x*4:x*4+4];blue+=b>r+45 and b>g+12;gold+=r>150 and g>120 and r-b>50
        prior=line
    assert blue>=10000 and gold>=10000,(blue,gold)
    return {"blue":blue,"gold":gold,"sha256":hashlib.sha256(data).hexdigest(),"roi":[300,1020,482,1310]}

if __name__=="__main__":
    print(json.dumps(check(open(sys.argv[1],"rb").read())))
