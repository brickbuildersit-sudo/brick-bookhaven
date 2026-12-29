"""G12 diagnostic-only safe action geometry. No input or network side effects."""
import re
ALIASES={'settings','music','track','updates','room','library','close','sheet_scroll'}
SURFACES={'room','settings','reader','library','updates','other'}
PATTERN=r'touch=(room|settings|reader|library|updates|other) (settings|music|track|updates|room|library|close|sheet_scroll) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4}) ([0-9]{1,4})'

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
 if alias in ('music','track','updates','sheet_scroll','close') and y+4>=dt:return None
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

GESTURE=r'gesture=settings'+r' ([0-9]{1,4})'*13

def parse_gesture(raw):
 m=re.fullmatch(GESTURE,raw)
 if not m:return None
 vw,vh,x,y1,y2,dt,l,t,r,b,top,maximum,seq=v=tuple(map(int,m.groups()))
 if not (0<vw<=2500 and 0<vh<=2500 and 0<=l<x<r<=vw and 0<=t<y2<y1<b+4<dt<=vh and y1-y2>=100 and 0<=top<maximum<=9999):return None
 if y1>=b-4 or y2<=t+4:return None
 return v

def complete_frames(events):
 frames=[(i,m) for i,e in enumerate(events) if (m:=re.fullmatch(FRAME,e))]
 if len(frames)<2:return None
 (a,ma),(b,mb)=frames[-2:];sa,qa=ma.groups();sb,qb=mb.groups();qa=int(qa);qb=int(qb)
 if sa!='settings' or sb!='settings' or (qa+1)%10000!=qb:return None
 if any(v.startswith(('surface=','touch=','gesture=','sheet_scroll=')) for v in events[b+1:]):return None
 return ((frames[-3][0] if len(frames)>=3 else -1,a,qa),(a,b,qb))

def latest_gesture(events):
 bounds=complete_frames(events)
 if not bounds:return None
 values=[]
 for start,end,seq in bounds:
  hits=[raw for raw in events[start+1:end] if (v:=parse_gesture(raw)) and v[-1]==seq]
  if len(hits)!=1:return None
  values.append(hits[0])
 return values

def approved_gesture(pair,webview,sheet,viewport):
 if not pair or len(pair)!=2:return None
 a,b=map(parse_gesture,pair)
 if not a or not b or a[:-1]!=b[:-1] or (a[-1]+1)%10000!=b[-1]:return None
 vw,vh,x,y1,y2,dt,l,t,r,bottom,top,maximum,seq=b
 wl,wt,wr,wb=webview;sl,st,sr,sb=sheet;sw,sh=viewport
 if not (0<=wl<wr<=sw and 0<=wt<wb<=sh and 0<=sl<sr<=sw and 0<=st<sb<=sh):return None
 sx=(wr-wl)/vw;sy=(wb-wt)/vh
 if not (0.1<=sx<=5 and 0.1<=sy<=5 and abs(sx-sy)<=.025):return None
 mapped=(round(wl+l*sx),round(wt+t*sy),round(wl+r*sx),round(wt+bottom*sy))
 if any(abs(a-b)>4 for a,b in zip(mapped,sheet)):return None
 px=round(wl+x*sx);py1=round(wt+y1*sy);py2=round(wt+y2*sy);dock=round(wt+dt*sy)
 if not (sl+3<px<sr-3 and st+4<py2<py1<sb-4 and py1+4<dock):return None
 return px,py1,py2,top

def scroll_progress(events,prior):
 bounds=complete_frames(events)
 if not bounds:return False
 vals=[]
 for start,end,seq in bounds:
  hits=[int(m.group(1)) for raw in events[start+1:end] if (m:=re.fullmatch(r'sheet_scroll=([0-9]{1,4}) ([0-9]{1,4})',raw)) and int(m.group(2))==seq]
  if len(hits)!=1:return False
  vals.append(hits[0])
 return vals[0]>prior and vals[1]>=vals[0]

def verified_swipe_origin(origins,aliases,expected_css):
 if len(origins)!=1 or aliases!=['pointer=sheet_scroll']:return False
 m=re.fullmatch(r'gesture_origin=sheet ([0-9]{1,4}) ([0-9]{1,4})',origins[0])
 if not m:return False
 x,y=map(int,m.groups());ex,ey=expected_css
 return abs(x-ex)<=2 and abs(y-ey)<=2
