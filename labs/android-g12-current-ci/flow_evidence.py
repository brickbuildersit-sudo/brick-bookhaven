"""Pure finite diagnostics parser; only fixed synthetic events/UI labels are retained."""
import math,re
STATE=r'idle|unlinked|checking|current|incompatible|available|error|downloading|ready|installing'
FIXED=(
 r'speech=(?:start|end|error)',
 r'update=(?:'+STATE+r')',
 r'update_native=(?:link|check|download|cancel)',
 r'update_ui=(?:open|link|download|check|cancel|install|retry)',
 r'music_toggle=(?:true|false)',
 r'music_track=(?:herbs|snow)',
 r'local_files=[0-9]{1,2}',
 r'local_receipt imported=[0-9]{1,2} failed=[0-9]{1,2} duplicate=[0-9]{1,2} cancelled=[0-9]{1,2}',
 r'saf_result=(?:none_or_multiple|other_authority|provider_unverified|exact_fixture|name_unverified)',
 r'saf_authority=(?:downloads|external_storage|media_documents|other|scheme_or_userinfo)',
 r'saf_provider=verified_system_(?:downloads|external_storage|media_documents)',
 r'panel=(?:settings|library|reader|updates|room)',
 r'drive_event=(?:catalog|catalogV2|catalogLegacy|connected|connecting|disconnected|error|importReady|importing|previewError|previewReady|rangeReady)',
 r'drive_fixture=(?:login_denied|login_ok|catalog_root|catalog_cursor|catalog_folder|range_request)',
 r'drive_ui=(?:submit|folder_open)',
 r'drive_prompt=(?:SHOWN|POSITIVE|LOGIN_START|LOGIN_OK|LOGIN_ERROR|LENGTH_DENY|DISMISS_SUBMITTED|DISMISS_CANCELLED)',
 r'surface=(?:room|settings|reader|library|updates|other)',
 r'frame=(?:room|settings|reader|library|updates|other) [0-9]{1,4}',
 r'pointer=(?:settings|music|track|updates|room|library|close|sheet_scroll|other_dock|other)',
 r'sheet_scroll=[0-9]{1,4} [0-9]{1,4}',
 r'drive_field=(?:EMPTY|EXACT|OTHER|PREFIX_(?:[1-9]|1[0-7]))',
 r'update_field=(?:EMPTY|EXACT|OTHER|PREFIX_(?:[1-9]|1[0-5]))',
 r'drive_range=(?:good|good2|bad|slow)',
 r'catalog_(?:native|ui)=(?:root_first|root_next|folder|other) [0-9]{1,2} [0-9]{1,2} (?:true|false) owner=current',
 r'gesture_origin=(?:sheet|interactive|outside|dock|other) [0-9]{1,4} [0-9]{1,4}',
 r'reader_fixture=visible_exact_excerpt',
 r'reader_mode=active',
 r'music_(?:open|started)=(?:herbs|snow)',
)
def parse_marker(line):
 if not isinstance(line,str) or len(line)>240:return None
 m=re.fullmatch(r'[VDIWEF]/BH_G12_FLOW\( *[0-9]+\): *([^\r\n]+)',line)
 if m:
  v=m.group(1)
  if any(re.fullmatch(q,v) for q in FIXED):return v
  from strict_touch import parse_touch,parse_gesture
  if parse_touch(v) or parse_gesture(v):return v
  if re.fullmatch(r'gain=[0-9]{1,2}(?:\.[0-9]{1,16})?(?:[eE]-?[0-9]{1,2})?',v):
   n=float(v[5:])
   return v if math.isfinite(n) and 0<=n<=1 else None
 m=re.fullmatch(r'[VDIWEF]/BH_G17_UPD\( *[0-9]+\): *((?:ALLOW|DENY)_(?:status|check|link|download|cancel|install|FRAME|ORIGIN|TYPE|PROTOCOL|OWNER|CLOSED|NONCE|LIMIT))',line)
 return m.group(1) if m else None
LABELS={x.casefold():x for x in (
 'Sala','Biblioteca','Ajustes','Cerrar','Cerrar libro','Luna del librero','Importar desde dispositivo','Importar desde Drive',
 'g12-integrated-synthetic.txt','g12-integrated-synthetic','Abrir ficha de g12-integrated-synthetic','1 nuevo(s)','Leer','Audiolibro',
 'Reproducir narración','Pausar narración','Música de fondo','Tema musical','The Snow Queen','Herbs on the Windowsill','Conectar biblioteca original',
 'Conectar','Catálogo Drive','Actualizar catálogo Drive','Abrir colección G12 Coleccion sintetica','G12 Coleccion sintetica',
 'Seleccionar G12 Comic sintetico','Descargar seleccionados','Cerrar catálogo Drive','Página 1 / 2','Página 2 / 2','Abrir ficha de G12 Comic sintetico',
 'Actualizaciones','Vincular','Vincular actualizaciones','Descargar','Continuar','Instalar','Versión 0.1.1','Abrir','Open','Descargas','Downloads',
 'Mostrar raíces','Show roots','No hay archivos en esta vista.','Consultando carpetas…')}
def safe_label(raw):
 if not isinstance(raw,str) or len(raw)>100:return None
 return LABELS.get(raw.strip().casefold())
def snapshot_markers(values):
 return {'count':len(values),'first':values[:80],'last':values[-80:] if len(values)>80 else []}

def valid_bounds(raw,view):
 if not isinstance(raw,str):return None
 match=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',raw)
 if not match:return None
 b=tuple(map(int,match.groups()));x,y,z,w=b;vw,vh=view
 return b if 0<=x<z<=vw and 0<=y<w<=vh and z-x>=8 and w-y>=8 else None
def hit_intersection(a,b):
 hit=(max(a[0],b[0]),max(a[1],b[1]),min(a[2],b[2]),min(a[3],b[3]))
 return hit if hit[2]-hit[0]>=8 and hit[3]-hit[1]>=8 else None
def resumed_packages(raw):
 return set(re.findall(r'\bu\d+\s+([A-Za-z0-9_.]+)/',raw))
def foreground_allowed(raw,expected):
 names=resumed_packages(raw)
 return bool(names) and len(names)==1 and names<=set(expected)
def select_unique(matches):
 if len(matches)>1:raise RuntimeError("Ambiguous visible semantic action")
 return next(iter(matches.values())) if matches else None

KNOWN_SYSTEM_PACKAGES=('com.android.documentsui','com.google.android.documentsui','com.android.providers.downloads','com.android.externalstorage','com.android.providers.media','com.android.providers.media.module','com.google.android.providers.media.module')
def provider_preflight_outputs(outputs):
 return {n:'package:'+n in outputs.get(n,'').splitlines() for n in KNOWN_SYSTEM_PACKAGES}
def recovery_allowed(expected,observed,old_pid):
 return expected==observed and isinstance(old_pid,str) and re.fullmatch(r'[1-9][0-9]*',old_pid) is not None
def verified_new_pid(old,new):
 return isinstance(new,str) and re.fullmatch(r'[1-9][0-9]*',new) is not None and old!=new
