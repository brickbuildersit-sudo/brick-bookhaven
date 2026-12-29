#!/usr/bin/env python3
"""Local-only visual A/B preflight. Explicit inventory; no upload, external fetch or APK signing.

This checks staged visual-source packages, NOT the candidate composed host or retail release.
The approved inventory is a sensitive local artifact; only aggregate digests are printed.
"""
import argparse, hashlib, json, pathlib, re, shutil, subprocess, sys
import xml.etree.ElementTree as ET

MAIN='4d84849711d51963e719a6e50d749e483e4dec2f'
PACKAGES=('org.brick.bookhaven.paritybaseline','org.brick.bookhaven.paritycandidate')
ANDROID='{http://schemas.android.com/apk/res/android}'
MANIFESTS={'assets/r24/asset-manifest.json','motion-assets/flow-manifest.json'}
MEDIA_SUFFIXES={'.png','.webp','.jpg','.jpeg','.gif','.svg','.ttf','.otf','.woff','.woff2','.webm','.mp4'}
RUNTIME_SUFFIXES={'.mjs','.js','.html','.css','.json'}
MAX_BYTES=4*1024**3


def require(ok,reason):
    if not ok: raise ValueError(reason)


def sha_file(path):
    digest=hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda:f.read(1024**2),b''): digest.update(block)
    return digest.hexdigest()


def canonical_hash(obj):
    return hashlib.sha256(json.dumps(obj,sort_keys=True,separators=(',',':'),ensure_ascii=False).encode()).hexdigest()


def path_parts(name):
    require(isinstance(name,str) and re.fullmatch(r'[A-Za-z0-9_./ -]+',name) is not None,'Invalid inventory path')
    p=pathlib.PurePosixPath(name)
    require(not p.is_absolute() and name==p.as_posix() and all(x not in ('.','..') and not x.startswith('.') and not x.endswith((' ','.')) for x in p.parts),'Unsafe inventory path')
    return p.parts


def local_path(root,name,exists=True):
    p=root
    for item in path_parts(name):
        p=p/item
        require(not p.is_symlink(),'Symlink rejected')
    require(root in p.resolve().parents and (not exists or p.is_file()),'File outside approved root or absent')
    return p


def media_path(name):
    parts=path_parts(name);ext=pathlib.PurePosixPath(name).suffix.lower()
    require(name in MANIFESTS or (ext in MEDIA_SUFFIXES and parts[0] in ('assets','motion-assets','flow-assets','flow-animations','prototype')),'Non-visual file rejected')
    require(parts[0]!='prototype' or ext in {'.ttf','.otf','.woff','.woff2'},'No stale executable prototype media')
    require(not any(x.casefold() in {'music','audio','secrets','signing','private','credentials','books','reference','fixtures'} for x in parts),'Non-runtime or sensitive resource rejected')
    return name


def inventory(root,manifest):
    data=json.loads(manifest.read_text(encoding='utf-8'))
    require(data.get('schema')==1 and set(data)=={'schema','files'},'Invalid approved inventory schema')
    rows=data['files'];require(isinstance(rows,list) and 2<len(rows)<=12000,'Empty/oversized inventory')
    names=set();total=0;approved=[]
    for row in rows:
        require(isinstance(row,dict) and set(row)=={'path','sha256','bytes'},'Invalid inventory element')
        name=media_path(row['path']);require(name.casefold() not in names,'Duplicate/case-collision media path');names.add(name.casefold())
        require(type(row['bytes'])==int and 0<row['bytes']<=512*1024**2 and re.fullmatch('[a-f0-9]{64}',row['sha256']) is not None,'Invalid media size/hash')
        p=local_path(root,name);require(p.stat().st_size==row['bytes'] and sha_file(p)==row['sha256'],'Approved media hash/size mismatch')
        total+=row['bytes'];require(total<=MAX_BYTES,'Media byte budget exceeded');approved.append(row)
    require(MANIFESTS<=set(r['path'] for r in approved),'Required visual manifests absent')
    # Flow runtime clip sheets must actually exist in approved inventory. Ignore
    # source authoring MP4 filenames; they are not runtime sheet assets.
    flow=json.loads(local_path(root,'motion-assets/flow-manifest.json').read_text())
    require(flow.get('schema')==1 and isinstance(flow.get('clips'),dict) and flow['clips'],'Synthetic/empty Flow manifest rejected')
    runtime_names={r['path'] for r in approved}
    for clip in flow['clips'].values():
        files=[clip.get('file')]+[item.get('file') for item in clip.get('sheets',[])];files=[x for x in files if x]
        require(files and all('motion-assets/'+n in runtime_names for n in files),'Flow clip runtime sheet absent')
    return sorted(approved,key=lambda row:row['path']),total


def git(root,*args):
    return subprocess.check_output(['git','-C',str(root),*args],stderr=subprocess.PIPE,timeout=40)


def exact_remove_line(source,pattern):
    out,count=re.subn(pattern,'',source,flags=re.MULTILINE)
    require(count==1,'Exact visual stage transform anchor mismatch')
    return out


