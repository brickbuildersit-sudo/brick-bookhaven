package org.brick.bookhaven.r13;
import android.content.Intent;
public final class BookDocumentPickerTest {
 static void check(boolean pass,String reason){if(!pass)throw new AssertionError(reason);}
 public static void main(String[] args){
  for(boolean multi:new boolean[]{false,true}){
   Intent i=BookDocumentPicker.create(multi);
   check(i.action.equals(Intent.ACTION_OPEN_DOCUMENT),"SAF open document");
   check(i.categories.contains(Intent.CATEGORY_OPENABLE),"openable content");
   check("*/*".equals(i.type),"all provider MIME types visible including application/octet-stream");
   check(!i.extras.containsKey(Intent.EXTRA_MIME_TYPES),"no restrictive MIME extra");
   check(i.flags==Intent.FLAG_GRANT_READ_URI_PERMISSION,"read-only URI grant");
   check(i.extras.size()==(multi?1:0),"no other extras");
   check(!multi||Boolean.TRUE.equals(i.extras.get(Intent.EXTRA_ALLOW_MULTIPLE)),"multiple selection retained");
  }
  System.out.println("PASS exact BookDocumentPicker source: SAF action, openable, wildcard, no MIME restriction, read-only grant, single/multiple. Android Intent test double; actual DocumentsUI NOT_RUN.");
 }
}
