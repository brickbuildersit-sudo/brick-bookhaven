// Explicit laboratory-only system SAF entry. No arbitrary provider or file access.
function sub(s,a,b){if(s.split(a).length!==2)throw Error('SAF staging preimage: '+a.slice(0,65));return s.replace(a,b);}
export function stageSafActivity(s){
 s=sub(s,'private WebView web;',`private static final int PICK_SYNTHETIC=4817;
    private final java.util.concurrent.atomic.AtomicReference<String> selected=new java.util.concurrent.atomic.AtomicReference<>();
    private ValueCallback<Uri[]> picker;
    private WebView web;`);
 s=sub(s,'port=new GameStorageOwner(root,getAssets());',`port=new GameStorageOwner(root,getAssets(),name->{
                if(name.equals("legacy.txt")||name.equals("legacy.pdf"))return getAssets().open("fixtures/"+name);
                InputStream in=getContentResolver().openInputStream(SyntheticDocumentsProvider.uri(PACKAGE,name));
                if(in==null)throw new IOException("Missing synthetic document");return in;
            },name->selected.compareAndSet(name,null));`);
 // String CAS uses reference identity, not value. Compare by value then CAS exact observed object.
 s=sub(s,'name->selected.compareAndSet(name,null)',`name->{String current=selected.get();return name.equals(current)&&selected.compareAndSet(current,null);}`);
 s=sub(s,'WebView.setWebContentsDebuggingEnabled(false);',`WebView.setWebContentsDebuggingEnabled(false);
            web.setWebChromeClient(new WebChromeClient(){
                @Override public boolean onShowFileChooser(WebView v,ValueCallback<Uri[]> callback,FileChooserParams params){
                    if(picker!=null||!channel.url().equals(v.getUrl())){callback.onReceiveValue(null);return true;}
                    selected.set(null);picker=callback;
                    android.content.Intent intent=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
                    intent.addCategory(android.content.Intent.CATEGORY_OPENABLE);intent.setType("*/*");intent.putExtra(android.content.Intent.EXTRA_LOCAL_ONLY,true);
                    intent.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE,false);intent.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI,SyntheticDocumentsProvider.rootUri(PACKAGE));
                    try{startActivityForResult(intent,PICK_SYNTHETIC);}catch(Exception failure){picker=null;callback.onReceiveValue(null);}return true;
                }
            });`);
 s=sub(s,'    @Override public void onDestroy(){',`    @Override protected void onActivityResult(int request,int result,android.content.Intent data){
        super.onActivityResult(request,result,data);if(request!=PICK_SYNTHETIC||picker==null)return;
        ValueCallback<Uri[]> callback=picker;picker=null;Uri uri=result==RESULT_OK&&data!=null&&data.getClipData()==null?data.getData():null;
        String name=SyntheticDocumentsProvider.exactName(PACKAGE,uri);selected.set(name);
        if(name!=null)android.util.Log.i("BH_SAF","SELECTED_SYNTHETIC_"+name);
        callback.onReceiveValue(name==null?null:new Uri[]{uri});
    }
    @Override public void onDestroy(){if(picker!=null){picker.onReceiveValue(null);picker=null;}selected.set(null);`);
 return s;
}