def visual_activity(raw):
    text=raw.decode('utf-8')
    for pattern in (r'^        UpdateFinishedReceiver\.homeOpened\(this\);\n',r'^        updates=new UpdateController\([^\n]+\n',r'^        view\.addJavascriptInterface\(new UpdateBridge\([^\n]+\n'):
        text=exact_remove_line(text,pattern)
    # Remove exposure only, not native local reading/storage or asset routing.
    for name in ('connectOriginalLibrary','connectOriginalLibraryV2','refreshOriginalLibrary','disconnectOriginalLibrary','downloadNetworkState','availableDownloadBytes','setOriginalWifiOnly','refreshOriginalLibraryV2','cancelOriginalLibraryV2','importOriginalBook','previewOriginalPdf','previewOriginalPdfExplicit','cancelOriginalPreview','importOriginalPdf','setRoomMusic','installLocalVoices'):
        pattern=r'^(        )@JavascriptInterface (public [^\n]*?\b'+name+r'\()'
        text,count=re.subn(pattern,r'\1\2',text,flags=re.MULTILINE)
        require(count==1,'Exact bridge exposure anchor mismatch')
    return text.encode('utf-8')


def visual_manifest(raw,package):
    text=raw.decode('utf-8')
    for value in ('android.permission.INTERNET','android.permission.ACCESS_NETWORK_STATE','android.permission.REQUEST_INSTALL_PACKAGES','android.permission.POST_NOTIFICATIONS'):
        text=exact_remove_line(text,r'^    <uses-permission android:name="'+re.escape(value)+r'" />\n')
    for element in ('receiver','activity'):
        text=exact_remove_line(text,r'^        <'+element+r' android:name="org\.brick\.bookhaven\.r13\.Update[^\n]+\n')
    require(text.count('package="org.brick.bookhaven"')==1 and text.count('android:label="BookHaven"')==1,'Manifest identity anchor mismatch')
    return text.replace('package="org.brick.bookhaven"','package="'+package+'"').replace('android:label="BookHaven"','android:label="BookHaven Visual Lab"').encode('utf-8')


def stage_source(source,stage,revision,package,prepare=False):
    require(git(source,'rev-parse','HEAD').decode().strip()==revision,'Source revision mismatch')
    for name,transform in (('AndroidManifest.xml',lambda x:visual_manifest(x,package)),('src/org/brick/bookhaven/r13/MainActivity.java',visual_activity)):
        raw=git(source,'show',revision+':android-build/'+name);expected=transform(raw)
        dst=local_path(stage,name)
        if prepare and dst.read_bytes()==raw:dst.write_bytes(expected)
        require(dst.read_bytes()==expected,'Visual host/identity differs from exact approved lab-only transformation')
    manifest=local_path(stage,'AndroidManifest.xml');doc=ET.parse(manifest).getroot()
    require(doc.get('package')==package,'Visual lab package mismatch')
    permissions={n.get(ANDROID+'name') for n in doc if n.tag.startswith('uses-permission')}
    forbidden={'android.permission.INTERNET','android.permission.ACCESS_NETWORK_STATE','android.permission.REQUEST_INSTALL_PACKAGES','android.permission.POST_NOTIFICATIONS'}
    require(not permissions&forbidden,'Network/installer/notifier permission forbidden')
    app=doc.find('application');require(app is not None and app.get(ANDROID+'allowBackup')=='false','Lab backup policy mismatch')
    require(not any('Update' in (n.get(ANDROID+'name') or '') for n in app if n.tag in ('activity','receiver','service','provider')),'Live updater component forbidden')
    require(any(n.get(ANDROID+'name','').endswith('MainActivity') and n.get(ANDROID+'screenOrientation')=='portrait' for n in app.findall('activity')),'Retail portrait policy absent')
    native=local_path(stage,'src/org/brick/bookhaven/r13/MainActivity.java').read_text(encoding='utf-8')
    require('new UpdateBridge(' not in native and not re.search(r'addJavascriptInterface[^;]*BookhavenUpdates',native),'Live updater bridge forbidden')
    native_paths=git(source,'ls-tree','-r','--name-only',revision,'android-build/src').decode().splitlines()
    native_inventory=[]
    for name in native_paths:
        if not name.endswith('.java'):continue
        destination=name.removeprefix('android-build/');raw=git(source,'show',revision+':'+name)
        expected=visual_activity(raw) if destination.endswith('/MainActivity.java') else raw
        require(local_path(stage,destination).read_bytes()==expected,'Visual native source drift')
        native_inventory.append((destination,hashlib.sha256(expected).hexdigest()))
    require({f.relative_to(stage).as_posix() for f in (stage/'src').rglob('*.java')}=={n for n,_ in native_inventory},'Extra/missing native Java source')
    files=git(source,'ls-tree','-r','--name-only',revision,'prototype').decode().splitlines()
    checked=[]
    for name in files:
        if pathlib.PurePosixPath(name).suffix not in RUNTIME_SUFFIXES or name.startswith('prototype/qa/'):continue
        raw=git(source,'show',revision+':'+name)
        dest=local_path(stage,'assets/'+name)
        require(dest.read_bytes()==raw,'Staged executable/style source differs from exact arm')
        checked.append((name,hashlib.sha256(raw).hexdigest()))
    require(any(n=='prototype/index.html' for n,_ in checked) and any(n=='prototype/reader-v2.mjs' for n,_ in checked),'Incomplete source runtime')
    allowed={n for n,_ in checked}
    for p in (stage/'assets/prototype').rglob('*'):
        require(not p.is_symlink(),'Staged runtime symlink rejected')
        name=p.relative_to(stage/'assets').as_posix()
        if p.is_file() and p.suffix in RUNTIME_SUFFIXES and not name.startswith('prototype/vendor/'):
            require(name in allowed,'Extra stale executable/style source')
    return canonical_hash(checked),len(checked),hashlib.sha256(manifest.read_bytes()).hexdigest(),hashlib.sha256(native.encode()).hexdigest(),canonical_hash(native_inventory),len(native_inventory)


