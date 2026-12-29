"""Read-only synthetic Android room witness: finite labels and exact own-app bounds only."""
import re,struct,hashlib,xml.etree.ElementTree as ET
LABELS=('Sala','Biblioteca','Ajustes')
def room_controls(raw,pkg,viewport=(786,1704)):
    if len(raw)>2_000_000:raise ValueError('XML_SIZE')
    root=ET.fromstring(raw);parent={child:p for p in root.iter() for child in p}
    def bounds(n):
        m=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',n.get('bounds',''))
        if not m:return None
        x,y,X,Y=map(int,m.groups());w,h=viewport
        if 0<=x<X<=w and 0<=y<Y<=h and (X-x)*(Y-y)<=w*h//4:return x,y,X,Y
    out={}
    for label in LABELS:
        hits=set()
        for n in root.iter('node'):
            if n.get('package')!=pkg or not any(n.get(k)==label for k in ('text','content-desc')) or not bounds(n):continue
            p=n
            while p is not None and p.get('clickable')!='true':p=parent.get(p)
            if p is None or p.get('package')!=pkg or p.get('enabled')!='true' or p.get('visible-to-user')=='false' or not bounds(p):continue
            b=bounds(p);l=bounds(n)
            if b[0]<=l[0]<l[2]<=b[2] and b[1]<=l[1]<l[3]<=b[3]:hits.add(id(p))
        out[label]=len(hits)
    return {'status':'ROOM_CONTROLS_UNIQUE' if all(x==1 for x in out.values()) else 'ROOM_CONTROLS_INCOMPLETE','counts':out}
def png_receipt(raw):
    if not (32<=len(raw)<=10_000_000 and raw[:8]==b'\x89PNG\r\n\x1a\n' and raw[12:16]==b'IHDR'):raise ValueError('PNG_FORMAT')
    w,h=struct.unpack('>II',raw[16:24])
    if (w,h)!=(786,1704):raise ValueError('PNG_VIEWPORT')
    return {'status':'OWN_APP_SCREENSHOT_HASH_ONLY','width':w,'height':h,'sha256':hashlib.sha256(raw).hexdigest()}
