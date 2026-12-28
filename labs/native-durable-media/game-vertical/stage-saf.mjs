// Explicit laboratory-only system SAF entry via typed opaque selection, never URI to WebView.
function sub(s,a,b){if(s.split(a).length!==2)throw Error('SAF staging preimage: '+a.slice(0,65));return s.replace(a,b);}
export function stageSafActivity(s,largeCbr=false){
 s=sub(s,'private WebView web;',`private static final int PICK_SYNTHETIC=4817;
    private lab.bookhaven.logical.SelectedSourceBroker picker;
    private UUID pendingRequest;
    private WebView web;`);
 s=sub(s,'port=new GameStorageOwner(root,getAssets());',`picker=new lab.bookhaven.logical.SelectedSourceBroker(id->web.post(()->launchSyntheticPicker(id)),${largeCbr});
            port=new GameStorageOwner(root,getAssets(),name->{
                if(name.equals("legacy.txt")||name.equals("legacy.pdf"))return getAssets().open("fixtures/"+name);
                InputStream in=getContentResolver().openInputStream(SyntheticDocumentsProvider.uri(PACKAGE,name));
                if(in==null)throw new IOException("Missing synthetic document");return in;
            },picker);`);
 s=sub(s,'if(path.startsWith("/__native_book/")){','if(path.startsWith("/__native_book/")||path.startsWith("/__native_selected/")){');
 s=sub(s,'    @Override public void onDestroy(){',`    private void launchSyntheticPicker(UUID id){
        if(pendingRequest!=null||web==null||!channel.url().equals(web.getUrl())){picker.complete(id,null);return;}
        pendingRequest=id;
        android.content.Intent intent=new android.content.Intent(android.content.Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(android.content.Intent.CATEGORY_OPENABLE);intent.setType("*/*");intent.putExtra(android.content.Intent.EXTRA_LOCAL_ONLY,true);
        intent.putExtra(android.content.Intent.EXTRA_ALLOW_MULTIPLE,false);intent.putExtra(android.provider.DocumentsContract.EXTRA_INITIAL_URI,SyntheticDocumentsProvider.rootUri(PACKAGE));
        try{startActivityForResult(intent,PICK_SYNTHETIC);}catch(Exception failure){pendingRequest=null;picker.complete(id,null);}
    }
    @Override protected void onActivityResult(int request,int result,android.content.Intent data){
        super.onActivityResult(request,result,data);if(request!=PICK_SYNTHETIC||pendingRequest==null)return;
        UUID id=pendingRequest;pendingRequest=null;Uri uri=result==RESULT_OK&&data!=null&&data.getClipData()==null?data.getData():null;
        String name=SyntheticDocumentsProvider.exactName(PACKAGE,uri);
        if(name!=null)android.util.Log.i("BH_SAF","SELECTED_SYNTHETIC_"+name);else android.util.Log.i("BH_SAF","CANCELLED_OR_DENIED");
        picker.complete(id,name);
    }
    @Override public void onDestroy(){if(picker!=null)picker.close();pendingRequest=null;`);
 return s;
}
