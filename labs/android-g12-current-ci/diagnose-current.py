#!/usr/bin/env python3
"""Observer-only stage over frozen G12 A/B sources. Never alter admission or user state."""
import hashlib,json,pathlib,re,shutil,sys
out=pathlib.Path(sys.argv[1]);arm=sys.argv[2];here=pathlib.Path(__file__).resolve().parent
assert arm=='current'
meta=json.loads((out/'SOURCE-PINS.json').read_text());assert meta['arm']==arm and len(meta['revision'])==40 and meta['package']=='org.brick.bookhaven.g12currentlab' and len(meta['overlay_manifest_sha256'])==64
j=out/'src/org/brick/bookhaven/r13';p=out/'assets/prototype';edits={}
def edit(f,a,b):
 s=f.read_text();assert s.count(a)==1,(f,a[:80]);before=hashlib.sha256(f.read_bytes()).hexdigest();f.write_text(s.replace(a,b),newline='\n');edits.setdefault(str(f.relative_to(out)),[]).append({'before':before,'after':hashlib.sha256(f.read_bytes()).hexdigest()})
def append_after(f,anchor,addition):edit(f,anchor,anchor+addition)
def trace(expr):return 'console.info("BH_G12_JS "+'+expr+');'
for n in ('EvidencePolicy.java','SafEvidence.java'):
 shutil.copy2(here/n,j/n)
host=j/'MainActivity.java'
append_after(host,'view.setWebChromeClient(new WebChromeClient() {','''
            @Override public boolean onConsoleMessage(android.webkit.ConsoleMessage m){
                if(m!=null&&EvidencePolicy.js(m.sourceId(),m.message()))android.util.Log.i("BH_G12_FLOW",m.message().substring(10));
                return super.onConsoleMessage(m);
            }''')
if arm=='base':
 edit(host,'chooser.onReceiveValue(picked);chooser=null;','SafEvidence.record(this,picked);chooser.onReceiveValue(picked);chooser=null;')
else:
 f=j/'NativeDocumentPicker.java';edit(f,'callback.onReceiveValue(explicit.isEmpty()?null:explicit.toArray(new Uri[0]));','SafEvidence.record(activity,explicit.toArray(new Uri[0]));callback.onReceiveValue(explicit.isEmpty()?null:explicit.toArray(new Uri[0]));')
shutil.copy2(here/'touch-witness.mjs',p/'touch-witness.mjs')
f=p/'game.mjs'
s=f.read_text();head=s.splitlines()[0];assert head.startswith('import ');edit(f,head,head+'\nimport {install as installG12Witness} from \'./touch-witness.mjs\';\ninstallG12Witness();')
edit(f,"  return $('sheetBody');","  const evidencePanel=({'Ajustes':'settings','Biblioteca':'library','Lectura':'reader','Audiolibro':'reader','PDF original':'reader','Actualizaciones':'updates'})[title];if(evidencePanel)"+trace('"panel="+evidencePanel')+"\n  return $('sheetBody');")
append_after(f,"panel.hidden=true;sheetInert();stopVoice();roomAudio.setScene({scene:'room',narrating:false});",trace('"panel=room"'))
f=p/'sound-runtime.mjs';edit(f,'enabled.onchange=()=>roomAudio.setPrefs({musicEnabled:enabled.checked});','enabled.onchange=()=>{'+trace('"music_toggle="+enabled.checked')+'roomAudio.setPrefs({musicEnabled:enabled.checked});};')
edit(f,'select.onchange=()=>roomAudio.setPrefs({track:select.value});','select.onchange=()=>{'+trace('"music_track="+select.value')+'roomAudio.setPrefs({track:select.value});};')
f=p/('game.mjs' if arm=='base' else 'library-screen.mjs')
append_after(f,"const files=Array.from(input.files||[]);",trace('"local_files="+files.length'))
f=p/('game.mjs' if arm=='base' else 'library-batch.mjs')
append_after(f,"s.message=s.imported+' nuevo(s)'+(s.duplicates?' · '+s.duplicates+' ya existente(s)':'')+(s.failed?' · '+s.failed+' con error':'')+(s.cancelled?' · '+s.cancelled+' cancelado(s)':'');",trace('"local_receipt imported="+s.imported+" failed="+s.failed+" duplicate="+s.duplicates+" cancelled="+s.cancelled'))
f=p/'private-updates-ui.mjs'
edit(f,'b.onclick=fn;return b;','b.onclick=()=>{const op=({Vincular:"link",Descargar:"download",Buscar:"check",Cancelar:"cancel",Instalar:"install",Reintentar:"retry"})[label];if(op)'+trace('"update_ui="+op')+'fn();};return b;')
edit(f,'b.onclick=onOpen;target.append(b);','b.onclick=()=>{'+trace('"update_ui=open"')+'onOpen();};target.append(b);')
f=p/'library-drive-dialog-r49.mjs'
append_after(f,' function submit(){',trace('"drive_ui=submit"'))
edit(f,'open.onclick=()=>go(p);','open.onclick=()=>{'+trace('"drive_ui=folder_open"')+'go(p);};')
# Native controller event indicates authorized event creation; not JS receipt.
f=host if arm=='base' else j/'NativeDriveController.java'
guard='if(!trustedDrivePage())return;' if arm=='base' else 'if(!trusted.getAsBoolean())return;'
append_after(f,'private void driveEvent(String state,String message,JSONObject fields){\n        '+guard,'\n        if(EvidencePolicy.drive(state))android.util.Log.i("BH_G12_FLOW","drive_event="+state);')
append_after(f,'field.setHint("Clave original de Bookhaven");',"""
        field.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int count){
                int n=s.length();String expected=FixtureDriveTransport.KEY;boolean prefix=n<=expected.length();
                for(int i=0;prefix&&i<n;i++)if(s.charAt(i)!=expected.charAt(i))prefix=false;
                String state=n==0?"EMPTY":prefix&&n==expected.length()?"EXACT":prefix?"PREFIX_"+n:"OTHER";
                android.util.Log.i("BH_G12_FLOW","drive_field="+state);
            }
            public void afterTextChanged(android.text.Editable s){}
        });""")
