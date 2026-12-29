package org.brick.bookhaven.r13;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import lab.bookhaven.transcript.CursorWitness;
import lab.bookhaven.transcript.TranscriptV2;
import static lab.bookhaven.transcript.TranscriptV2.*;

/** New opt-in fixture profile. All methods require caller's same SQLite transaction
 * and exact native owner proof. V2 remains the authoritative head/immutable pages.
 * V3 adds bounded indexed witnesses only, not a second authority. */
final class AndroidWitnessProjection {
    private static final String WITNESS="lab_transcript_v3_witness",PAGES="lab_transcript_v2_pages",KEY="entry_id=? AND incarnation=? AND source_id=?";
    final SQLiteDatabase db;
    private final Owner source;
    AndroidWitnessProjection(SQLiteDatabase db,Owner source){this.db=db;this.source=source;}
    private String[] key(Owner owner)throws IOException{
        if(!source.same(owner))throw new IOException("Witness owner changed");
        if(!db.inTransaction())throw new IOException("Witness transaction required");
        return new String[]{owner.entry.toString(),owner.incarnation.toString(),owner.source.toString()};
    }
    private String[] args(Owner owner,int ordinal)throws IOException{
        String[] k=key(owner);return new String[]{k[0],k[1],k[2],String.valueOf(ordinal)};
    }
    /** DDL must already have been installed from exact canonical schema in same transaction. */
    void backfill(Owner owner,TranscriptV2.Cursor current)throws IOException{
        key(owner);CursorWitness previous=null;int done=0;
        try(Cursor c=db.rawQuery("SELECT page,document,receipt,extraction,confidence,regions,narrable,chars,language,detected_language FROM "+PAGES+" WHERE "+KEY+" ORDER BY page",key(owner))){
            while(c.moveToNext()){
                int ordinal=c.getInt(0);if(current==null||ordinal!=done+1||ordinal>current.done)throw new IOException("Witness backfill chronology");
                Page page=decode(owner,ordinal,c,1);
                CursorWitness next=CursorWitness.create(owner,page,c.getString(9),previous);
                if(!next.receipt.equals(c.getString(2)))throw new IOException("Witness backfill old receipt");
                CursorWitness existing=load(owner,ordinal);
                if(existing==null)insert(owner,next);
                else if(!same(existing,next))throw new IOException("Witness backfill conflict");
                done=ordinal;previous=next;
            }
        }
        if(current==null?done!=0:done!=current.done||done>0&&!CursorWitness.same(previous.after,current))throw new IOException("Witness backfill head");
        try(Cursor c=db.rawQuery("SELECT count(*) FROM "+WITNESS+" WHERE "+KEY,key(owner))){if(!c.moveToFirst()||c.getInt(0)!=done)throw new IOException("Witness backfill count");}
    }
    private Page decode(Owner owner,int ordinal,Cursor c,int start)throws IOException{
        String raw=c.getString(start);
        if(raw.length()>MAX_RECORD_BYTES)throw new IOException("Witness document bound");
        Page p=TranscriptJsonAndroid.page(owner,ordinal,raw,raw.getBytes(StandardCharsets.UTF_8).length);
        Integer conf=c.isNull(start+3)?null:c.getInt(start+3);
        if(!p.extraction.name().equals(c.getString(start+2))||!Objects.equals(p.confidence,conf)||p.regions!=c.getInt(start+4)||(p.narrable?1:0)!=c.getInt(start+5)||p.length!=c.getInt(start+6)||!p.language.equals(c.getString(start+7)))throw new IOException("Witness old row projection");
        return p;
    }
    private void insert(Owner owner,CursorWitness w)throws IOException{
        String[] k=key(owner);TranscriptV2.Cursor c=w.after;
        db.execSQL("INSERT INTO "+WITNESS+" VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",new Object[]{k[0],k[1],k[2],c.done,c.textPages,c.chars,c.ocrPages,c.attempted,c.lowConfidence,c.unknownConfidence,c.language,c.detectedLanguage,c.status.name(),w.receipt,w.priorReceipt});
    }
    private boolean same(CursorWitness a,CursorWitness b){
        return a!=null&&b!=null&&CursorWitness.same(a.after,b.after)&&a.receipt.equals(b.receipt)&&a.priorReceipt.equals(b.priorReceipt);
    }
    CursorWitness load(Owner owner,int ordinal)throws IOException{
        if(ordinal<1||ordinal>owner.total)throw new IOException("Witness ordinal");
        try(Cursor c=db.rawQuery("SELECT text_pages,char_count,ocr_pages,ocr_attempted,ocr_low,ocr_unknown,language,detected_language,status,receipt,prior_receipt FROM "+WITNESS+" WHERE "+KEY+" AND page=?",args(owner,ordinal))){
            if(!c.moveToFirst())return null;
            int text=c.getInt(0);TranscriptV2.Cursor after=restore(owner,ordinal,text,ordinal-text,c.getInt(1),c.getInt(2),c.getInt(3),c.getInt(4),c.getInt(5),c.getString(6),c.getString(7),Status.valueOf(c.getString(8)));
            return CursorWitness.load(after,c.getString(9),c.getString(10));
        }
    }
    /** Exact indexed reads (current + predecessor, no prefix aggregate). */
    TranscriptV2.Cursor verify(Owner owner,Page page,String detected,String documentReceipt,TranscriptV2.Cursor latest)throws IOException{
        CursorWitness here=load(owner,page.page),previous=page.page==1?null:load(owner,page.page-1);
        if(here==null||!here.receipt.equals(documentReceipt))throw new IOException("Missing/changed witness");
        return CursorWitness.verify(owner,page,detected,previous,here,latest);
    }
    /** Revalidate latest canonical receipt and head before new append. */
    void verifyHead(Owner owner,TranscriptV2.Cursor head)throws IOException{
        key(owner);if(head==null||head.done==0)return;
        try(Cursor c=db.rawQuery("SELECT document,receipt,extraction,confidence,regions,narrable,chars,language,detected_language FROM "+PAGES+" WHERE "+KEY+" AND page=?",args(owner,head.done))){
            if(!c.moveToFirst())throw new IOException("Missing head page");
            Page p=decode(owner,head.done,c,0);
            verify(owner,p,c.getString(8),c.getString(1),head);
        }
    }
    TranscriptV2.Cursor prior(Owner owner,int ordinal,TranscriptV2.Cursor latest)throws IOException{
        if(ordinal==1)return initial(owner,"");
        try(Cursor c=db.rawQuery("SELECT document,receipt,extraction,confidence,regions,narrable,chars,language,detected_language FROM "+PAGES+" WHERE "+KEY+" AND page=?",args(owner,ordinal-1))){
            if(!c.moveToFirst())throw new IOException("Missing prior page");
            Page p=decode(owner,ordinal-1,c,0);
            return verify(owner,p,c.getString(8),c.getString(1),latest);
        }
    }
}
