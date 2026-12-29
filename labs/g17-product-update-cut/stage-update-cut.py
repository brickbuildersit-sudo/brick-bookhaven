#!/usr/bin/env python3
"""Stage only a candidate update-channel cut, never alter original checkout."""
import hashlib,pathlib,shutil,sys
source=pathlib.Path(sys.argv[1]);target=pathlib.Path(sys.argv[2]);here=pathlib.Path(__file__).resolve().parent
if target.exists():raise SystemExit("Fresh candidate output required")
native=source/'android-build/src/org/brick/bookhaven/r13'
proto=source/'prototype'
def pinned(path,digest):
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=digest:raise SystemExit('Preimage drift: '+str(path))
    return raw.decode()
main=pinned(native/'MainActivity.java','0b06d9b45028ebe0afb97581c865c3c3c26652abdab95c871c19487714f9a806')
ui=pinned(proto/'private-updates-ui.mjs','2652e90603054a7c061f57175e58870711481287942f1b253c3dcc6053ef6e0a')
def one(s,a,b):
    if s.count(a)!=1:raise SystemExit('Candidate anchor drift: '+a[:120])
    return s.replace(a,b)
main=one(main,'    private UpdateController updates;','    private UpdateController updates;\n    private SecureUpdateChannel secureUpdates;')
a='''updates=new UpdateController(this,j->{if(view!=null&&trustedDownloadBridge)view.evaluateJavascript("window.dispatchEvent(new CustomEvent('bh-private-update',{detail:"+j.toString()+"}))",null);});
        view.addJavascriptInterface(new UpdateBridge(()->trustedBridgeCall()?updates:null),"BookhavenUpdates");'''
b='''updates=new UpdateController(this,j->{if(secureUpdates!=null)secureUpdates.event(j);});
        secureUpdates=new SecureUpdateChannel(view,new SecureUpdateChannel.Port(){
            private UpdateController authorized(){if(!trustedBridgeCall()||updates==null)throw new IllegalStateException("UPDATE_HOST_CLOSED");return updates;}
            public String status(){return authorized().status();}
            public void check(boolean manual){authorized().check(manual);}
            public void link(){authorized().link();}
            public void download(){authorized().download();}
            public void cancel(){authorized().cancel();}
            public void install(){authorized().install();}
        });
        secureUpdates.install(false); // No legacy fallback on missing AndroidX feature.'''
main=one(main,a,b)
main=one(main,'speech.pageChanged();}', 'secureUpdates.started(url);speech.pageChanged();}')
main=one(main,'view.loadUrl(HOME);','view.loadUrl(secureUpdates.url());')
main=one(main,'destroyed=true;if(updates!=null)', 'destroyed=true;if(secureUpdates!=null){secureUpdates.close();secureUpdates=null;}if(updates!=null)')
main=one(main,'view.removeJavascriptInterface("BookhavenUpdates");','')
if 'addJavascriptInterface(new UpdateBridge' in main or 'bh-private-update' in main:raise SystemExit('Update legacy path survived')
# Keep other two native interfaces, deliberately partial G17.
if main.count('addJavascriptInterface(')!=2:raise SystemExit('Unexpected non-update interface change')
ui=one(ui,"const bridge=window.BookhavenUpdates;\nlet state={state:'unlinked'}, target=null, badge=null;",
'''import {createProductUpdatePort} from './update-port.mjs';
const bridge=createProductUpdatePort(window);
let state={state:'checking'}, target=null, badge=null, updateReady=false,pending=false,syncing=false,revision=0;
async function command(fn){
 if(!updateReady||pending)return;
 pending=true;render();
 try{await fn();}catch{state={...state,message:'No se confirmó la solicitud. Reintenta desde BookHaven.'};}
 finally{pending=false;render();}
}
async function syncStatus(){
 if(syncing||!bridge)return;
 syncing=true;render();const before=revision;
 try{const value=await bridge.status();if(before===revision)state=value;updateReady=true;}
 catch{if(before===revision){state={state:'error',message:'No se pudo consultar el actualizador seguro. Reintenta.'};updateReady=false;}}
 finally{syncing=false;render();}
 if(updateReady)void command(()=>bridge.check(false));
}''')
ui=one(ui,"wrap.append(button(icon,label,fn),node('small',label));",
       "const b=button(icon,label,()=>void command(fn));b.disabled=pending;wrap.append(b,node('small',label));")
ui=one(ui,"renderActions(h,row);h.append(row);target.append(h);",
'''if(!updateReady){const retry=button('refresh','Reintentar',()=>void syncStatus());retry.disabled=syncing;row.append(retry);}
 else renderActions(h,row);h.append(row);target.append(h);''')
a=""" try{state=JSON.parse(bridge.status());}catch{}
 window.addEventListener('bh-private-update',e=>{state=e.detail||state;render();});
 window.addEventListener('bh-native-resume',()=>bridge.check(false));
 render();bridge.check(false);"""
b=""" bridge.subscribe(value=>{revision++;state=value;updateReady=true;render();});
 window.addEventListener('bh-native-resume',()=>{if(updateReady)void command(()=>bridge.check(false));else void syncStatus();});
 render();void syncStatus();"""
ui=one(ui,a,b)
if 'window.BookhavenUpdates' in ui or 'bh-private-update' in ui:raise SystemExit('UI legacy path survived')
nn=target/'src/org/brick/bookhaven/r13';pp=target/'prototype'
nn.mkdir(parents=True);pp.mkdir(parents=True)
for file in native.glob('*.java'):shutil.copyfile(file,nn/file.name)
(nn/'MainActivity.java').write_text(main)
for file in ['ProductUpdateProtocol.java','SecureUpdateChannel.java']:shutil.copyfile(here/file,nn/file)
(pp/'private-updates-ui.mjs').write_text(ui)
shutil.copyfile(here/'update-port.mjs',pp/'update-port.mjs')
shutil.copyfile(proto/'radial-icons.mjs',pp/'radial-icons.mjs')
print('STAGED_CANDIDATE_UPDATE_ONLY; remaining two legacy registrations are G17 debt')
