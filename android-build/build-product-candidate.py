#!/usr/bin/env python3
"""Pinned, offline unsigned product composition. Never signs, installs, or publishes."""
import argparse
import hashlib
import io
import json
import pathlib
import re
import shutil
import struct
import subprocess
import sys
import zipfile

PACKAGE = "org.brick.bookhaven"
MARKER = "native-product-v1"
PROFILE_SHA = "4b4c821811185e15c93ce8fff3ea26716aa22d251520f559196ee49cae7f068e"
REFERENCE_SHA = "24f78648ad5b54f98d65b1eabe40689d9de9eae457040d53f23701c772a87a6a"
ICON_SHA = "9c796ed3f7a2d20ce37c67df2b5ff26c2efb6b441a1ca812c2b9b4446b55990a"
LOCK_SHA = "ef89638e0563bbb8ada56144944a4bd14132ac282b9d929294878505b0862151"
SDK_SHA = "aec874bb691a604a64b93c907b65c26bcc1311050e09413cf050bc5bd9e68488"
AAPT_SHA = "cbfe5deda5f7074ce47b6f33818b456ee8046a076a11af13e29c837d3c80c564"
D8_SHA = "305622ad00535684534eb8f742cbf5e628a9abc09d8ea4d39d1babb95bf0cee5"
JNI = {"lib/arm64-v8a/libcbrfd.so": "127a0361c81577de8362cb2439fb9d7a52f8ca6e0b1a61385b091226d1c19ae7",
       "lib/x86_64/libcbrfd.so": "787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7"}
NOTICES_SHA = "42472e28dca87a098583e64f34569b4359e5e3eaacdf863002662874abb9787b"
P = "assets/prototype/"
META = {"CBR-JNI-CLEAN-RECEIPT.json","CBR-JNI-LINK-LEDGER.json","CBR-JNI-SBOM.cdx.json",
        "NATIVE-DEPENDENCY-INPUTS.json","PACKAGE-BUILD-MANIFEST.json","PACKAGE-SBOM.cdx.json",
        "PUBLIC-LINKED-PROVENANCE.json","PUBLIC-VENDOR-LOCK.json","SBOM.cdx.json","SELECTED-VENDOR-PROFILE.json"}


def require(ok, message):
    if not ok:
        raise ValueError(message)


def sha(b):
    return hashlib.sha256(b).hexdigest()


def read_pin(path, pin):
    b = path.read_bytes()
    require(sha(b) == pin, "pin mismatch: " + path.name)
    return b


def rec(b):
    return {"size":len(b),"sha256":sha(b)}


