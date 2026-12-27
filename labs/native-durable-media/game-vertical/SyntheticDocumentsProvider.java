package org.brick.bookhaven.r13;

import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.DocumentsProvider;
import java.io.*;
import java.util.Arrays;

/** Test-only DocumentsProvider. No filesystem, storage permission, or arbitrary document IDs. */
public final class SyntheticDocumentsProvider extends DocumentsProvider {
    private static final String ROOT="bookhaven-synthetic", ROOT_ID="root";
    private static final String[] FILES={"new.txt","new.pdf"};
    private static final String[] ROOTS={DocumentsContract.Root.COLUMN_ROOT_ID,DocumentsContract.Root.COLUMN_DOCUMENT_ID,DocumentsContract.Root.COLUMN_TITLE,DocumentsContract.Root.COLUMN_FLAGS};
    private static final String[] DOCS={DocumentsContract.Document.COLUMN_DOCUMENT_ID,DocumentsContract.Document.COLUMN_DISPLAY_NAME,DocumentsContract.Document.COLUMN_MIME_TYPE,DocumentsContract.Document.COLUMN_FLAGS,DocumentsContract.Document.COLUMN_SIZE};
    @Override public boolean onCreate(){return true;}
    static Uri uri(String packageName,String name){if(!known(name))throw new IllegalArgumentException("Synthetic fixture only");return DocumentsContract.buildDocumentUri(packageName+".synthetic",name);}
    static String exactName(String packageName,Uri selected){if(selected!=null)for(String f:FILES)if(uri(packageName,f).equals(selected))return f;return null;}
    static Uri rootUri(String packageName){return DocumentsContract.buildRootUri(packageName+".synthetic",ROOT);}
    private static boolean known(String name){return Arrays.asList(FILES).contains(name);}
    @Override public Cursor queryRoots(String[] projection){MatrixCursor cursor=new MatrixCursor(projection==null?ROOTS:projection);MatrixCursor.RowBuilder row=cursor.newRow();row.add(DocumentsContract.Root.COLUMN_ROOT_ID,ROOT).add(DocumentsContract.Root.COLUMN_DOCUMENT_ID,ROOT_ID).add(DocumentsContract.Root.COLUMN_TITLE,"BookHaven QA Synthetic").add(DocumentsContract.Root.COLUMN_FLAGS,DocumentsContract.Root.FLAG_LOCAL_ONLY);return cursor;}
    @Override public Cursor queryDocument(String id,String[] projection)throws FileNotFoundException{MatrixCursor cursor=new MatrixCursor(projection==null?DOCS:projection);add(cursor,id);return cursor;}
    @Override public Cursor queryChildDocuments(String parent,String[] projection,String sort)throws FileNotFoundException{if(!ROOT_ID.equals(parent))throw new FileNotFoundException("Unknown synthetic parent");MatrixCursor cursor=new MatrixCursor(projection==null?DOCS:projection);for(String f:FILES)add(cursor,f);return cursor;}
    private void add(MatrixCursor cursor,String id)throws FileNotFoundException{
        boolean root=ROOT_ID.equals(id);if(!root&&!known(id))throw new FileNotFoundException("Unknown synthetic fixture");
        MatrixCursor.RowBuilder row=cursor.newRow();row.add(DocumentsContract.Document.COLUMN_DOCUMENT_ID,id).add(DocumentsContract.Document.COLUMN_DISPLAY_NAME,root?"BookHaven QA Synthetic":id).add(DocumentsContract.Document.COLUMN_MIME_TYPE,root?DocumentsContract.Document.MIME_TYPE_DIR:id.endsWith(".pdf")?"application/pdf":id.endsWith(".epub")?"application/epub+zip":id.endsWith(".cbz")?"application/vnd.comicbook+zip":id.endsWith(".cbr")?"application/vnd.comicbook-rar":"text/plain").add(DocumentsContract.Document.COLUMN_FLAGS,0);
        if(!root)try(InputStream in=getContext().getAssets().open("fixtures/"+id)){byte[] buffer=new byte[65536];long size=0;int n;while((n=in.read(buffer))!=-1){if(n<=0||n>4194304-size)throw new IOException("Fixture size");size+=n;}row.add(DocumentsContract.Document.COLUMN_SIZE,size);}catch(IOException e){throw new FileNotFoundException("Synthetic fixture unavailable");}
    }
    @Override public ParcelFileDescriptor openDocument(String id,String mode,CancellationSignal signal)throws FileNotFoundException{
        if(!known(id)||!"r".equals(mode))throw new FileNotFoundException("Read-only synthetic fixture");
        // Chromium File API requires a finite stat size. Spool only our bounded immutable fixture to a seekable read-only descriptor.
        File spool=null;
        try{
            spool=File.createTempFile("bh-synthetic-",".tmp",getContext().getCacheDir());
            try(InputStream in=getContext().getAssets().open("fixtures/"+id);FileOutputStream out=new FileOutputStream(spool)){
                byte[] buf=new byte[65536];long total=0;int n;
                while((n=in.read(buf))!=-1){if(signal!=null)signal.throwIfCanceled();if(n==0||n>4194304-total)throw new IOException("Fixture bound");out.write(buf,0,n);total+=n;}
                if(total==0)throw new IOException("Empty fixture");out.getFD().sync();
            }
            ParcelFileDescriptor result=ParcelFileDescriptor.open(spool,ParcelFileDescriptor.MODE_READ_ONLY);
            if(!spool.delete()){result.close();throw new IOException("Temporary fixture cleanup failed");}
            return result;
        }catch(Exception failure){throw new FileNotFoundException("Cannot open bounded synthetic descriptor");}
        finally{if(spool!=null&&spool.exists())spool.delete();}
    }
}