append_after(f,'submitted[0]=true;' ,'android.util.Log.i("BH_G12_FLOW","drive_prompt=POSITIVE");')
append_after(f,'if(password.length<12||password.length>256){','android.util.Log.i("BH_G12_FLOW","drive_prompt=LENGTH_DENY");')
append_after(f,'originalDrive.login(password);','android.util.Log.i("BH_G12_FLOW","drive_prompt=LOGIN_OK");')
edit(f,'originalDrive.login(password);','android.util.Log.i("BH_G12_FLOW","drive_prompt=LOGIN_START");originalDrive.login(password);')
edit(f,'catch(Exception e){originalDrive.clear();driveError(generation,e);}','catch(Exception e){android.util.Log.i("BH_G12_FLOW","drive_prompt=LOGIN_ERROR");originalDrive.clear();driveError(generation,e);}')
append_after(f,'dialog.setOnDismissListener(d->{','android.util.Log.i("BH_G12_FLOW",submitted[0]?"drive_prompt=DISMISS_SUBMITTED":"drive_prompt=DISMISS_CANCELLED");')
append_after(f,'dialog.show();if(dialog.getWindow()!=null)dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);','android.util.Log.i("BH_G12_FLOW","drive_prompt=SHOWN");')
append_after(f,'JSONObject data=fields==null?new JSONObject():fields;',"""
            if("catalogV2".equals(state)&&fields!=null){
                String folder=fields.optString("folder",""),cursor=fields.optString("cursor","");
                String page=folder.isEmpty()?(cursor.isEmpty()?"root_first":FixtureDriveTransport.CURSOR.equals(cursor)?"root_next":"other"):FixtureDriveTransport.FOLDER.equals(folder)&&cursor.isEmpty()?"folder":"other";
                org.json.JSONArray fs=fields.optJSONArray("folders"),bs=fields.optJSONArray("books");
                if(fs!=null&&bs!=null&&fs.length()<=50&&bs.length()<=50)android.util.Log.i("BH_G12_FLOW","catalog_native="+page+" "+fs.length()+" "+bs.length()+" "+!fields.isNull("nextCursor")+" owner=current");
            }""")