def overlay(root,rows,stages,apply):
    # Verify all destinations before writing. No code mutation or media overwrite:
    # the staging operator must make a fresh empty media tree or pre-place exact bytes.
    destinations=[];approved={r['path'] for r in rows}
    for stage in stages:
        for root_name in ('assets','motion-assets','flow-assets','flow-animations'):
            media=stage/'assets'/root_name
            require(not media.is_symlink(),'Staged media root symlink rejected')
            if media.is_dir():
                for entry in media.rglob('*'):
                    require(not entry.is_symlink(),'Staged media symlink rejected')
                    if entry.is_file():require(entry.relative_to(stage/'assets').as_posix() in approved,'Unlisted staged media rejected')
        for entry in (stage/'assets/prototype').rglob('*'):
            if entry.is_file() and entry.suffix.lower() in MEDIA_SUFFIXES and 'vendor' not in entry.relative_to(stage/'assets/prototype').parts:
                require(entry.relative_to(stage/'assets').as_posix() in approved,'Unlisted staged prototype media rejected')
        for row in rows:
            target=local_path(stage,'assets/'+row['path'],exists=False)
            if target.exists():require(target.is_file() and target.stat().st_size==row['bytes'] and sha_file(target)==row['sha256'],'Staged media differs; fresh stage required')
            else:destinations.append((local_path(root,row['path']),target,row))
    if apply:
        for src,dst,row in destinations:
            dst.parent.mkdir(parents=True,exist_ok=True)
            with dst.open('xb') as out,src.open('rb') as inp:shutil.copyfileobj(inp,out,1024**2)
            require(dst.stat().st_size==row['bytes'] and sha_file(dst)==row['sha256'],'Copied media differs')
    return len(destinations)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    for arg in ('media-root','approved-inventory','baseline-source','candidate-source','baseline-stage','candidate-stage'):
        p.add_argument('--'+arg,required=True,type=pathlib.Path)
    p.add_argument('--candidate-revision',required=True);p.add_argument('--apply',action='store_true');p.add_argument('--prepare-stage-controls',action='store_true');a=p.parse_args()
    require(not a.prepare_stage_controls or a.apply,'Stage control transformation needs explicit --apply')
    require(re.fullmatch('[a-f0-9]{40}',a.candidate_revision) and a.candidate_revision!=MAIN,'Exact distinct candidate revision required')
    roots=[x.resolve() for x in (a.media_root,a.baseline_source,a.candidate_source,a.baseline_stage,a.candidate_stage)]
    require(all(x.is_dir() for x in roots) and all(x!=y and x not in y.parents and y not in x.parents for i,x in enumerate(roots) for y in roots[i+1:]),'Roots must be separate directories')
    root,bs,cs,bt,ct=roots
    rows,total=inventory(root,a.approved_inventory);b=stage_source(bs,bt,MAIN,PACKAGES[0],a.prepare_stage_controls);c=stage_source(cs,ct,a.candidate_revision,PACKAGES[1],a.prepare_stage_controls)
    missing=overlay(root,rows,(bt,ct),a.apply)
    print(json.dumps({'result':'PASS' if a.apply or missing==0 else 'PREFLIGHT_ONLY','scope':'local visual-source A/B stage only; not APK, native runtime or parity verdict','assetInventorySha256':canonical_hash(rows),'assetCount':len(rows),'assetBytes':total,'sourceRuntimeSha256':{'baseline':b[0],'candidate':c[0]},'sourceCount':{'baseline':b[1],'candidate':c[1]},'manifestSha256':{'baseline':b[2],'candidate':c[2]},'visualActivitySha256':{'baseline':b[3],'candidate':c[3]},'nativeSourceSha256':{'baseline':b[4],'candidate':c[4]},'nativeSourceCount':{'baseline':b[5],'candidate':c[5]},'missingMediaCopiesBefore':missing,'privatePathsOrContentsPrinted':False,'packageIds':list(PACKAGES)}))


if __name__=='__main__':
    try:main()
    except (ValueError,OSError,KeyError,TypeError,ET.ParseError,subprocess.SubprocessError):
        # Do not expose a private file path or source content in error logs.
        print(json.dumps({'result':'FAIL','reason':'Local inventory/source/manifest guard rejected. Inspect locally; do not upload private paths.'}));sys.exit(1)
