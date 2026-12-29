package org.brick.bookhaven.r13;
import android.util.Log;
/** Exact enum mapping only; never echo throwables, URIs, IDs or record content. */
final class ReaderDiagnostic {
 static String op(String op){switch(op){case "libraryOpenSourceRange":return "OPEN";case "libraryComicIndexRead":return "INDEX_READ";case "libraryComicIndexWrite":return "INDEX_WRITE";case "libraryIssueSourceRange":return "RANGE";case "libraryCloseSourceRange":return "CLOSE";case "libraryCancelSourceRange":return "CANCEL";default:return null;}}
 static String code(Throwable e){for(int i=0;i<8&&e!=null;i++,e=e.getCause()){
  String m=e.getMessage();if(m==null)continue;
  switch(m){
   case "Stale source owner":case "Source owner denied":case "Source owner revoked":case "Stale comic index owner":return "OWNER_DENIED";
   case "Range source unavailable":case "Original range source required":return "SOURCE_UNAVAILABLE";
   case "Range source busy":return "SOURCE_BUSY";
   case "Content identity mismatch":case "Source digest":case "Source size":return "SOURCE_PROOF";
   case "No exact readable media":case "Missing file":case "Verified generation lease required":return "SOURCE_MEDIA";
   case "Range authority unavailable":return "AUTHORITY_UNAVAILABLE";
   case "Comic index unavailable":case "Exact comic index source":case "Comic index object":return "INDEX_DENIED";
   case "Unknown or expired range":case "Range expired":return "RANGE_EXPIRED";
   case "Range admission denied":case "Range window mismatch":case "Read range denied":case "Source range bound":case "Source range header":return "RANGE_DENIED";
   case "Range truncated":case "Source truncated":case "Range closed":case "Read owner revoked":return "RANGE_BODY";
   case "Lease close failed":return "CLOSE_FAILED";
  }
 }return "OTHER";}
 static void mark(String phase,String operation,String code){String label=op(operation);if(label==null)return;
  if(phase.equals("QUEUE")||phase.equals("EXEC")||phase.equals("ACK")||phase.equals("OWNER_OK")||phase.equals("OWNER_DENIED")||phase.equals("ERROR"))Log.i("BH_CBZ_READER","NATIVE "+phase+"_"+label+" "+code);
 }
}