f=p/'drive-catalog-port.mjs'
append_after(f,'last=r.sequence;',"""if(r.event.state==='catalogV2'){const ev=r.event,pg=ev.folder===''?(ev.cursor===''?'root_first':ev.cursor==='fixture-next'?'root_next':'other'):ev.folder==='fixture-folder'&&ev.cursor===''?'folder':'other';if(Array.isArray(ev.folders)&&Array.isArray(ev.books)&&ev.folders.length<=50&&ev.books.length<=50)console.info('BH_G12_JS catalog_ui='+pg+' '+ev.folders.length+' '+ev.books.length+' '+(ev.nextCursor!==null)+' owner=current');}""")
f=j/'FixtureDriveTransport.java' 
# Only finite fixture enum, not path, cookie, password, data, or range bounds.
edit(f,'if(supplied!=null||body==null||!java.security.MessageDigest.isEqual(body,("password="+KEY).getBytes(StandardCharsets.UTF_8)))return forbidden();','if(supplied!=null||body==null||!java.security.MessageDigest.isEqual(body,("password="+KEY).getBytes(StandardCharsets.UTF_8))){android.util.Log.i("BH_G12_FLOW","drive_fixture=login_denied");return forbidden();}\n            android.util.Log.i("BH_G12_FLOW","drive_fixture=login_ok");')
append_after(f,'String root="/__bookhaven/v2/catalog";','\n        if(root.equals(path))android.util.Log.i("BH_G12_FLOW","drive_fixture=catalog_root");else if((root+"?cursor="+CURSOR).equals(path))android.util.Log.i("BH_G12_FLOW","drive_fixture=catalog_cursor");else if((root+"?folder="+FOLDER).equals(path))android.util.Log.i("BH_G12_FLOW","drive_fixture=catalog_folder");')
append_after(f,'if(!bookId(id))return forbidden();','\n        android.util.Log.i("BH_G12_FLOW","drive_fixture=range_request");')
append_after(f,'if(!bookId(id))return forbidden();','android.util.Log.i("BH_G12_FLOW","drive_range="+(GOOD.equals(id)?"good":GOOD2.equals(id)?"good2":BAD.equals(id)?"bad":"slow"));')
f=j/'AndroidRoomMusic.java'
edit(f,'return new NativePlayer(mp);','android.util.Log.i("BH_G12_FLOW","music_open="+track);return new NativePlayer(mp,track);')
edit(f,'final MediaPlayer mp; float current;','final MediaPlayer mp; final String fixtureTrack; float current;')
edit(f,'NativePlayer(MediaPlayer mp){this.mp=mp;}','NativePlayer(MediaPlayer mp,String track){this.mp=mp;this.fixtureTrack=track;}')
edit(f,'@Override public void start(){mp.start();}','@Override public void start(){mp.start();android.util.Log.i("BH_G12_FLOW","music_started="+fixtureTrack);}')
f=j/'UpdateController.java' 
# Actual native updater test-only input observer; no plaintext values are logged.
edit(f,'new AlertDialog.Builder(activity).setTitle("Vincular actualizaciones")',"""field.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int count){
                int n=s.length();String expected=FixtureUpdateTransport.KEY;boolean prefix=n<=expected.length();
                for(int i=0;prefix&&i<n;i++)if(s.charAt(i)!=expected.charAt(i))prefix=false;
                String state=n==0?"EMPTY":prefix&&n==expected.length()?"EXACT":prefix?"PREFIX_"+n:"OTHER";
                android.util.Log.i("BH_G12_FLOW","update_field="+state);
            }
            public void afterTextChanged(android.text.Editable s){}
        });new AlertDialog.Builder(activity).setTitle("Vincular actualizaciones")""")
for a,b in [('void link(){','link'),('void check(boolean manual){','check'),('void download(){','download'),('void cancel(){','cancel')]:append_after(f,a,'android.util.Log.i("BH_G12_FLOW","update_native='+b+'");')
# Preserve frozen source manifest, add trace-only before/after SHA witness.
(out/'DIAGNOSTIC-PINS.json').write_text(json.dumps({'scope':'observer-only staged synthetic pair, no capability changes','arm':arm,'source_revision':meta['revision'],'edits':edits,'new_files':{**{n:hashlib.sha256((j/n).read_bytes()).hexdigest() for n in ('EvidencePolicy.java','SafEvidence.java')},'touch-witness.mjs':hashlib.sha256((p/'touch-witness.mjs').read_bytes()).hexdigest()}},indent=2,sort_keys=True))
print('Observer-only stage '+arm+' '+str(sum(map(len,edits.values())))+' exact anchors PASS')
