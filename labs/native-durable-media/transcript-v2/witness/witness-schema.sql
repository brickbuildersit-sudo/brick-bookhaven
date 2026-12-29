-- Additive opt-in synthetic profile only. Install+backfill inside one transaction.
-- V2 headers/pages are untouched. V3 witness is small constant-size per ordinal.
CREATE TABLE IF NOT EXISTS lab_transcript_v3_witness (
 entry_id TEXT NOT NULL, incarnation TEXT NOT NULL, source_id TEXT NOT NULL,
 page INTEGER NOT NULL CHECK(typeof(page)='integer' AND page BETWEEN 1 AND 1200),
 text_pages INTEGER NOT NULL CHECK(typeof(text_pages)='integer' AND text_pages BETWEEN 0 AND page),
 char_count INTEGER NOT NULL CHECK(typeof(char_count)='integer' AND char_count BETWEEN 0 AND page*16000),
 ocr_pages INTEGER NOT NULL CHECK(typeof(ocr_pages)='integer' AND ocr_pages BETWEEN 0 AND page),
 ocr_attempted INTEGER NOT NULL CHECK(typeof(ocr_attempted)='integer' AND ocr_attempted BETWEEN ocr_pages AND page),
 ocr_low INTEGER NOT NULL CHECK(typeof(ocr_low)='integer' AND ocr_low BETWEEN 0 AND ocr_pages),
 ocr_unknown INTEGER NOT NULL CHECK(typeof(ocr_unknown)='integer' AND ocr_unknown BETWEEN 0 AND ocr_pages-ocr_low),
 language TEXT NOT NULL CHECK(typeof(language)='text' AND length(language)<=35),
 detected_language TEXT NOT NULL CHECK(typeof(detected_language)='text' AND length(detected_language)<=35 AND (detected_language='' OR detected_language=language)),
 status TEXT NOT NULL CHECK(status IN ('PREPARING','READY','NO_TEXT')),
 receipt TEXT NOT NULL CHECK(typeof(receipt)='text' AND length(receipt)=64 AND receipt NOT GLOB '*[^0-9a-f]*'),
 prior_receipt TEXT NOT NULL CHECK(typeof(prior_receipt)='text' AND ((page=1 AND prior_receipt='') OR (page>1 AND length(prior_receipt)=64 AND prior_receipt NOT GLOB '*[^0-9a-f]*'))),
 PRIMARY KEY(entry_id,incarnation,source_id,page),
 FOREIGN KEY(entry_id,incarnation,source_id,page) REFERENCES lab_transcript_v2_pages(entry_id,incarnation,source_id,page) ON DELETE RESTRICT
);
CREATE TRIGGER IF NOT EXISTS lab_transcript_v3_witness_immutable
 BEFORE UPDATE ON lab_transcript_v3_witness
 BEGIN SELECT RAISE(ABORT,'immutable transcript witness'); END;
CREATE TRIGGER IF NOT EXISTS lab_transcript_v3_witness_retained
 BEFORE DELETE ON lab_transcript_v3_witness
 BEGIN SELECT RAISE(ABORT,'retained transcript witness'); END;
-- Exact projected receipt/flags, immutable predecessor and fixed-size computed
-- cursor. This guard also prevents INSERT OR REPLACE from replacing a witness.
-- Java must verify canonical receipt/digest from actual document before insert.
CREATE TRIGGER IF NOT EXISTS lab_transcript_v3_witness_proof
 BEFORE INSERT ON lab_transcript_v3_witness
 WHEN EXISTS(SELECT 1 FROM lab_transcript_v3_witness w
   WHERE w.entry_id=NEW.entry_id AND w.incarnation=NEW.incarnation AND w.source_id=NEW.source_id AND w.page=NEW.page)
 OR NOT EXISTS(
   SELECT 1 FROM lab_transcript_v2_pages p JOIN lab_transcript_v2_heads h
     ON h.entry_id=p.entry_id AND h.incarnation=p.incarnation AND h.source_id=p.source_id
   LEFT JOIN lab_transcript_v3_witness prev ON prev.entry_id=p.entry_id AND prev.incarnation=p.incarnation AND prev.source_id=p.source_id AND prev.page=p.page-1
   WHERE p.entry_id=NEW.entry_id AND p.incarnation=NEW.incarnation AND p.source_id=NEW.source_id AND p.page=NEW.page
     AND p.page<=h.done AND p.receipt=NEW.receipt
     AND ((p.page=1 AND prev.page IS NULL AND NEW.prior_receipt='') OR (p.page>1 AND prev.page=p.page-1 AND NEW.prior_receipt=prev.receipt AND prev.status='PREPARING'))
     AND NEW.text_pages=COALESCE(prev.text_pages,0)+p.narrable AND NEW.char_count=COALESCE(prev.char_count,0)+p.chars
     AND NEW.ocr_pages=COALESCE(prev.ocr_pages,0)+(p.extraction='OCR')
     AND NEW.ocr_attempted=COALESCE(prev.ocr_attempted,0)+(p.extraction!='NATIVE')
     AND NEW.ocr_low=COALESCE(prev.ocr_low,0)+CASE WHEN p.extraction='OCR' AND p.confidence<75 THEN 1 ELSE 0 END
     AND NEW.ocr_unknown=COALESCE(prev.ocr_unknown,0)+CASE WHEN p.extraction='OCR' AND p.confidence IS NULL THEN 1 ELSE 0 END
     AND NEW.language=p.language AND NEW.detected_language=p.detected_language
     AND (COALESCE(prev.detected_language,'')='' OR prev.detected_language=NEW.detected_language)
     AND NEW.status=CASE WHEN p.page<h.source_pages THEN 'PREPARING' WHEN NEW.text_pages>0 THEN 'READY' ELSE 'NO_TEXT' END
 )
 BEGIN SELECT RAISE(ABORT,'transcript witness requires exact projected page and predecessor'); END;
-- Nested trigger on V2's validated head update, not another unordered AFTER
-- INSERT trigger on page. This executes in the same atomic statement/transaction.
CREATE TRIGGER IF NOT EXISTS lab_transcript_v3_capture
 AFTER UPDATE OF done ON lab_transcript_v2_heads
 WHEN NEW.done=OLD.done+1
 BEGIN
 INSERT INTO lab_transcript_v3_witness
 SELECT NEW.entry_id,NEW.incarnation,NEW.source_id,NEW.done,NEW.text_pages,NEW.char_count,
    NEW.ocr_pages,NEW.ocr_attempted,NEW.ocr_low,NEW.ocr_unknown,NEW.language,NEW.detected_language,NEW.status,
    p.receipt,CASE WHEN NEW.done=1 THEN '' ELSE prev.receipt END
 FROM lab_transcript_v2_pages p LEFT JOIN lab_transcript_v3_witness prev
   ON prev.entry_id=p.entry_id AND prev.incarnation=p.incarnation AND prev.source_id=p.source_id AND prev.page=p.page-1
 WHERE p.entry_id=NEW.entry_id AND p.incarnation=NEW.incarnation AND p.source_id=NEW.source_id AND p.page=NEW.done;
 SELECT RAISE(ABORT,'transcript witness capture missing') WHERE NOT EXISTS(SELECT 1 FROM lab_transcript_v3_witness w
   WHERE w.entry_id=NEW.entry_id AND w.incarnation=NEW.incarnation AND w.source_id=NEW.source_id AND w.page=NEW.done);
 END;