def encoded(obj):
    return json.dumps(obj,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode("utf-8")


def safe(n):
    return not n.startswith("/") and "\\" not in n and ":" not in n and ".." not in pathlib.PurePosixPath(n).parts


def unzip(path):
    with zipfile.ZipFile(path) as z:
        names=z.namelist()
        require(len(names)==len(set(names)) and all(safe(n) for n in names) and z.testzip() is None,"invalid ZIP inventory")
        return {n:z.read(n) for n in names if not n.endswith("/")},{i.filename:i.compress_type for i in z.infolist() if not i.is_dir()}


def run(exe,*args):
    return subprocess.run([str(exe),*map(str,args)],check=True,capture_output=True).stdout


def archive_classes(b):
    with zipfile.ZipFile(io.BytesIO(b)) as z:
        return {n for n in z.namelist() if n.endswith(".class") and not n.startswith("META-INF/") and n!="module-info.class"}


def dex_classes(b):
    require(b.startswith(b"dex\n") and len(b)>=112,"invalid DEX")
    sc,so,tc,to=struct.unpack_from("<IIII",b,56);cc,co=struct.unpack_from("<II",b,96)
    strings=[]
    for i in range(sc):
        p=struct.unpack_from("<I",b,so+4*i)[0]
        while b[p]&0x80:p+=1
        p+=1;strings.append(b[p:b.index(0,p)])
    types=[strings[struct.unpack_from("<I",b,to+4*i)[0]] for i in range(tc)]
    return {types[struct.unpack_from("<I",b,co+32*i)[0]].decode("ascii")[1:-1]+".class" for i in range(cc)}


def parse():
    p=argparse.ArgumentParser(description=__doc__)
    for n in ("source","experience","reference","jdk","sdk","build-tools","maven","out"):p.add_argument("--"+n,required=True,type=pathlib.Path)
    p.add_argument("--version-code",required=True,type=int)
    p.add_argument("--version-name",required=True)
    a=p.parse_args()
    require(5050<a.version_code<=2100000000,"explicit versionCode greater than R50.5 required")
    require(re.fullmatch(r"[0-9A-Za-z][0-9A-Za-z.-]{0,63}",a.version_name) is not None,"explicit safe versionName required")
    return a


def build(a):
    root=a.source.resolve(strict=True);src=root/"android-build"
    out=a.out.resolve()
    require(not out.exists() and not out.is_relative_to(root),"fresh output outside source required")
    ext=".exe" if sys.platform=="win32" else ""
    java=a.jdk/"bin"/("java"+ext);javac=a.jdk/"bin"/("javac"+ext);jar=a.jdk/"bin"/("jar"+ext)
    aapt=a.build_tools/("aapt2"+ext);align=a.build_tools/("zipalign"+ext);d8=a.build_tools/"lib/d8.jar"
    read_pin(a.sdk,SDK_SHA);read_pin(aapt,AAPT_SHA);read_pin(d8,D8_SHA)
    read_pin(a.experience,PROFILE_SHA);read_pin(a.reference,REFERENCE_SHA)
    lock=json.loads(read_pin(src/"lab/g17-webkit/dependencies.lock.json",LOCK_SHA))["artifacts"]
    require(len(lock)==28,"Maven lock count")
    profile,methods=unzip(a.experience)
    pins=json.loads(profile[P+"PACKAGE-BUILD-MANIFEST.json"])
    require(pins["entries"]=={n:rec(b) for n,b in profile.items() if n!=P+"PACKAGE-BUILD-MANIFEST.json"},"experience inventory drift")
    require(pins["vendorCount"]==308 and pins["experienceCount"]==267,"experience profile shape")
    require(sha(profile[P+"CBR-JNI-NOTICES.zip"])==NOTICES_SHA,"JNI notice pin")
    with zipfile.ZipFile(io.BytesIO(profile[P+"CBR-JNI-NOTICES.zip"])) as notices:require(notices.testzip() is None,"JNI notice CRC")
    for n,h in JNI.items():require(sha(profile[n])==h,"JNI pin "+n)
    with zipfile.ZipFile(a.reference) as z:icon=z.read("res/drawable/ic_launcher.png")
    require(sha(icon)==ICON_SHA,"original launcher pin")
    sourcepins={}
    for n,b in profile.items():
        if not re.fullmatch(r"assets/prototype/[^/]+\.(?:mjs|js|css|html|json)",n) or n[len(P):] in META:continue
        rel=n.removeprefix("assets/");path=root/rel
        require(path.is_file() and path.read_bytes()==b,"selected source/profile mismatch: "+rel)
        sourcepins[rel]=rec(b)
    assets={n:b for n,b in profile.items() if n.startswith("assets/") and n!="assets/qa-drive-ca.der"}
    require(len([n for n in assets if n.startswith(P+"vendor/")])==308,"selected vendor inventory")
    require(len([n for n in assets if n.startswith(("assets/assets/","assets/motion-assets/"))])==267,"experience inventory")
    require(not any(re.search(r"/(?:qa[-_]|external-fixtures/|native-library-lab\.)",n,re.I) for n in assets),"QA-only asset")
    about=P+"app-about.mjs";b=assets[about]
    require(b.count(b"APP_VERSION='0.50.5'")==1 and b.count(b"APP_BUILD=5050")==1,"version source anchors")
    assets[about]=b.replace(b"APP_VERSION='0.50.5'",("APP_VERSION='"+a.version_name+"'").encode()).replace(b"APP_BUILD=5050",("APP_BUILD="+str(a.version_code)).encode())
    manifest=(src/"AndroidManifest.xml").read_text(encoding="utf-8")
    require('package="org.brick.bookhaven"' in manifest and "CATALOG_AUTHORITY" not in manifest and "CATALOG_CANDIDATE_PACKAGE" not in manifest,"canonical unmarked manifest required")
    anchor='android:supportsRtl="true">'
    require(manifest.count(anchor)==1,"manifest anchor")
    manifest=manifest.replace(anchor,anchor+'\n        <meta-data android:name="org.brick.bookhaven.CATALOG_AUTHORITY" android:value="native-product-v1"/>\n        <meta-data android:name="org.brick.bookhaven.CATALOG_CANDIDATE_PACKAGE" android:value="org.brick.bookhaven"/>')
    javafiles=sorted((src/"src").rglob("*.java"))
    require(javafiles,"missing canonical Java source")
    for f in javafiles:
        b=f.read_bytes()
        require(not any(x in b for x in (b"IsolatedDriveTransport",b"DRIVE_QA_UPDATE_DISABLED",b"native-candidate-driveqa-v1",b"#784a38",b"#b88375")),"synthetic or QA Java found: "+f.name)
        sourcepins[f.relative_to(root).as_posix()]=rec(b)
    mode=(src/"src/org/brick/bookhaven/r13/ProductCatalogMode.java").read_bytes()
    require(b"native-product-v1" in mode,"product mode source patch required")
    sourcepins["android-build/AndroidManifest.xml"]=rec((src/"AndroidManifest.xml").read_bytes())
    for dep in lock:
        f=a.maven/dep["file"];b=read_pin(f,dep["sha256"]);require(len(b)==dep["bytes"],"Maven size")
    out.mkdir();work=out/"work";work.mkdir()
    (work/"AndroidManifest.xml").write_text(manifest,encoding="utf-8",newline="\n")
    shutil.copytree(src/"res",work/"res");drawable=work/"res/drawable";drawable.mkdir(exist_ok=True)
    require(not (drawable/"ic_launcher.xml").exists() and not (drawable/"ic_launcher.png").exists(),"launcher collision")
    (drawable/"ic_launcher.png").write_bytes(icon)
    reszip=work/"res.zip";run(aapt,"compile","--dir",work/"res","-o",reszip)
    flats=[reszip];compiled_inputs=[];runtime=[];dep_classes={}
    deps=work/"deps";deps.mkdir()
    for dep in lock:
        f=a.maven/dep["file"];j=f
        if f.suffix==".aar":
            d=deps/f.stem;d.mkdir()
            with zipfile.ZipFile(f) as z:
                (d/"classes.jar").write_bytes(z.read("classes.jar"))
                for n in z.namelist():
                    if n.startswith("res/") and not n.endswith("/"):
                        require(safe(n),"unsafe AAR resource");p=d/n;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(z.read(n))
            j=d/"classes.jar"
            if (d/"res").exists():
                flat=work/(f.name+".flat.zip");run(aapt,"compile","--dir",d/"res","-o",flat);flats.append(flat)
        elif f.suffix!=".jar":continue
        compiled_inputs.append(j);dep_classes[dep["file"]]=archive_classes(j.read_bytes())
        if dep["runtime"]:runtime.append(j)
    require(len(runtime)==12,"pinned Maven runtime closure")
    gen=work/"gen";gen.mkdir();resapk=work/"resources.apk"
    run(aapt,"link","--manifest",work/"AndroidManifest.xml","-I",a.sdk,"--java",gen,"--extra-packages","androidx.core","--auto-add-overlay","--version-code",a.version_code,"--version-name",a.version_name,"-o",resapk,*flats)
    classes=work/"classes";classes.mkdir()
    all_java=sorted(javafiles+list(gen.rglob("*.java")))
    import os
    args=["-source","8","-target","8","-proc:none","-encoding","UTF-8","-classpath",os.pathsep.join(map(str,[a.sdk,*compiled_inputs])),"-d",str(classes),*map(str,all_java)]
    argfile=work/"javac.args";argfile.write_text("\n".join('"'+x.replace("\\","/")+'"' for x in args)+"\n",encoding="utf-8")
    run(javac,"@"+str(argfile))
    code=work/"code.jar";run(jar,"--create","--file",code,"--no-manifest","-C",classes,".")
    dexdir=work/"dex";dexdir.mkdir()
    run(java,"-cp",d8,"com.android.tools.r8.D8","--min-api","26","--lib",a.sdk,"--output",dexdir,code,*runtime)
    require(sorted(f.name for f in dexdir.glob("*.dex"))==["classes.dex"],"one DEX expected")
    dex=(dexdir/"classes.dex").read_bytes()
    require(not any(x in dex for x in (b"IsolatedDriveTransport",b"DRIVE_QA_UPDATE_DISABLED",b"native-candidate-driveqa-v1",b"#784a38",b"#b88375")),"QA-only DEX content")
    require(MARKER.encode() in dex,"product authority marker missing")
    dexset=dex_classes(dex);own=archive_classes(code.read_bytes());covered=set()
    depdoc=json.loads(assets[P+"NATIVE-DEPENDENCY-INPUTS.json"])
    require(len(depdoc["components"])==14,"dependency metadata count")
    for row in depdoc["components"]:
        art=row["artifact"];listed=dep_classes[art["file"]];present=listed&dexset
        require(row["inputClasses"]==len(listed) and row["dexClasses"]==len(present) and row["presentClassSHA256"]==sha(encoded(sorted(present))+b"\n"),"dependency class mapping changed: "+art["coordinate"])
        if art["runtime"]:covered|=present
    unmapped=dexset-covered;require(own<=unmapped,"owned DEX mapping")
    synthetic=unmapped-own;require(all("ExternalSynthetic" in n for n in synthetic),"unmapped DEX class")
    depdoc.update({"scope":"pinned Maven inputs and actual unsigned product DEX","dexClassCount":len(dexset),"classesNotMappedToRuntimeInput":sorted(unmapped),"ownedCompiledClasses":sorted(own),"d8SyntheticClassNames":sorted(synthetic)})
    assets[P+"NATIVE-DEPENDENCY-INPUTS.json"]=encoded(depdoc)
    bom=json.loads(assets[P+"PACKAGE-SBOM.cdx.json"]);oldroot=bom["metadata"]["component"]["bom-ref"];newroot="bookhaven:unsigned-product-candidate"
    olddex="bookhaven:lab54-owned-dex";newdex="bookhaven:product-owned-dex"
    bom["metadata"]["component"].update({"bom-ref":newroot,"name":"BookHaven unsigned product candidate","version":a.version_name})
    for prop in bom["metadata"]["properties"]:
        if prop["name"]=="bookhaven:scope":prop["value"]="Unsigned PRODUCT candidate, exact selected B profile and audited original assets, rebuilt native code; no signing, install or publication"
        elif prop["name"]=="bookhaven:release":prop["value"]="HOLD; independent product migration, stability, security, provenance and Founder release approval required"
    for c in bom["components"]:
        if c["bom-ref"]==olddex:c["bom-ref"]=newdex;c["hashes"]=[{"alg":"SHA-256","content":sha(dex)}]
    renames={oldroot:newroot,olddex:newdex}
    for row in bom["dependencies"]:
        row["ref"]=renames.get(row["ref"],row["ref"]);row["dependsOn"]=[renames.get(n,n) for n in row.get("dependsOn",[])]
    refs={c["bom-ref"] for c in bom["components"]}|{newroot};require(len(refs)==67 and all(row["ref"] in refs and set(row["dependsOn"])<=refs for row in bom["dependencies"]),"SBOM graph")
    assets[P+"PACKAGE-SBOM.cdx.json"]=encoded(bom)
    resources,resmethods=unzip(resapk)
    require("res/drawable/ic_launcher.png" in resources and "res/drawable/ic_launcher.xml" not in resources,"original launcher compiled missing")
    # AAPT2 can optimize PNG bytes; provenance pins the input, resource/ZIP receipt pins the compiled result.
    final={**resources,**assets,**{n:profile[n] for n in JNI},"classes.dex":dex}
    meta=final.pop(P+"PACKAGE-BUILD-MANIFEST.json")
    inventory={"scope":"NON-RELEASE unsigned PRODUCT candidate; no signer","package":PACKAGE,"authority":MARKER,
        "versionCode":a.version_code,"versionName":a.version_name,"experienceProfileSHA256":PROFILE_SHA,"originalReferenceSHA256":REFERENCE_SHA,
        "selectedVendorCount":308,"experienceCount":267,"launcherInputSHA256":ICON_SHA,"sourcePins":sourcepins,
        "entries":{n:rec(b) for n,b in final.items()},"selfHash":"external unsigned receipt"}
    final[P+"PACKAGE-BUILD-MANIFEST.json"]=encoded(inventory)
    require(not any(n.startswith(("META-INF/","external-fixtures/")) or n.lower().endswith((".p12",".jks",".apk",".pdf",".epub",".cbz",".cbr")) for n in final),"unexpected private/signing fixture")
    raw=out/"BookHaven-PRODUCT-candidate-UNSIGNED-unaligned.apk"
    with zipfile.ZipFile(raw,"x",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
        for n,b in sorted(final.items()):
            info=zipfile.ZipInfo(n,(2000,1,1,0,0,0));info.external_attr=0o100644<<16
            info.compress_type=zipfile.ZIP_STORED if n=="classes.dex" or n in JNI or n.lower().endswith(".ogg") else resmethods.get(n,methods.get(n,zipfile.ZIP_DEFLATED))
            z.writestr(info,b)
    aligned=out/"BookHaven-PRODUCT-candidate-UNSIGNED-aligned.apk"
    run(align,"-P","16","-f","4",raw,aligned);run(align,"-P","16","-c","4",aligned)
    actual,_=unzip(aligned);require(actual==final,"final APK inventory mismatch")
    run(sys.executable,src/"verify-experience-font.py","--manifest",root/"private-assets-manifest.json","--apk",aligned)
    badging=run(aapt,"dump","badging",aligned).decode(errors="replace")
    xml=run(aapt,"dump","xmltree","--file","AndroidManifest.xml",aligned).decode(errors="replace")
    require(f"name='{PACKAGE}' versionCode='{a.version_code}' versionName='{a.version_name}'" in badging and "native-product-v1" in xml and "CATALOG_CANDIDATE_PACKAGE" in xml,"product descriptor mismatch")
    require("res/drawable/ic_launcher.png" in badging and "driveqa" not in badging,"QA launcher/package leaked")
    with aligned.open("rb") as f:
        f.seek(-22,2);tail=f.read(22);require(tail[:4]==b"PK\x05\x06","EOCD")
        f.seek(struct.unpack_from("<I",tail,16)[0]-16);require(f.read(16)!=b"APK Sig Block 42","signing block")
    receipt={**inventory,"artifactSHA256":sha(aligned.read_bytes()),"artifactBytes":aligned.stat().st_size,"zipalign16":"PASS",
        "fontGate":"PASS","dexSHA256":sha(dex),"dexClasses":len(dexset),"mavenRuntimeClasses":len(covered),"ownedClasses":len(own),
        "syntheticD8Classes":len(synthetic),"packageBomComponents":len(bom["components"]),"finalEntries":len(final),"badging":badging.splitlines()[0],
        "release":"HOLD_UNSIGNED_NON_RELEASE","noSigningOrInstall":True}
    (out/"product-candidate-receipt.json").write_bytes(encoded(receipt))
    print(json.dumps({k:v for k,v in receipt.items() if k not in ("entries","sourcePins")},indent=2))


if __name__=="__main__":
    try:build(parse())
    except subprocess.CalledProcessError as e:
        print("PRODUCT CANDIDATE FAIL (local tool):", e.stderr.decode(errors="replace"),file=sys.stderr);sys.exit(2)
    except (ValueError,OSError,KeyError,zipfile.BadZipFile) as e:
        print("PRODUCT CANDIDATE FAIL:",e,file=sys.stderr);sys.exit(2)
