"""Only allowlisted numeric diagnostics from isolated synthetic selected ranges."""
import collections,re
SIZE=73805267
MAX=4*1024*1024
JS=('grant-begin','grant-end','fetch-begin','headers','body-first','body-exact','body-eof','body-complete','entry-begin','header-proved','payload-begin','payload-end','crc-begin','crc-end','bitmap-begin','bitmap-end')
CODES=('BROKER_OWNER_DENIED','BROKER_TOTAL_EXPIRE','SELECTED_OWNER_DENIED','SELECTED_OWNER_REVOKED','SELECTED_GRANT_DENIED','SELECTED_STREAM_GRANT_EXPIRE')+tuple('BROKER_PREVIEW_DENIED_'+x for x in ('PENDING','READY','ISSUED','READING','READ','DONE','CANCELLED'))
NATIVE=('NATIVE_WINDOW_OPEN','NATIVE_WINDOW_EOF','NATIVE_WINDOW_ERROR','NATIVE_WINDOW_CLOSE')
LINE=re.compile(r"(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s+\d+\s+\d+\s+[ID] BH_CBZ_PHASE\s*:\s*(.{1,160})")
def parse(raw):
 out=[];rejected=0
 for line in raw.splitlines():
  m=LINE.fullmatch(line)
  if not m:continue
  timestamp,msg=m.groups()
  p=msg.split(' ')
  if len(p)==4 and p[0]=='BH_CBZ_PHASE' and p[1] in JS and re.fullmatch(r'[1-9][0-9]{0,3}',p[2]) and re.fullmatch(r'[0-9]{1,8}',p[3]):
   out.append({'wall':timestamp,'event':p[1],'ordinal':int(p[2]),'ms':int(p[3])});continue
  if msg in CODES:
   out.append({'wall':timestamp,'event':msg});continue
  if len(p)==2 and p[0] in ('BROKER_EXPIRE_PICK','BROKER_EXPIRE_SOURCE') and re.fullmatch(r'[0-9]{1,8}',p[1]):
   out.append({'wall':timestamp,'event':p[0],'idleMs':int(p[1])});continue
  if p[0] in NATIVE and len(p)==(3 if p[0]=='NATIVE_WINDOW_OPEN' else 4) and all(re.fullmatch(r'[0-9]{1,8}',x) for x in p[1:]):
   offset,count=map(int,p[1:3]);transferred=None if len(p)==3 else int(p[3])
   if 0<=offset<SIZE and 0<count<=MAX and offset+count<=SIZE and (transferred is None or 0<=transferred<=count):
    out.append({'wall':timestamp,'event':p[0],'offset':offset,'count':count,**({'bytes':transferred} if transferred is not None else {})});continue
  # Reject arbitrary strings without retaining body/credentials/token/path.
  rejected+=1
 return {'events':out,'rejectedLines':rejected}
def summary(report):
 events=report['events'];by=collections.defaultdict(dict)
 groups=(('grant-ack','grant-begin','grant-end'),('fetch-headers','fetch-begin','headers'),('body-first','headers','body-first'),('body-transfer','body-first','body-exact'),('body-eof','body-exact','body-eof'),('body-finish','body-eof','body-complete'),('entry-header','entry-begin','header-proved'),('entry-payload','payload-begin','payload-end'),('entry-crc','crc-begin','crc-end'),('bitmap','bitmap-begin','bitmap-end'))
 duplicates=0
 for x in events:
  if 'ordinal' not in x:continue
  if x['event'] in by[x['ordinal']]:duplicates+=1
  by[x['ordinal']][x['event']]=x['ms']
 results={}
 for label,a,b in groups:
  completed=[{'ordinal':i,'elapsedMs':rows[b]-rows[a]} for i,rows in by.items() if a in rows and b in rows and rows[b]>=rows[a]]
  missing=[i for i,rows in by.items() if a in rows and b not in rows]
  results[label]={'n':len(completed),'max':max(completed,key=lambda x:x['elapsedMs'],default=None),'missingEndOrdinals':missing}
 codes=[x for x in events if x['event'] in CODES or x['event'].startswith('BROKER_EXPIRE_')]
 return {'phases':results,'duplicates':duplicates,'nativeErrorReceipts':codes,'last':events[-8:]}
def selftest():
 def line(x):return '12-29 17:00:00.100  100  200 I BH_CBZ_PHASE: '+x
 pos=[line('BH_CBZ_PHASE fetch-begin 104 1000'),line('BH_CBZ_PHASE headers 104 61000'),line('BH_CBZ_PHASE body-first 104 61001'),line('NATIVE_WINDOW_OPEN 70000000 100000'),line('NATIVE_WINDOW_CLOSE 70000000 100000 100000'),line('BROKER_EXPIRE_SOURCE 59429'),line('BROKER_PREVIEW_DENIED_CANCELLED')]
 neg=[line('BH_CBZ_PHASE arbitrary 1 20'),line('BH_CBZ_PHASE headers -1 20'),line('BH_CBZ_PHASE headers 10001 20'),line('BH_CBZ_PHASE headers 1 -20'),line('NATIVE_WINDOW_OPEN 73805265 10'),line('NATIVE_WINDOW_OPEN 0 4194305'),line('NATIVE_WINDOW_EOF 0 10 11'),line('NATIVE_WINDOW_CLOSE 0 10 5 private-uri'),line('SELECTED_OWNER_REVOKED secret'),line('BROKER_EXPIRE_SOURCE -1')]
 q=parse('\n'.join(pos+neg));assert len(q['events'])==len(pos) and q['rejectedLines']==len(neg)
 s=summary(q);assert s['phases']['fetch-headers']['max']=={'ordinal':104,'elapsedMs':60000} and s['phases']['body-transfer']['missingEndOrdinals']==[104] and s['nativeErrorReceipts'][0]['idleMs']==59429
 assert 'private-uri' not in repr(q) and 'secret' not in repr(q)
 print('PASS phase allowlist 7 positive / 10 hostile malformed negative markers; exact 60s phase, missing EOF, source expiry')
if __name__=='__main__':selftest()
