"""Finite strict native reader evidence, one synthetic phone emulator only."""
import re
SIMPLE=set('HOST_INTENT HOST_REVOKE HOST_RELEASE HOST_FAILED STALE_OWNER_DENIED SOURCE_PROOF_BEGIN SOURCE_PROOF_END PRIOR_INTERRUPTED TERMINAL_OPENING TERMINAL_READY TERMINAL_CANCELLED TERMINAL_FAILED TERMINAL_INTERRUPTED'.split())
PAGED=set('OWNER_BOUND PAGE_REQUEST DECODE_BEGIN DECODE_READY FRAME_PRESENT POSITION_COMMITTED'.split())
RX=re.compile(r'(\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}) +([1-9][0-9]{0,8}) +[0-9]+ I BH_NATIVE_READER_LAB\s*: ([A-Z_]+)(?: ([1-9][0-9]{0,2}))?')
def parse(raw,pid):
 assert isinstance(pid,str) and pid.isdecimal()
 out=[]
 for line in raw.splitlines():
  m=RX.fullmatch(line)
  if not m or m[2]!=pid:continue
  name,n=m[3],m[4]
  if name in SIMPLE and n is None:out.append(dict(wall=m[1],event=name))
  elif name in PAGED and n is not None and 1<=int(n)<=110:out.append(dict(wall=m[1],event=name,page=int(n)))
  if len(out)>256:raise ValueError('Reader event bound')
 return out
def pages(events,kind):return [x['page'] for x in events if x['event']==kind]
def check(events,expected,initial,cold=False,cancel=False):
 names=[x['event'] for x in events]
 assert names.count('HOST_INTENT')==names.count('STALE_OWNER_DENIED')==names.count('TERMINAL_OPENING')==names.count('TERMINAL_READY')==1
 assert names.count('PRIOR_INTERRUPTED')==(1 if cold else 0)
 assert pages(events,'OWNER_BOUND')==[initial]
 assert 'HOST_FAILED' not in names and 'TERMINAL_FAILED' not in names
 assert names.index('HOST_INTENT')<names.index('OWNER_BOUND')<names.index('TERMINAL_OPENING')<names.index('TERMINAL_READY')
 open_decode=None;ready=None
 for x in events:
  n=x['event'];p=x.get('page')
  if n=='DECODE_BEGIN':assert open_decode is None;open_decode=p;ready=None
  if n=='DECODE_READY':assert open_decode==p;open_decode=None;ready=p
  if n=='FRAME_PRESENT':assert ready==p;ready=None
 presented=pages(events,'FRAME_PRESENT')
 if not cancel:
  assert presented==expected and open_decode is None
  assert 'HOST_REVOKE' not in names
  assert pages(events,'POSITION_COMMITTED')==expected[1:]
  return {'status':'PASS','frames':presented}
 assert presented[:len(expected)]==expected and presented[len(expected):] in ([],[109])
 assert names.count('HOST_REVOKE')==names.count('HOST_RELEASE')==1
 revoke=names.index('HOST_REVOKE');release=names.index('HOST_RELEASE');assert revoke<release
 assert 'FRAME_PRESENT' not in names[revoke+1:]
 assert names.count('TERMINAL_CANCELLED')==1 and names.index('TERMINAL_CANCELLED')<release
 asks=[i for i,x in enumerate(events) if x['event']=='PAGE_REQUEST' and x.get('page')==109]
 assert len(asks)==1 and asks[0]<revoke and asks[0]<names.index('TERMINAL_CANCELLED')
 active=any(x['event'] in ('SOURCE_PROOF_BEGIN','DECODE_BEGIN') for x in events[asks[0]+1:revoke])
 return {'status':'PASS' if active and presented==expected else 'NOT_RUN','visibilityRevoked':'PASS','noLateFrame':'PASS','terminalCancelled':'PASS','reason':None if active and presented==expected else 'NOT_PROVEN_IN_FLIGHT','frames':presented}
def selftest():
 def row(n,p=None,pid='123'):return '12-29 19:00:00.000 '+pid+' 124 I BH_NATIVE_READER_LAB: '+n+(' '+str(p) if p is not None else '')
 good=[row('HOST_INTENT'),row('STALE_OWNER_DENIED'),row('OWNER_BOUND',1),row('TERMINAL_OPENING'),row('TERMINAL_READY'),row('DECODE_BEGIN',1),row('DECODE_READY',1),row('FRAME_PRESENT',1),row('PAGE_REQUEST',2),row('DECODE_BEGIN',2),row('DECODE_READY',2),row('POSITION_COMMITTED',2),row('FRAME_PRESENT',2)]
 assert check(parse('\n'.join(good),'123'),[1,2],1)['status']=='PASS'
 for bad in [row('FRAME_PRESENT',0),row('FRAME_PRESENT',111),row('FRAME_PRESENT',1,pid='999'),row('PRIVATE_SECRET'),row('HOST_INTENT','content://secret'),row('FRAME_PRESENT','-1'),row('FRAME_PRESENT','01')]:
  assert parse(bad,'123')==[]
 for b in [good+[row('FRAME_PRESENT',2)],good[:-1],good[:5]+[row('FRAME_PRESENT',1)]+good[5:]]:
  try:check(parse('\n'.join(b),'123'),[1,2],1)
  except AssertionError:pass
  else:raise AssertionError('Invalid phase/pixel accepted')
 cold=[row('HOST_INTENT'),row('STALE_OWNER_DENIED'),row('PRIOR_INTERRUPTED'),row('OWNER_BOUND',110),row('TERMINAL_OPENING'),row('TERMINAL_READY'),row('DECODE_BEGIN',110),row('DECODE_READY',110),row('FRAME_PRESENT',110),row('PAGE_REQUEST',109),row('SOURCE_PROOF_BEGIN'),row('HOST_REVOKE'),row('TERMINAL_CANCELLED'),row('HOST_RELEASE')]
 assert check(parse('\n'.join(cold),'123'),[110],110,cold=True,cancel=True)['status']=='PASS'
 try:check(parse('\n'.join(cold+[row('FRAME_PRESENT',109)]),'123'),[110],110,cold=True,cancel=True)
 except AssertionError:pass
 else:raise AssertionError('Late frame accepted')
 print('PASS strict host event/ordinal/foreign/private/duplicate/out-of-order/late frame oracle')
if __name__=='__main__':selftest()
