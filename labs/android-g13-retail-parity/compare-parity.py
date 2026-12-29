#!/usr/bin/env python3
"""Read-only local A/B screenshot evidence comparator; no capture, upload, or retiming."""
import json, hashlib, pathlib, re, sys, math
from PIL import Image
import numpy as np

def require(ok, message):
    if not ok: raise ValueError(message)

def load(p):
    return json.loads(pathlib.Path(p).read_text(encoding="utf-8"))

def sha(path):
    h=hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda:f.read(1024*1024),b""):h.update(chunk)
    return h.hexdigest()

def valid_sha(value,n=64):
    return isinstance(value,str) and re.fullmatch(r"[0-9a-f]{"+str(n)+r"}",value) is not None

def path_under(root,name,suffix):
    require(isinstance(name,str) and name and not pathlib.Path(name).is_absolute() and ".." not in pathlib.Path(name).parts,"invalid local relative path")
    p=root/name
    require(p.suffix.lower()==suffix and not any(x.is_symlink() for x in (p,*p.parents) if x!=root and root in x.parents),"invalid file type or symlink")
    r=p.resolve()
    require(root in r.parents and r.is_file(),"outside local evidence folder or missing file")
    return r

def rect(value,size):
    require(isinstance(value,list) and len(value)==4 and all(type(v)==int for v in value),"invalid ROI")
    x,y,w,h=value
    require(x>=0 and y>=0 and w>0 and h>0 and x+w<=size[0] and y+h<=size[1],"ROI out of bounds")
    return (x,y,w,h)

def image(root,row):
    f=path_under(root,row["file"],".png")
    require(f.stat().st_size<=64*1024*1024 and valid_sha(row["sha256"]) and sha(f)==row["sha256"],"PNG hash or size failure")
    with Image.open(f) as im:
        require(im.format=="PNG" and im.width*im.height<=4096**2 and list(im.size)==row["viewport"],"PNG dimensions mismatch")
        return np.array(im.convert("RGB"),dtype=np.uint8)

def stats(a,b):
    require(a.shape==b.shape,"image shape mismatch")
    d=np.abs(a.astype(np.int16)-b.astype(np.int16))
    return {"changedPixels":int(np.any(d,axis=2).sum()),"pixels":int(d.shape[0]*d.shape[1]),
            "mae":float(d.mean()),"maxChannelDelta":int(d.max())}

def crop(a,r):
    x,y,w,h=rect(r,(a.shape[1],a.shape[0]));return a[y:y+h,x:x+w]

def geometry(row,expected):
    g=row["geometry"]
    require(set(g)==set(expected),"geometry key mismatch")
    for k,v in g.items():
        require(v["label"]==expected[k] and v["centerHit"] is True,"unlabelled or not hit-tested: "+k)
        rect(v["rect"],tuple(row["viewport"]))
    return g

