package org.brick.qacbrfixture;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Binder;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.DocumentsContract.Root;
import android.provider.DocumentsProvider;
import android.util.Log;
import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.security.MessageDigest;
import java.util.Locale;

/** Hosted synthetic test only. No file-system paths accepted from callers. */
public final class FixtureProvider extends DocumentsProvider {
    private static final String AUTHORITY="org.brick.qacbrfixture.documents";
    private static final String CALLER="org.brick.bookhaven.refactorcandidate";
    private static final String TAG="BH_QA_DOCUMENTS";
    private static final String ROOT="qa-root", DIR="qa-directory", ITEM="qa-rar4";
    private static final String NAME="g12-h2-provider-rar4.cbr", MIME="application/octet-stream";
    private static final String PIN="ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26";
    private static final int SIZE=850;
    private static final String[] ROOT_COLUMNS={Root.COLUMN_ROOT_ID,Root.COLUMN_DOCUMENT_ID,
        Root.COLUMN_TITLE,Root.COLUMN_FLAGS,Root.COLUMN_MIME_TYPES,Root.COLUMN_ICON,Root.COLUMN_AVAILABLE_BYTES};
    private static final String[] DOC_COLUMNS={Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,
        Document.COLUMN_MIME_TYPE,Document.COLUMN_FLAGS,Document.COLUMN_SIZE,Document.COLUMN_LAST_MODIFIED};
    private File fixture;
    private boolean valid;

    private static String digest(byte[] raw)throws Exception{
        StringBuilder hex=new StringBuilder(64);
        for(byte b:MessageDigest.getInstance("SHA-256").digest(raw))hex.append(String.format(Locale.ROOT,"%02x",b&255));
        return hex.toString();
    }
    private static boolean exact(byte[] raw)throws Exception{return raw.length==SIZE&&PIN.equals(digest(raw));}
    @Override public boolean onCreate(){
        try(InputStream in=getContext().getAssets().open("fixture.cbr")){
            byte[] raw=new byte[SIZE];int count=0;
            while(count<SIZE){int n=in.read(raw,count,SIZE-count);if(n<=0)return false;count+=n;}
            if(in.read()!=-1||!exact(raw))return false;
            fixture=new File(getContext().getFilesDir(),"qa-rar4");
            if(!fixture.exists()){
                if(!fixture.createNewFile())return false;
                try(FileOutputStream out=new FileOutputStream(fixture)){out.write(raw);out.getFD().sync();}
            }
            valid=fixtureValid();return valid;
        }catch(Exception denied){return false;}
    }
    private boolean fixtureValid(){
        try{return fixture!=null&&Files.isRegularFile(fixture.toPath(),LinkOption.NOFOLLOW_LINKS)
            &&Files.size(fixture.toPath())==SIZE&&exact(Files.readAllBytes(fixture.toPath()));}
        catch(Exception denied){return false;}
    }
    private void require(boolean ok)throws FileNotFoundException{if(!valid||!ok)throw new FileNotFoundException("Synthetic fixture unavailable");}
    @Override public Cursor queryRoots(String[] projection)throws FileNotFoundException{
        require(true);MatrixCursor c=new MatrixCursor(projection==null?ROOT_COLUMNS:projection);
        MatrixCursor.RowBuilder row=c.newRow();
        row.add(Root.COLUMN_ROOT_ID,ROOT).add(Root.COLUMN_DOCUMENT_ID,DIR).add(Root.COLUMN_TITLE,"Bookhaven QA fixture")
            .add(Root.COLUMN_FLAGS,Root.FLAG_LOCAL_ONLY|Root.FLAG_SUPPORTS_RECENTS).add(Root.COLUMN_MIME_TYPES,MIME)
            .add(Root.COLUMN_ICON,android.R.drawable.ic_menu_save).add(Root.COLUMN_AVAILABLE_BYTES,0L);
        return c;
    }
    private Cursor doc(String id,String[] projection)throws FileNotFoundException{
        require(DIR.equals(id)||ITEM.equals(id));boolean file=ITEM.equals(id);
        MatrixCursor c=new MatrixCursor(projection==null?DOC_COLUMNS:projection);MatrixCursor.RowBuilder row=c.newRow();
        row.add(Document.COLUMN_DOCUMENT_ID,id).add(Document.COLUMN_DISPLAY_NAME,file?NAME:"Bookhaven QA fixture")
            .add(Document.COLUMN_MIME_TYPE,file?MIME:Document.MIME_TYPE_DIR).add(Document.COLUMN_FLAGS,0)
            .add(Document.COLUMN_SIZE,file?SIZE:0).add(Document.COLUMN_LAST_MODIFIED,System.currentTimeMillis());
        return c;
    }
    @Override public Cursor queryDocument(String id,String[] projection)throws FileNotFoundException{return doc(id,projection);}
    @Override public Cursor queryChildDocuments(String parent,String[] projection,String sort)throws FileNotFoundException{
        require(DIR.equals(parent));return doc(ITEM,projection);
    }
    @Override public Cursor queryRecentDocuments(String root,String[] projection)throws FileNotFoundException{
        require(ROOT.equals(root)&&fixtureValid());
        String caller=getCallingPackage();
        if(!"com.google.android.documentsui".equals(caller)&&!"com.android.documentsui".equals(caller))
            throw new FileNotFoundException("Synthetic recent caller denied");
        Log.i(TAG,"RECENTS_READY bytes="+SIZE+" sha="+PIN);
        return doc(ITEM,projection);
    }
    @Override public ParcelFileDescriptor openDocument(String id,String mode,CancellationSignal signal)throws FileNotFoundException{
        require(ITEM.equals(id)&&"r".equals(mode)&&fixtureValid());
        if(signal!=null)signal.throwIfCanceled();
        int uid=Binder.getCallingUid(),pid=Binder.getCallingPid();
        Uri document=DocumentsContract.buildDocumentUri(AUTHORITY,ITEM);
        if(!CALLER.equals(getCallingPackage())||uid<10000||uid==android.os.Process.myUid()||pid<=0
            ||getContext().checkUriPermission(document,pid,uid,Intent.FLAG_GRANT_READ_URI_PERMISSION)!=PackageManager.PERMISSION_GRANTED)
            throw new SecurityException("Synthetic explicit URI grant required");
        ParcelFileDescriptor fd=ParcelFileDescriptor.open(fixture,ParcelFileDescriptor.MODE_READ_ONLY);
        Log.i(TAG,"READ_GRANTED uid="+uid+" pid="+pid+" bytes="+SIZE+" sha="+PIN);
        return fd;
    }
}
