#!/usr/bin/env python3
"""Independent untimed visual witness for synthetic PDF/TXT screenshots only."""
import argparse,hashlib,json,os,pathlib,re,subprocess,unicodedata

def norm(x):return re.sub(r'[^a-z0-9.]+',' ',''.join(c for c in unicodedata.normalize('NFKD',x.lower()) if not unicodedata.combining(c))).strip()
def evaluate_text(raw,expected,forbidden):
 words=' '+norm(raw)+' ';e=' '+norm(expected)+' ';f=' '+norm(forbidden)+' ' if forbidden else None
 return e.strip()!='' and e in words and (f is None or f not in words)
def main():
 p=argparse.ArgumentParser();p.add_argument('--png',required=True,type=pathlib.Path);p.add_argument('--format',choices=['pdf','txt'],required=True);p.add_argument('--expected',required=True);p.add_argument('--forbidden');a=p.parse_args()
 if a.format=='pdf':
  if a.expected not in ('new synthetic page 1','new synthetic page 2') or a.forbidden!=('new synthetic page 2' if a.expected.endswith('1') else 'new synthetic page 1'):raise SystemExit('Exact PDF synthetic markers required')
 else:
  if not re.fullmatch(r'Párrafo (?:[1-9]|1[0-8])\.',a.expected):raise SystemExit('TXT requires exact preregistered unique synthetic paragraph marker')
 if not a.png.is_file() or a.png.is_symlink() or not 0<a.png.stat().st_size<=10_000_000:raise SystemExit('Invalid synthetic PNG')
 raw=a.png.read_bytes();
 if not raw.startswith(b'\x89PNG\r\n\x1a\n'):raise SystemExit('PNG required')
 version=subprocess.check_output(['tesseract','--version'],text=True,timeout=10).splitlines()[0]
 try:r=subprocess.run(['tesseract',str(a.png),'stdout','--psm','11','-l','eng'],env={**os.environ,'OMP_THREAD_LIMIT':'1'},capture_output=True,text=True,timeout=10,check=True);ok=evaluate_text(r.stdout,a.expected,a.forbidden);report={'visual':'PASS' if ok else 'FAIL','pngSha256':hashlib.sha256(raw).hexdigest(),'tesseract':version,'expectedMarker':a.expected,'scope':'untimed synthetic marker witness; exact target DOM proof also required'}
 except (subprocess.TimeoutExpired,subprocess.CalledProcessError):report={'visual':'NOT_RUN','reason':'OCR_INFRASTRUCTURE_FAILURE','pngSha256':hashlib.sha256(raw).hexdigest()}
 print(json.dumps(report));raise SystemExit(0 if report['visual']=='PASS' else 1)
if __name__=='__main__':main()
