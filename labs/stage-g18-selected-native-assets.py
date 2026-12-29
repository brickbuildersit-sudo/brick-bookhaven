#!/usr/bin/env python3
"""Static-only selected synthetic host asset composition. No install or retail source mutation."""
import argparse,hashlib,json,pathlib,zipfile,importlib.util
s=importlib.util.spec_from_file_location('combined',pathlib.Path(__file__).with_name('g18-combined-stage.py'))
m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
def once(text,old,new):
 m.req(text.count(old)==1,'exact source anchor '+old[:80]);return text.replace(old,new)
def compose(selected,rar,stage):
 sv=m.tree(selected);m.req(m.sha(m.enc(m.inventory(sv)))=={319:'39f9274b4c17b1c0ab1a74c8d4b5415b858f7d6dc356955a88fe0ba8017c7644',324:'38c776eb4de36f3dcbcf4a9f2f06e2dbb6bcc069ec1983726999ba72f21cbb2d'}.get(len(sv)),'selected profile exact')
 p=stage/'assets/prototype';v=p/'vendor';m.req(p.is_dir() and (stage/'src').is_dir() and not (stage/'AndroidManifest.xml').exists(),'fresh synthetic stage')
 files={k.removeprefix('prototype/vendor/'):b for k,b in sv.items() if k.startswith('prototype/vendor/')}
 existing=m.tree(v);m.req(all(files.get(k)==b for k,b in existing.items()),'existing staged vendor differs')
 for k,b in files.items():
  if k not in existing:
   q=v/k;q.parent.mkdir(parents=True,exist_ok=True);q.write_bytes(b)
 m.req(m.tree(v)==files,'physical vendor exact')
 worker=(rar/'prototype/rar-worker-r49.js').read_bytes();m.req(m.sha(worker)=='11162ca7390dbf2db218acca477a9c1f0a35c5ea8ad482b4866e6de9ceae7040','RAR worker exact')
 (p/'rar-worker-r49.js').write_bytes(worker)
 # Physical relative paths, no absolute test-server alias. No native transcript activation implied.
 engine=files['ocr-raw/mode-engine.mjs'].decode().replace('\r\n','\n')
 engine=once(engine,"new Worker('/raw.worker.js')","new Worker(new URL('./raw-ocr-selected.worker.js',import.meta.url))")
 (p/'raw-ocr-selected-engine.mjs').write_text(engine,encoding='utf-8',newline='\n')
 raw=files['ocr-raw/profile.worker.js'].decode().replace('\r\n','\n')
 raw=once(raw,"verifiedBytes('/'+name","verifiedBytes(new URL('./vendor/ocr-raw/'+name,self.location.href)")
 # close first argument before spread
 raw=once(raw,'verifiedBytes(`/models/${lang}.traineddata.gz`,size','verifiedBytes(new URL(`./vendor/ocr-raw/models/${lang}.traineddata.gz`,self.location.href),size')
 (p/'raw-ocr-selected.worker.js').write_text(raw,encoding='utf-8',newline='\n')
 q=p/'pdf-ocr.mjs';text=q.read_text(encoding='utf-8')
 text="import {createModeEngine} from './raw-ocr-selected-engine.mjs';\n"+text
 text=once(text,'export function createPdfOcrSession({signal,onStage=()=>{}}={})','export function createPdfOcrSession({signal,onStage=()=>{},engine=createModeEngine()}={})')
 text=once(text,'if(owner===session)owner=null;','engine.close();if(owner===session)owner=null;')
 text=once(text,'  owner=session;','  owner=session;\n  if(engine){try{await engine.init();started=true;return;}catch(error){terminate(error);throw error;}}')
 text=once(text,'if(started&&worker)return;','if(started&&(worker||engine))return;')
 text=once(text,"      let folioBytes;try{folioBytes=pngBytes(extra.canvas);}finally{release(extra.canvas);}\n      const answer=await job('recognize',{image:folioBytes,options:{tessedit_pageseg_mode:'8'},output:{text:false,tsv:true}},[folioBytes.buffer]);check(signal);","      let answer;try{answer=await engine.recognizeRaster(extra.canvas,{mode:'folio'});}finally{release(extra.canvas);}check(signal);")
 text=once(text,"    const bytes=pngBytes(input);release(crop);crop=null;check(signal);\n    const result=await job('recognize',{image:bytes,options:{},output:{text:false,tsv:true}},[bytes.buffer]);check(signal);","    let result;try{result=await engine.recognizeRaster(input,{mode:'auto'});}finally{release(crop);crop=null;}check(signal);")
 q.write_text(text,encoding='utf-8',newline='\n')
 for key in ('PUBLIC-VENDOR-LOCK.json','PUBLIC-LINKED-PROVENANCE.json','SBOM.cdx.json'):
  (p/key).write_bytes(sv[key])
 (stage/'selected-vendor-static.json').write_bytes(m.enc({'scope':'compile/inventory-only; Android runtime NOT_RUN','selectedProfileSHA256':m.sha(sv['PROFILE.json']),'vendorFiles':m.inventory(files),'stageAssetFiles':m.inventory(m.tree(stage/'assets'))}))
 print('PASS exact selected native asset composition',len(files),'vendor paths')
def verify(stage,apk):
 expected=json.loads((stage/'selected-vendor-static.json').read_bytes());assets=m.tree(stage/'assets');m.req(m.inventory(assets)==expected['stageAssetFiles'],'stage drift')
 with zipfile.ZipFile(apk) as z:
  names=z.namelist();m.req(len(names)==len(set(names)) and z.testzip() is None,'APK central directory/CRC')
  selected={k.removeprefix('assets/'):z.read(k) for k in names if k.startswith('assets/') and not k.endswith('/')}
  m.req(selected==assets,'APK exact staged asset inventory')
  m.req(z.read('classes.dex').startswith(b'dex\n'),'DEX')
  with apk.open('rb') as file:
   import struct
   for i in z.infolist():
    file.seek(i.header_offset);h=file.read(30);m.req(h[:4]==b'PK\x03\x04','ZIP local header')
    n,e=struct.unpack_from('<HH',h,26);raw=file.read(n);m.req(raw.decode('utf-8' if i.flag_bits&0x800 else 'cp437')==i.orig_filename,'ZIP local path differs')
 print('PASS actual APK local/central inventory',len(selected),'assets',m.sha(apk.read_bytes()))
def main():
 p=argparse.ArgumentParser();p.add_argument('stage',type=pathlib.Path);p.add_argument('--selected',type=pathlib.Path);p.add_argument('--rar',type=pathlib.Path);p.add_argument('--apk',type=pathlib.Path);a=p.parse_args()
 if a.apk:verify(a.stage,a.apk)
 else:compose(a.selected,a.rar,a.stage)
if __name__=='__main__':main()

