"""Actual synthetic import completion receipt and correct scoped collection."""
import re,time
EVENTS=('importer-submit','wire-ack-librarySealSelectedRange','wire-ack-libraryStartLargeImport','import-committed','import-reconciled')
NATIVE='NATIVE_IMPORT_COMMITTED'
TITLE='Abrir ficha de QA High Count Comic'
COLLECTION='Cómics / High count'
def classify(raw):
 # No raw operation UUIDs. Native and JS authority already require the same
 # opId, verified source hash/size, revision, prior records and target record.
 # Only a single fresh import operation in this exact PID is valid.
 found={e:[] for e in (*EVENTS,NATIVE)}
 for i,line in enumerate(raw.splitlines()):
  for e in EVENTS:
   if re.search(r'\bBH_CBZ_SAF '+re.escape(e)+r' (\d+)\s*$',line):found[e].append(i)
  if re.search(r'\bBH_CBZ_SAF\s*:\s*'+NATIVE+r'\s*$',line):found[NATIVE].append(i)
 if any(len(x)>1 for x in found.values()):raise AssertionError('Duplicate import receipt')
 # Denials/cancel are never converted to success, even if UI contains a book.
 if re.search(r'\bBH_CBZ_SAF wire-(?:denied|timeout)-library(?:IssueSelectedRange|SealSelectedRange|StartLargeImport|PollLargeImport) \d+\s*$',raw,re.M) or re.search(r'\bBH_CBZ_SAF wire-ack-libraryCancelSelection \d+\s*$',raw,re.M):
  raise AssertionError('Native import denied or cancelled')
 order=('importer-submit','wire-ack-librarySealSelectedRange','wire-ack-libraryStartLargeImport',NATIVE,'import-committed','import-reconciled')
 # Every prefix must be present in exact causal order. A stale commit marker
 # cannot appear before this fresh submit/start, or survive an extra receipt.
 seen=[found[e][0] for e in order if found[e]]
 assert seen==sorted(seen) and all(found[e] for e in order[:len(seen)]),'Stale/out-of-order import receipt'
 return {'status':'CONFIRMED' if all(found[e] for e in order) else 'PENDING','events':{e:bool(found[e]) for e in order}}
def scope(label):
 # Scoped counts can be one after automatic navigation; root count must be
 # attached to actual root header, never accepted in a different collection.
 if label('Colecciones',seconds=1) and label('3 libros descargados',seconds=1):return 'ROOT_THREE'
 if label(COLLECTION,seconds=1) and label('1 libros descargados',seconds=1) and label(TITLE,seconds=1):return 'EXACT_COLLECTION_ONE'
 return None
def wait(a,report,adb,label,clock=time.monotonic,sleep=time.sleep):
 assert report.get('saf_picker_oracle',{}).get('status')=='SELECTED_EXACT'
 pid=adb('shell','pidof',a.package_name);assert pid.isdecimal()
 deadline=clock()+240;record={'status':'PENDING'};report['commit_oracle']=record
 # Do not repeatedly dump the UI during import. Poll the already allowlisted
 # native/JS receipt, then inspect UI once committed; timer bound unchanged.
 while clock()<deadline:
  assert adb('shell','pidof',a.package_name)==pid,'Import PID changed'
  receipt=classify(adb('logcat','-d','--pid='+pid,'-s','BH_CBZ_SAF'));record.update(receipt)
  if receipt['status']=='CONFIRMED':break
  sleep(.8)
 else:raise RuntimeError('Actual native COMMITTED/reconciled receipt absent')
 while clock()<deadline:
  hit=scope(label)
  if hit:
   record['scope']=hit;record['verified']='PASS';return
  sleep(.5)
 raise RuntimeError('Actual commit receipt exists but exact root/collection UI absent')
def selftest():
 def mark(e):return ('I BH_CBZ_SAF: '+NATIVE) if e==NATIVE else 'I BH_CBZ_SAF: BH_CBZ_SAF '+e+' 100'
 order=(EVENTS[0],EVENTS[1],EVENTS[2],NATIVE,EVENTS[3],EVENTS[4])
 good='\n'.join(map(mark,order));assert classify(good)['status']=='CONFIRMED'
 assert classify('\n'.join(map(mark,order[:3])))['status']=='PENDING'
 for bad in ('\n'.join(map(mark,(NATIVE,*order))),good+'\n'+mark(EVENTS[-1]),'\n'.join(map(mark,(EVENTS[0],EVENTS[2],EVENTS[1],*order[3:]))),mark(EVENTS[0])+'\n'+mark(NATIVE),good+'\nI BH_CBZ_SAF: BH_CBZ_SAF wire-denied-libraryIssueSelectedRange 200',good+'\nI BH_CBZ_SAF: BH_CBZ_SAF wire-ack-libraryCancelSelection 201'):
  try:classify(bad)
  except AssertionError:pass
  else:raise AssertionError('Stale/duplicate/denied receipt accepted')
 def has(*labels):return lambda label,seconds: label in labels
 assert scope(has('Colecciones','3 libros descargados'))=='ROOT_THREE'
 assert scope(has(COLLECTION,'1 libros descargados',TITLE))=='EXACT_COLLECTION_ONE'
 for bad in (has('Colecciones','2 libros descargados'),has('Other','3 libros descargados'),has(COLLECTION,'1 libros descargados','Wrong book'),has('Other','1 libros descargados',TITLE),has(COLLECTION,'3 libros descargados',TITLE),has(TITLE)):
  assert not scope(bad)
 print('PASS receipt confirmed/pending and six stale/duplicate/denied negatives; exact root/collection scopes + six wrong/absent cases')
if __name__=='__main__':selftest()
