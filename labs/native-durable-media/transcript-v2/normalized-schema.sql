-- Opt-in additive synthetic schema. Never execute against user/production DB.
-- Existing lab_transcript_pages stays untouched. Adapter must validate typed
-- Java contract, SHA receipt and exact native owner/revision in the transaction.
CREATE TABLE IF NOT EXISTS lab_transcript_v2_heads (
 entry_id TEXT NOT NULL, incarnation TEXT NOT NULL, source_id TEXT NOT NULL,
 source_hash TEXT NOT NULL CHECK(typeof(source_hash)='text' AND length(source_hash)=64 AND source_hash NOT GLOB '*[^0-9a-f]*'),
 source_bytes INTEGER NOT NULL CHECK(typeof(source_bytes)='integer' AND source_bytes BETWEEN 1 AND 4194304),
 source_pages INTEGER NOT NULL CHECK(typeof(source_pages)='integer' AND source_pages BETWEEN 1 AND 1200),
 done INTEGER NOT NULL DEFAULT 0 CHECK(typeof(done)='integer' AND done BETWEEN 0 AND source_pages),
 text_pages INTEGER NOT NULL DEFAULT 0 CHECK(typeof(text_pages)='integer' AND text_pages BETWEEN 0 AND done),
 char_count INTEGER NOT NULL DEFAULT 0 CHECK(typeof(char_count)='integer' AND char_count BETWEEN 0 AND done*16000),
 ocr_pages INTEGER NOT NULL DEFAULT 0 CHECK(typeof(ocr_pages)='integer' AND ocr_pages BETWEEN 0 AND done),
 ocr_attempted INTEGER NOT NULL DEFAULT 0 CHECK(typeof(ocr_attempted)='integer' AND ocr_attempted BETWEEN ocr_pages AND done),
 ocr_low INTEGER NOT NULL DEFAULT 0 CHECK(typeof(ocr_low)='integer' AND ocr_low BETWEEN 0 AND ocr_pages),
 ocr_unknown INTEGER NOT NULL DEFAULT 0 CHECK(typeof(ocr_unknown)='integer' AND ocr_unknown BETWEEN 0 AND ocr_pages-ocr_low),
 language TEXT NOT NULL CHECK(typeof(language)='text' AND length(language)<=35),
 detected_language TEXT NOT NULL DEFAULT '' CHECK(typeof(detected_language)='text' AND length(detected_language)<=35 AND (detected_language='' OR detected_language=language)),
 status TEXT NOT NULL DEFAULT 'PREPARING' CHECK(status=CASE WHEN done<source_pages THEN 'PREPARING' WHEN text_pages>0 THEN 'READY' ELSE 'NO_TEXT' END),
 PRIMARY KEY(entry_id,incarnation,source_id)
);
CREATE TABLE IF NOT EXISTS lab_transcript_v2_pages (
 entry_id TEXT NOT NULL, incarnation TEXT NOT NULL, source_id TEXT NOT NULL,
 page INTEGER NOT NULL CHECK(typeof(page)='integer' AND page BETWEEN 1 AND 1200),
 extraction TEXT NOT NULL CHECK(extraction IN ('NATIVE','OCR','EMPTY')),
 confidence INTEGER CHECK(confidence IS NULL OR (typeof(confidence)='integer' AND confidence BETWEEN 0 AND 100)),
 regions INTEGER NOT NULL CHECK(typeof(regions)='integer' AND ((extraction='NATIVE' AND regions=0 AND confidence IS NULL) OR (extraction='OCR' AND regions BETWEEN 1 AND 2) OR (extraction='EMPTY' AND regions BETWEEN 0 AND 2 AND confidence IS NULL))),
 narrable INTEGER NOT NULL CHECK(typeof(narrable)='integer' AND narrable IN (0,1)),
 chars INTEGER NOT NULL CHECK(typeof(chars)='integer' AND chars BETWEEN 0 AND 16000),
 language TEXT NOT NULL CHECK(typeof(language)='text' AND length(language)<=35),
 detected_language TEXT NOT NULL CHECK(typeof(detected_language)='text' AND length(detected_language)<=35 AND (detected_language='' OR detected_language=language)),
 document TEXT NOT NULL CHECK(typeof(document)='text' AND length(CAST(document AS BLOB)) BETWEEN 1 AND 16384),
 receipt TEXT NOT NULL CHECK(typeof(receipt)='text' AND length(receipt)=64 AND receipt NOT GLOB '*[^0-9a-f]*'),
 PRIMARY KEY(entry_id,incarnation,source_id,page),
 FOREIGN KEY(entry_id,incarnation,source_id) REFERENCES lab_transcript_v2_heads(entry_id,incarnation,source_id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS lab_transcript_v2_text_pages ON lab_transcript_v2_pages(entry_id,incarnation,source_id,narrable,page);
CREATE INDEX IF NOT EXISTS lab_transcript_v2_ocr_pages ON lab_transcript_v2_pages(entry_id,incarnation,source_id,extraction,page);
-- A head is born at zero; replacing an existing owner is prohibited.
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_head_initial
 BEFORE INSERT ON lab_transcript_v2_heads
 WHEN NEW.done!=0 OR NEW.text_pages!=0 OR NEW.char_count!=0 OR NEW.ocr_pages!=0 OR NEW.ocr_attempted!=0 OR NEW.ocr_low!=0 OR NEW.ocr_unknown!=0 OR NEW.detected_language!='' OR EXISTS (
  SELECT 1 FROM lab_transcript_v2_heads h WHERE h.entry_id=NEW.entry_id AND h.incarnation=NEW.incarnation AND h.source_id=NEW.source_id)
 BEGIN SELECT RAISE(ABORT,'transcript head must start empty'); END;
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_head_no_delete
 BEFORE DELETE ON lab_transcript_v2_heads
 BEGIN SELECT RAISE(ABORT,'transcript head retained'); END;
-- Identity is immutable even when advancing the cursor.
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_owner_immutable
 BEFORE UPDATE OF entry_id,incarnation,source_id,source_hash,source_bytes,source_pages ON lab_transcript_v2_heads
 BEGIN SELECT RAISE(ABORT,'immutable transcript owner'); END;
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_append_only
 BEFORE UPDATE ON lab_transcript_v2_pages
 BEGIN SELECT RAISE(ABORT,'immutable transcript page'); END;
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_page_no_delete
 BEFORE DELETE ON lab_transcript_v2_pages
 BEGIN SELECT RAISE(ABORT,'transcript page retained'); END;
-- Prevent direct replacement of an admitted page even if INSERT OR REPLACE
-- could otherwise suppress a trigger with recursive_triggers disabled.
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_seq
 BEFORE INSERT ON lab_transcript_v2_pages
 WHEN NOT EXISTS (SELECT 1 FROM lab_transcript_v2_heads h
     WHERE h.entry_id=NEW.entry_id AND h.incarnation=NEW.incarnation AND h.source_id=NEW.source_id
       AND h.status='PREPARING' AND NEW.page=h.done+1 AND NEW.page<=h.source_pages
       AND (h.detected_language='' OR h.detected_language=NEW.detected_language))
 BEGIN SELECT RAISE(ABORT,'stale or out-of-sequence transcript page'); END;
-- No caller can replace the durable cursor independently of the append.
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_cursor_proof
 BEFORE UPDATE OF done,text_pages,char_count,ocr_pages,ocr_attempted,ocr_low,ocr_unknown,language,detected_language,status ON lab_transcript_v2_heads
 WHEN NOT EXISTS (SELECT 1 FROM lab_transcript_v2_pages p
   WHERE p.entry_id=OLD.entry_id AND p.incarnation=OLD.incarnation AND p.source_id=OLD.source_id
     AND OLD.status='PREPARING' AND p.page=OLD.done+1 AND NEW.done=p.page
     AND NEW.text_pages=OLD.text_pages+p.narrable AND NEW.char_count=OLD.char_count+p.chars
     AND NEW.ocr_pages=OLD.ocr_pages+(p.extraction='OCR')
     AND NEW.ocr_attempted=OLD.ocr_attempted+(p.extraction!='NATIVE')
     AND NEW.ocr_low=OLD.ocr_low+CASE WHEN p.extraction='OCR' AND p.confidence<75 THEN 1 ELSE 0 END
     AND NEW.ocr_unknown=OLD.ocr_unknown+CASE WHEN p.extraction='OCR' AND p.confidence IS NULL THEN 1 ELSE 0 END
     AND NEW.language=p.language AND NEW.detected_language=p.detected_language
     AND NEW.status=CASE WHEN p.page<OLD.source_pages THEN 'PREPARING' WHEN OLD.text_pages+p.narrable>0 THEN 'READY' ELSE 'NO_TEXT' END)
 BEGIN SELECT RAISE(ABORT,'cursor requires exact next page'); END;
-- Compute the authoritative checkpoint atomically in the same SQLite statement.
CREATE TRIGGER IF NOT EXISTS lab_transcript_v2_advance
 AFTER INSERT ON lab_transcript_v2_pages
 BEGIN
 UPDATE lab_transcript_v2_heads SET
   done=NEW.page,
   text_pages=text_pages+NEW.narrable,
   char_count=char_count+NEW.chars,
   ocr_pages=ocr_pages+(NEW.extraction='OCR'),
   ocr_attempted=ocr_attempted+(NEW.extraction!='NATIVE'),
   ocr_low=ocr_low+CASE WHEN NEW.extraction='OCR' AND NEW.confidence<75 THEN 1 ELSE 0 END,
   ocr_unknown=ocr_unknown+CASE WHEN NEW.extraction='OCR' AND NEW.confidence IS NULL THEN 1 ELSE 0 END,
   language=NEW.language,
   detected_language=NEW.detected_language,
   status=CASE WHEN NEW.page<source_pages THEN 'PREPARING' WHEN text_pages+NEW.narrable>0 THEN 'READY' ELSE 'NO_TEXT' END
 WHERE entry_id=NEW.entry_id AND incarnation=NEW.incarnation AND source_id=NEW.source_id;
 END;
