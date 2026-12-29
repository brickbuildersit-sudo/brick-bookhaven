import concurrent.futures,pathlib,json,hashlib,subprocess,zipfile,re,sys,shutil
repo,d=map(pathlib.Path,sys.argv[1:]);lock=json.loads((repo/'android-build/lab/g17-webkit/dependencies.lock.json').read_bytes());d.mkdir(exist_ok=False)
def fetch(a):
 name=a['file'].rsplit('.',1)[0]+'-sources.jar';url=a['url'].rsplit('.',1)[0]+'-sources.jar';p=d/name
 out=subprocess.run([shutil.which('curl.exe') or shutil.which('curl'),'--proto','=https','--proto-redir','=https','-fLsS','--max-time','45',url,'-o',str(p)],capture_output=True)
 if out.returncode:return {'coordinate':a['coordinate'],'source':'NOT_AVAILABLE','url':url,'curlExit':out.returncode}
 b=p.read_bytes()
 with zipfile.ZipFile(p) as z:
  names=z.namelist();assert len(names)==len(set(names)) and z.testzip() is None
  notices={n:hashlib.sha256(z.read(n)).hexdigest() for n in names if re.search(r'LICENSE|NOTICE|COPYING',n,re.I) and not n.endswith('/')}
  source_files=[n for n in names if n.endswith(('.java','.kt','.kts'))]
  copyright_rows=[]
  for n in source_files:
   data=z.read(n).decode('utf8','replace')
   for line in data.splitlines()[:36]:
    if re.search(r'copyright|licensed under|SPDX-License-Identifier',line,re.I):copyright_rows.append((n,line.strip()))
  return {'coordinate':a['coordinate'],'source':'EXACT_PUBLISHED_COORDINATE_SOURCE_JAR','url':url,'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b),'sourceFileCount':len(source_files),'noticeFiles':notices,'sourceHeaderRows':len(copyright_rows),'distinctHeaderLines':sorted({v for _,v in copyright_rows})}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex:rows=list(ex.map(fetch,[a for a in lock['artifacts'] if a['runtime']]))
(d/'audit.json').write_text(json.dumps(rows,sort_keys=True,indent=2)+'\n',encoding='utf8')
print([(r['coordinate'],r['source'],r.get('sourceFileCount')) for r in rows])

