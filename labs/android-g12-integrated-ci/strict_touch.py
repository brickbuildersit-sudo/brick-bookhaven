"""G12 diagnostic-only safe action geometry. No input or network side effects."""
import re
ALIASES={'settings','music','updates','room','library','close','sheet_scroll'}
SURFACES={'room','settings','reader','library','updates','other'}
PATTERN=r'touch=(room|settings|reader|library|updates|other) (settings|music|updates|room|library|close|sheet_scroll) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4})'

def parse_touch(s):
 m=re.fullmatch(PATTERN,s)
 if not m:return None
 surface,alias,*n=m.groups(); vw,vh,x,y,dt,seq=map(int,n)
 if not (0<vw<=2500 and 0<vh<=2500 and 0<x<vw and 0<y<vh and 0<dt<=vh and 0<=seq<=9999):return None
 return surface,alias,vw,vh,x,y,dt,seq

def approved_point(a,b,expected_surface,expected_alias,native_webview,ax_hit,viewport):
 """Two distinct fresh reports, stable exact geometry, matching semantic AX hit.
 All coordinates CSS relative to visualViewport, physical mapping only if near-isotropic.
 Dock exclusion applies to panel actions; caller rechecks foreground/pid immediately.
 """
 a,b=parse_touch(a),parse_touch(b)
 if not a or not b or a[:-1]!=b[:-1] or a[-1]==b[-1]:return None
 surface,alias,vw,vh,x,y,dt,_=b
 if (surface,alias)!=(expected_surface,expected_alias):return None
 if alias in ('music','updates','sheet_scroll','close') and y+4>=dt:return None
 l,t,r,d=native_webview;sl,st,sr,sd=ax_hit;sw,sh=viewport
 if not (0<=l<r<=sw and 0<=t<d<=sh and 0<=sl<sr<=sw and 0<=st<sd<=sh):return None
 sx=(r-l)/vw;sy=(d-t)/vh
 if not (0.1<=sx<=5 and 0.1<=sy<=5 and abs(sx-sy)<=.025):return None
 px=round(l+x*sx);py=round(t+y*sy)
 if not (sl+3<=px<=sr-3 and st+3<=py<=sd-3):return None
 return px,py

FRAME=r'frame=(room|settings|reader|library|updates|other) ([0-9]{1,4})'
def latest_pair(events,surface,alias):
 """Every completed latest frame must contain a fresh unique positive target.
 An omitted target/changed panel, duplicate, partial or old frame fails closed."""
 frames=[(i,m) for i,e in enumerate(events) if (m:=re.fullmatch(FRAME,e))]
 if len(frames)<2:return None
 (a,ma),(b,mb)=frames[-2:];sa,qa=ma.groups();sb,qb=mb.groups();qa=int(qa);qb=int(qb)
 if sa!=surface or sb!=surface or (qa+1)%10000!=qb:return None
 prev=frames[-3][0] if len(frames)>=3 else -1
 result=[]
 for start,end,seq in ((prev,a,qa),(a,b,qb)):
  matches=[raw for raw in events[start+1:end] if (v:=parse_touch(raw)) and v[:2]==(surface,alias) and v[-1]==seq]
  if len(matches)!=1:return None
  result.append(matches[0])
 # A partially emitted following frame is not trusted until its completion.
 if any(v.startswith(('surface=','touch=')) for v in events[b+1:]):return None
 return tuple(result)
