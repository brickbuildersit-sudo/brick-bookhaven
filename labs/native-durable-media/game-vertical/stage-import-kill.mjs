// Synthetic APK only: hold exactly one unresumed TXT reservation and one PDF
// committed response so the host can force-stop the matching process at a real operation boundary.
function sub(s,a,b){if(s.split(a).length!==2)throw Error('Kill phase preimage');return s.replace(a,b);}
export function stageImportKill(source){
 let s=sub(source,'            repo.begin(rev,op,b);','            repo.begin(rev,op,b);\n            if("new.txt".equals(f.name))labPause("PREPARED_TXT");');
 s=sub(s,'try{if(!blobs.verify(ref))repo.ingest(rev+1,op,ref.id,token);ingestDerived(rev+1,op,b,f,token);repo.commit(rev+1,op);}', 'try{if(!blobs.verify(ref))repo.ingest(rev+1,op,ref.id,token);if(DERIVED_COVER&&!resume&&"new.cbz".equals(f.name))labPause("SOURCE_BEFORE_COVER");ingestDerived(rev+1,op,b,f,token);repo.commit(rev+1,op);if(!resume&&"new.pdf".equals(f.name))labPause("COMMITTED_PDF");if(!resume&&"new.epub".equals(f.name))labPause("COMMITTED_EPUB");if(!resume&&"new.cbz".equals(f.name))labPause("COMMITTED_CBZ");if(!resume&&"small4.cbr".equals(f.name))labPause("COMMITTED_CBR4");if(!resume&&"small5.cbr".equals(f.name))labPause("COMMITTED_CBR5");}');
 return sub(s,'    public synchronized Object invoke(',`    private static void labPause(String phase)throws IOException{
        android.util.Log.i("BH_IMPORT_KILL","READY_"+phase);
        try{Thread.sleep(90000L);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("Lab paused",e);}
        throw new IOException("Laboratory phase timeout");
    }
    public synchronized Object invoke(`);
}