def validate_pair(contract_path,base_path,candidate_path):
    contract=load(contract_path);a,b=load(base_path),load(candidate_path)
    require(contract["schema"]==a["schema"]==b["schema"]==1,"schema mismatch")
    require(a["arm"]=="baseline" and b["arm"]=="candidate","arm mismatch")
    require(a["revision"]==contract["mainRevision"] and b["revision"]==contract["candidateRevision"],"revision mismatch")
    require(valid_sha(a["revision"],40) and valid_sha(b["revision"],40) and a["revision"]!=b["revision"],"invalid or same revision")
    for key in ["assetInventorySha256","fixtureSha256","device","captureMode"]:
        require(a[key]==b[key]==contract[key],"different "+key)
    require(valid_sha(a["assetInventorySha256"]) and valid_sha(a["fixtureSha256"]),"invalid evidence digest")
    require(contract["captureMode"] in ("browser-stepped-png","native-fiducial-png"),"unmatched/lossy capture mode")
    roots=[pathlib.Path(x).resolve().parent for x in (base_path,candidate_path)]
    if contract["captureMode"]=="native-fiducial-png":
        require(a["package"]=="org.brick.bookhaven.paritybaseline" and b["package"]=="org.brick.bookhaven.paritycandidate","nonisolated or same package")
        for root,m in zip(roots,(a,b)):
            apk=path_under(root,m["apkFile"],".apk")
            require(valid_sha(m["apkSha256"]) and sha(apk)==m["apkSha256"],"APK digest mismatch")
        require(a["apkSha256"]!=b["apkSha256"],"identical APK bytes")
    specs=contract["samples"]
    require(isinstance(specs,dict) and specs and set(a["samples"])==set(b["samples"])==set(specs),"missing/extra sample (no cherry picking)")
    timing=contract["maxTimingErrorMs"]
    require(type(timing) in (int,float) and 0<=timing<=17 and (contract["captureMode"]!="browser-stepped-png" or timing<=.5),"invalid timing tolerance")
    report={"result":"PASS","scope":"local matched-pair image/geometry comparator only; semantic visual review separate","samples":{},"backdropGroups":{}}
    still={}
    for sid,spec in specs.items():
        x,y=a["samples"][sid],b["samples"][sid]
        pair=[x,y]
        for row in pair:
            require(row["phase"]==spec["phase"] and row["actionId"]==spec["actionId"] and row["viewport"]==spec["viewport"],"semantic phase/action/viewport mismatch: "+sid)
            require(type(row["timeMs"]) in (int,float) and math.isfinite(row["timeMs"]) and abs(row["timeMs"]-spec["targetMs"])<=timing,"unmatched target timestamp: "+sid)
            require(row["state"]==spec["state"],"semantic state mismatch: "+sid)
        require(abs(x["timeMs"]-y["timeMs"])<=timing,"pair time mismatch: "+sid)
        gx,gy=geometry(x,spec["geometryLabels"]),geometry(y,spec["geometryLabels"])
        ai,bi=image(roots[0],x),image(roots[1],y)
        # Only a priori exact 48dp corrections are allowed to differ. Geometry
        # exceptions never apply to other controls, backdrop or page-turn ROIs.
        changed=spec.get("intentionalHitTargetChanges",{})
        require(isinstance(changed,dict) and set(changed)<=set(gx),"unregistered control exception")
        known={"Ajustes","Cerrar libro","Índice","Buscar texto","Mis marcadores","Ajustes de lectura","Audiolibro"}
        scale=contract["device"]["densityDpi"]/160 if contract["captureMode"]=="native-fiducial-png" else contract["device"].get("deviceScaleFactor",1)
        allowed=np.zeros(ai.shape[:2],dtype=bool);ornaments={}
        for key in gx:
            if key not in changed:
                require(gx[key]["rect"]==gy[key]["rect"],"geometry moved: "+sid)
                continue
            policy=changed[key];before=gx[key]["rect"];after=gy[key]["rect"]
            require(gx[key]["label"] in known and before==policy["baselineRect"] and after==policy["candidateRect"],"unregistered control geometry: "+key)
            require(before!=after and min(before[2:])<48*scale and min(after[2:])>=48*scale,"not the known 48dp improvement: "+key)
            oa,ob=policy["ornamentBaselineRect"],policy["ornamentCandidateRect"]
            for outer,inner in ((before,oa),(after,ob)):
                rect(inner,tuple(x["viewport"]))
                require(outer[0]<=inner[0] and outer[1]<=inner[1] and inner[0]+inner[2]<=outer[0]+outer[2] and inner[1]+inner[3]<=outer[1]+outer[3],"ornament outside target")
                xx,yy,ww,hh=outer;allowed[yy:yy+hh,xx:xx+ww]=True
            require(oa[2:]==ob[2:],"ornament dimensions changed: "+key)
            ornaments[key]=stats(crop(ai,oa),crop(bi,ob))
        # Allowed comparison region is registered before seeing output; default entire PNG.
        # Excluded pixels are exactly the union of declared old/new target rectangles;
        # their ornamental subregions still require exact uncropped project pixels.
        region=spec["compareROI"]
        ra,rb=crop(ai,region),crop(bi,region).copy();rx,ry,rw,rh=rect(region,tuple(x["viewport"]))
        mask=allowed[ry:ry+rh,rx:rx+rw];rb[mask]=ra[mask]
        diff=stats(ra,rb);diff["excludedRegisteredTargetPixels"]=int(mask.sum())
        if any(v["changedPixels"] for v in ornaments.values()):report["result"]="FAIL"
        require(type(spec["maxChangedPixels"])==int and 0<=spec["maxChangedPixels"]<=diff["pixels"],"bad registered threshold")
        sample_pass=diff["changedPixels"]<=spec["maxChangedPixels"] and all(v["changedPixels"]==0 for v in ornaments.values())
        report["samples"][sid]={"status":"PASS" if sample_pass else "FAIL","relativeTimesMs":[x["timeMs"],y["timeMs"]],"diff":diff,"intentionalTargetOrnaments":ornaments}
        if not sample_pass:report["result"]="FAIL"
        if "backdrop" in spec:
            # Exact same fixed ROI/location within each arm, independent of visual parity.
            bg=spec["backdrop"];group=bg["group"]
            r=bg["roi"]
            for arm,im in (("baseline",ai),("candidate",bi)):
                picture=crop(im,r)
                key=(group,arm)
                if key not in still:
                    still[key]=(r,picture.copy())
                else:
                    original_rect,original=still[key]
                    require(original_rect==r,"backdrop ROI moved by test")
                    d=stats(original,picture)
                    report["backdropGroups"].setdefault(group,{})[arm+":"+sid]=d
                    if d["changedPixels"]:report["result"]="FAIL"
    return report

if __name__=="__main__":
    try:
        require(len(sys.argv)==4,"usage: compare-parity.py contract.json baseline.json candidate.json")
        r=validate_pair(*sys.argv[1:])
    except (ValueError,KeyError,TypeError,OSError) as ex:
        r={"result":"FAIL","reason":str(ex)[:300]}
    print(json.dumps(r,ensure_ascii=False,indent=2))
    raise SystemExit(0 if r["result"]=="PASS" else 1)
