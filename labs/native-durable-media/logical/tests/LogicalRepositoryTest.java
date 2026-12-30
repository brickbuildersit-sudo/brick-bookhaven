package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.nio.charset.StandardCharsets;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

public final class LogicalRepositoryTest {
    static void check(boolean x,String m){if(!x)throw new AssertionError(m);}
    interface Call{void call()throws Exception;}
    static void rejects(Call c)throws Exception{boolean rejected=false;try{c.call();}catch(IOException|IllegalArgumentException e){rejected=true;}check(rejected,"Expected rejection");}
    static final class StoreFixture implements RestoreStore{
        byte[] bytes;boolean fault,afterCommit,advanceAfterReceipt;final Map<UUID,Receipt> receipts=new HashMap<>();final Map<UUID,RestoreRecord> restores=new HashMap<>();
        StoreFixture()throws IOException{bytes=Codec.encode(State.empty());}
        public synchronized State read()throws IOException{return Codec.decode(bytes);}
        public synchronized void compareAndSet(long rev,State next)throws IOException{if(fault||read().revision!=rev)throw new IOException("CAS refused");bytes=Codec.encode(next);}
        public synchronized Receipt receipt(UUID op){return receipts.get(op);}
        public synchronized void compareAndSetReceipt(long rev,State next,Receipt receipt)throws IOException{
            if(receipts.containsKey(receipt.op))throw new IOException("Operation collision");
            compareAndSet(rev,next);receipts.put(receipt.op,receipt);
            if(advanceAfterReceipt)compareAndSet(next.revision,next.next(next.mode,next.exportDigest,next.books,next.pending));
            if(afterCommit)throw new IOException("Lost ACK");
        }
        public synchronized RestoreRecord restore(UUID op){return restores.get(op);}
        public synchronized RestoreRecord restorationForRemoval(UUID removal){for(RestoreRecord r:restores.values())if(r.removal.equals(removal))return r;return null;}
        public synchronized RestoreRecord pendingRestore(){for(RestoreRecord r:restores.values())if(!r.done)return r;return null;}
        public synchronized void compareAndSetRestore(long rev,State next,RestoreRecord r)throws IOException{
            RestoreRecord prior=restore(r.op);if(r.done?(prior==null||prior.done||!prior.same(r)):(prior!=null||restorationForRemoval(r.removal)!=null))throw new IOException("Restore collision");
            compareAndSet(rev,next);restores.put(r.op,r);if(afterCommit)throw new IOException("Restore lost ACK");
        }
    }
    static final class BlobFixture implements Blobs{
        final Map<UUID,byte[]> data=new HashMap<>();
        long hashCalls,hashBytes;
        void resetCounters(){hashCalls=hashBytes=0;}
        public boolean verify(Ref r)throws IOException{byte[] b=data.get(r.id);if(b==null||b.length!=r.size)return false;hashCalls++;hashBytes+=b.length;return sha256(b).equals(r.sha);}
        public void ingest(Ref r,MediaLab.Source s)throws IOException{
            byte[] b;try(InputStream in=s.open()){ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[16];int n;while((n=in.read(buf))!=-1){out.write(buf,0,n);if(out.size()>r.size)throw new IOException("Bound");}b=out.toByteArray();}
            if(b.length!=r.size||!sha256(b).equals(r.sha))throw new IOException("Bad bytes");
            if(data.containsKey(r.id)&&!verify(r))throw new IOException("Repair required");data.put(r.id,b);
        }
        public void repair(Ref r,MediaLab.Source s)throws IOException{ingest(r,s);}
        public InputStream range(Ref r,long start,long length)throws IOException{if(!verify(r))throw new IOException("Missing");return new ByteArrayInputStream(data.get(r.id),(int)start,(int)length);}
    }
    static final class Broker implements Sources{
        final Map<UUID,Object[]> issued=new HashMap<>();
        UUID issue(UUID op,UUID media,byte[] bytes){UUID token=UUID.randomUUID();issued.put(token,new Object[]{op,media,bytes});return token;}
        public MediaLab.Source consume(UUID token,UUID op,UUID media)throws IOException{Object[] grant=issued.remove(token);if(grant==null||!op.equals(grant[0])||!media.equals(grant[1]))throw new IOException("Invalid source token");return ()->new ByteArrayInputStream((byte[])grant[2]);}
    }
    static byte[] bytes(String s){return s.getBytes(StandardCharsets.UTF_8);}
    static Ref ref(String kind,byte[] b)throws IOException{return new Ref(UUID.randomUUID(),sha256(b),kind,b.length);}
    static Book book(String title,Ref source,Ref cover,int page){
        Map<String,Ref> refs=new HashMap<>();refs.put("source",source);if(cover!=null)refs.put("coverFront",cover);
        return new Book(UUID.randomUUID(),UUID.randomUUID(),title,source.kind,Arrays.asList("Drive-A","Drive-Legacy"),Arrays.asList("Comics","Volume"),page,"{\"anchor\":\"b7\",\"notes\":[\"Note original\"],\"marks\":[17]}","{\"collectionPathOverride\":[\"A\"],\"progressIdentity\":\"old\"}",refs);
    }
    static final String NAV=UUID.randomUUID().toString();
    static int serial=0;
    static CommandFacade.Admission ok(){return new CommandFacade.Admission(true,true,true,ORIGIN,NAV,NAV,"r"+(++serial),500);}
    static void profileMetadataVerification()throws Exception{
        StoreFixture store=new StoreFixture();BlobFixture blobs=new BlobFixture();Broker broker=new Broker();
        LogicalRepository repo=new LogicalRepository(store,blobs,broker);
        byte[] src=bytes("synthetic shared source"),cover=bytes("synthetic cover");
        Ref shared=ref("pdf",src),image=ref("image/png",cover);
        Book a=book("A",shared,image,1),b=book("B",shared,null,2);
        LegacyExport export=new LegacyExport(Arrays.asList(a,b));repo.prepareShadow(export);
        repo.copyShadow(export.digest,shared.id,()->new ByteArrayInputStream(src));
        repo.copyShadow(export.digest,image.id,()->new ByteArrayInputStream(cover));repo.activate(export.digest,true);
        long before=store.read().revision;
        Receipt delta=new Receipt(UUID.randomUUID(),a.id,a.incarnation,before,sha256(bytes("profile-delta")),"page");
        blobs.resetCounters();ProgressCommit committed=repo.progressCommit(delta,2,a.readerRecord,true);
        check(blobs.hashCalls==2&&blobs.hashBytes==src.length+cover.length,"Distinct live media full SHA once per mutation");
        check(committed.receipt.matches(delta)&&committed.verifiedState!=null&&committed.verifiedState.books.get(a.id).page==2&&Arrays.equals(Codec.encode(committed.verifiedState),Codec.encode(store.read())),"Exact committed projection");
        System.out.println("Metadata mutation health: "+blobs.hashCalls+" hashes, "+blobs.hashBytes+" bytes (synthetic JVM)");
        blobs.resetCounters();ProgressCommit replay=repo.progressCommit(delta,2,a.readerRecord,true);
        check(replay.receipt.matches(delta)&&replay.verifiedState==null,"Replay cannot project a new verified state");
        check(blobs.hashCalls==0&&blobs.hashBytes==0,"Exact replay receipt is proof of prior commit, not a new health audit");
        Receipt next=new Receipt(UUID.randomUUID(),a.id,a.incarnation,before+1,sha256(bytes("next-delta")),"page");
        byte[] altered=cover.clone();altered[0]^=1;blobs.data.put(image.id,altered);
        rejects(()->repo.progressCommit(next,3,a.readerRecord,true));
        check(store.read().revision==before+1&&store.receipt(next.op)==null&&store.read().books.get(a.id).page==2,
            "Same-size unrelated media tamper prevents metadata write");
        blobs.data.put(image.id,cover);
        repo.progressReceipt(next,3,a.readerRecord);
        check(store.read().revision==before+2&&store.read().books.get(b.id).page==2,"Repair and unrelated row intact");
        Receipt lost=new Receipt(UUID.randomUUID(),a.id,a.incarnation,before+2,sha256(bytes("lost-projection-ack")),"page");
        store.afterCommit=true;rejects(()->repo.progressCommit(lost,4,a.readerRecord,true));store.afterCommit=false;
        ProgressCommit recovered=repo.progressCommit(lost,4,a.readerRecord,true);
        check(recovered.receipt.matches(lost)&&recovered.verifiedState==null&&store.read().books.get(a.id).page==4,"Lost ACK returns only durable receipt");
        long concurrentBefore=store.read().revision;
        Receipt concurrent=new Receipt(UUID.randomUUID(),a.id,a.incarnation,concurrentBefore,sha256(bytes("concurrent-projection")),"page");
        store.advanceAfterReceipt=true;
        ProgressCommit advanced=repo.progressCommit(concurrent,5,a.readerRecord,true);
        store.advanceAfterReceipt=false;
        check(advanced.receipt.matches(concurrent)&&advanced.verifiedState==null&&store.read().revision==concurrentBefore+2,
            "Foreign revision after receipt cannot project older state");
    }
    public static void main(String[] args)throws Exception{
        profileMetadataVerification();
        StoreFixture db=new StoreFixture();BlobFixture blobs=new BlobFixture();Broker broker=new Broker();
        byte[] original=bytes("synthetic source original"),cover=bytes("synthetic image bytes"),different=bytes("new source");
        Ref shared=ref("pdf",original),image=ref("image/png",cover);
        Book a=book("A",shared,image,17),b=book("B",shared,null,3);
        LegacyExport export=new LegacyExport(Arrays.asList(a,b));byte[] immutable=Codec.encodeBooks(export.books);
        LogicalRepository repo=new LogicalRepository(db,blobs,broker);
        repo.prepareShadow(export);rejects(()->repo.list(-1,0));rejects(()->repo.activate(export.digest,true));
        rejects(()->repo.copyShadow(export.digest,shared.id,()->new ByteArrayInputStream(different)));
        repo.copyShadow(export.digest,shared.id,()->new ByteArrayInputStream(original));
        final LogicalRepository resumed=new LogicalRepository(db,blobs,broker);
        resumed.prepareShadow(export);rejects(()->resumed.prepareShadow(new LegacyExport(Arrays.asList(a))));
        resumed.copyShadow(export.digest,shared.id,()->{throw new IOException("Already verified: must not open");});
        rejects(()->resumed.activate(export.digest,true));
        resumed.copyShadow(export.digest,image.id,()->new ByteArrayInputStream(cover));
        rejects(()->resumed.activate(export.digest,false));db.fault=true;rejects(()->resumed.activate(export.digest,true));db.fault=false;
        check(db.read().mode==Mode.SHADOW,"Activation acknowledged on failed CAS");
        resumed.activate(export.digest,true);check(Arrays.equals(immutable,Codec.encodeBooks(db.read().books)),"Identity/alias/progress/notes/collections/cover parity");
        Session session=new Session(NAV);Map<UUID,Object[]> drafts=new HashMap<>();CommandFacade api=new CommandFacade(resumed,session,(op,token)->{Object[] d=drafts.remove(token);if(d==null||!op.equals(d[0]))throw new IOException("Wrong draft");return (Book)d[1];});
        rejects(()->api.list(new CommandFacade.Admission(true,true,false,ORIGIN,NAV,NAV,"child",500),-1,0));
        rejects(()->api.list(new CommandFacade.Admission(true,true,true,"https://wrong.invalid",NAV,NAV,"wrong",500),-1,0));
        rejects(()->api.list(new CommandFacade.Admission(true,true,true,ORIGIN,NAV,"stale","stale",500),-1,0));
        CommandFacade.Admission repeat=ok();Listing list=api.list(repeat,-1,0);check(list.books.size()==2&&list.books.get(0).page==17,"Snapshot");rejects(()->api.list(repeat,-1,0));
        long rev=db.read().revision;UUID cap=api.readCapability(ok(),rev,a.id,shared.id);
        String uri=ORIGIN+"/__native_book/"+cap;
        rejects(()->resumed.range(session,"GET",uri+"?x=1",false,0,3));rejects(()->resumed.range(session,"GET",uri,true,0,3));
        rejects(()->resumed.respondRange(session,"GET",uri,false,"bytes=1-4,5-9"));RangeResponse response=resumed.respondRange(session,"GET",uri,false,"bytes=1-4");check(response.status==206&&response.mime.equals("application/pdf")&&response.headers.get("Content-Range").equals("bytes 1-4/"+original.length),"Range headers");try(InputStream stream=response.body){check(Arrays.equals(stream.readAllBytes(),Arrays.copyOfRange(original,1,5)),"Range");}
        rejects(()->resumed.range(session,"GET",uri,false,1,4));
        UUID op=UUID.randomUUID();Ref newRef=ref("txt",different);Book c=book("C",newRef,null,0);
        UUID draft=UUID.randomUUID();drafts.put(draft,new Object[]{op,c});rejects(()->api.begin(ok(),rev,op,UUID.randomUUID()));api.begin(ok(),rev,op,draft);long staged=db.read().revision;
        rejects(()->api.commit(ok(),staged,op));rejects(()->api.ingest(ok(),staged,op,newRef.id,UUID.randomUUID()));
        api.ingest(ok(),staged,op,newRef.id,broker.issue(op,newRef.id,different));db.fault=true;
        rejects(()->api.commit(ok(),staged,op));check(db.read().books.size()==2&&db.read().pending.size()==1,"Optimistic ack");db.fault=false;
        CommandFacade.CommitReceipt receipt=api.commit(ok(),staged,op);long committed=db.read().revision;check(db.read().books.size()==3&&receipt.entry.equals(c.id)&&receipt.revision==committed,"Committed");
        rejects(()->api.progress(ok(),staged,a.id,a.incarnation,19,"note"));api.progress(ok(),committed,a.id,a.incarnation,19,"{\"notes\":[\"original\"]}");
        long changed=db.read().revision;Book beforeMove=db.read().books.get(a.id);
        resumed.move(changed,a.id,a.incarnation,Arrays.asList("Collection B"));
        Book moved=db.read().books.get(a.id);check(moved.page==beforeMove.page&&moved.readerRecord.equals(beforeMove.readerRecord)&&moved.legacyMetadata.equals(beforeMove.legacyMetadata)&&moved.refs.equals(beforeMove.refs)&&moved.collections.equals(Arrays.asList("Collection B")),"Move preserves canonical book");
        rejects(()->resumed.move(changed,a.id,a.incarnation,Collections.emptyList()));
        long beforeRemove=db.read().revision;UUID staleOwner=api.readCapability(ok(),beforeRemove,b.id,shared.id);
        UUID activeOwner=api.readCapability(ok(),beforeRemove,b.id,shared.id);
        InputStream activeOwnerStream=resumed.range(session,"GET",ORIGIN+"/__native_book/"+activeOwner,false,0,4);
        check(activeOwnerStream.read()>=0,"Active owner read");
        UUID removedB=UUID.randomUUID();Receipt removalB=new Receipt(removedB,b.id,b.incarnation,beforeRemove,Codec.digestBooks(Collections.singletonMap(b.id,db.read().books.get(b.id))),"remove");resumed.removeReceipt(removalB);
        rejects(()->resumed.retiredRefForCollection(db.read().revision,removedB,b.id,b.incarnation,shared.id));
        rejects(()->activeOwnerStream.read());activeOwnerStream.close();
        rejects(()->resumed.respondRange(session,"GET",ORIGIN+"/__native_book/"+staleOwner,false,"bytes=0-3"));
        check(db.read().retired.containsKey(b.id)&&blobs.verify(shared),"Shared/retired source loss");
        blobs.data.remove(shared.id);long missing=db.read().revision;
        rejects(()->api.progress(ok(),missing,a.id,a.incarnation,0,"bad"));
        rejects(()->api.repair(ok(),missing,a.id,shared.id,broker.issue(a.id,shared.id,different)));
        api.repair(ok(),missing,a.id,shared.id,broker.issue(a.id,shared.id,original));
        check(db.read().books.get(a.id).page==19&&blobs.verify(shared),"Repair metadata drift");
        final long[] clock={0};Session ttl=new Session(NAV,()->clock[0]);
        UUID expired=resumed.readCapability(missing,a.id,shared.id,ttl);clock[0]=30_000_000_000L;
        rejects(()->resumed.range(ttl,"GET",ORIGIN+"/__native_book/"+expired,false,0,4));
        UUID timed=resumed.readCapability(missing,a.id,shared.id,ttl);
        InputStream expiring=resumed.range(ttl,"GET",ORIGIN+"/__native_book/"+timed,false,0,4);
        clock[0]+=30_000_000_000L;rejects(()->expiring.read());expiring.close();
        UUID finalCap=api.readCapability(ok(),missing,a.id,shared.id);InputStream open=resumed.range(session,"GET",ORIGIN+"/__native_book/"+finalCap,false,0,4);session.revoke();rejects(()->open.read());open.close();
        rejects(()->api.list(ok(),-1,0));
        long prior=db.read().revision;UUID deltaOp=UUID.randomUUID();Receipt deltaReceipt=new Receipt(deltaOp,a.id,a.incarnation,prior,sha256(bytes("delta-1")),"text");
        db.fault=true;rejects(()->resumed.progressReceipt(deltaReceipt,20,"{}"));db.fault=false;check(db.receipt(deltaOp)==null&&db.read().revision==prior,"Rollback deltaReceipt");
        db.afterCommit=true;rejects(()->resumed.progressReceipt(deltaReceipt,20,"{}"));db.afterCommit=false;
        check(db.read().revision==prior+1&&db.read().books.get(a.id).page==20,"Durable operation");
        check(resumed.progressReceipt(deltaReceipt,20,"{}").matches(deltaReceipt)&&db.read().books.get(a.id).page==20,"Exact retry deltaReceipt");
        Receipt collision=new Receipt(deltaOp,a.id,a.incarnation,prior,sha256(bytes("different delta")),"text");
        rejects(()->resumed.progressReceipt(collision,21,"{}"));check(db.read().revision==prior+1,"Collision mutated state");
        long removeRevision=db.read().revision;UUID removalOp=UUID.randomUUID();Receipt removal=new Receipt(removalOp,a.id,a.incarnation,removeRevision,sha256(bytes("remove-a")),"remove");
        rejects(()->resumed.progressReceipt(removal,21,"{}"));
        db.fault=true;rejects(()->resumed.removeReceipt(removal));db.fault=false;
        check(db.receipt(removalOp)==null&&db.read().books.containsKey(a.id)&&blobs.verify(shared),"Removal rollback");
        db.afterCommit=true;rejects(()->resumed.removeReceipt(removal));db.afterCommit=false;
        check(resumed.removeReceipt(removal).matches(removal)&&db.read().revision==removeRevision+1,"Exact removal replay");
        rejects(()->resumed.removeReceipt(new Receipt(removalOp,c.id,c.incarnation,removeRevision,sha256(bytes("other-remove")),"remove")));
        check(db.read().retired.get(a.id).page==20&&db.read().retired.get(a.id).refs.get("source").id.equals(shared.id)&&blobs.verify(shared),"Retired source retained");
        check(resumed.retiredRefForCollection(db.read().revision,removalOp,a.id,a.incarnation,shared.id).equals(shared),"Last owner eligible but no deletion");
        rejects(()->resumed.retiredRefForCollection(db.read().revision,removalOp,a.id,UUID.randomUUID(),shared.id));
        rejects(()->resumed.retiredRefForCollection(db.read().revision,deltaOp,a.id,a.incarnation,shared.id));
        rejects(()->resumed.retiredRefForCollection(removeRevision,removalOp,a.id,a.incarnation,shared.id));
        rejects(()->resumed.retiredRefForCollection(db.read().revision,removalOp,a.id,a.incarnation,newRef.id));
        check(blobs.verify(shared),"Eligibility must not delete");
        long restoreRev=db.read().revision;UUID restoreOp=UUID.randomUUID();Ref newSource=ref("pdf",original);
        Book retiredB=db.read().retired.get(b.id);
        Book restored=new Book(UUID.randomUUID(),UUID.randomUUID(),retiredB.title,retiredB.format,retiredB.aliases,retiredB.collections,retiredB.page,retiredB.readerRecord,retiredB.legacyMetadata,Collections.singletonMap("source",newSource));
        Book wrong=new Book(restored.id,restored.incarnation,retiredB.title,retiredB.format,retiredB.aliases,retiredB.collections,retiredB.page,retiredB.readerRecord,retiredB.legacyMetadata,Collections.singletonMap("source",ref("pdf",different)));
        rejects(()->resumed.beginRestore(restoreRev,restoreOp,removalB,wrong));
        rejects(()->resumed.beginRestore(restoreRev,restoreOp,removalB,retiredB));
        db.fault=true;rejects(()->resumed.beginRestore(restoreRev,restoreOp,removalB,restored));db.fault=false;check(db.pendingRestore()==null,"Restore rollback");
        db.afterCommit=true;rejects(()->resumed.beginRestore(restoreRev,restoreOp,removalB,restored));db.afterCommit=false;
        RestoreRecord restore=db.pendingRestore();check(restore!=null&&restore.op.equals(restoreOp)&&db.read().pending.get(restoreOp).id.equals(restored.id),"Restore reservation receipt");
        rejects(()->resumed.commit(restoreRev+1,restoreOp));
        rejects(()->resumed.ingest(restoreRev+1,restoreOp,newSource.id,broker.issue(restoreOp,newSource.id,different)));
        resumed.ingest(restoreRev+1,restoreOp,newSource.id,broker.issue(restoreOp,newSource.id,original));
        db.fault=true;rejects(()->resumed.commitRestore(restore));db.fault=false;
        db.afterCommit=true;rejects(()->resumed.commitRestore(restore));db.afterCommit=false;
        check(resumed.commitRestore(restore).done&&db.read().revision==restoreRev+2,"Restore commit/replay");
        Book readBack=db.read().books.get(restored.id);check(readBack!=null&&readBack.readerRecord.equals(retiredB.readerRecord)&&readBack.page==retiredB.page&&db.read().retired.get(b.id).incarnation.equals(b.incarnation)&&blobs.verify(newSource),"Restore exact data and tombstone");
        rejects(()->resumed.beginRestore(db.read().revision,UUID.randomUUID(),removalB,restored));rejects(()->resumed.progress(db.read().revision,b.id,b.incarnation,99,"bad"));
        rejects(()->resumed.begin(db.read().revision,restoreOp,wrong));
        Receipt crossKind=new Receipt(restoreOp,restored.id,restored.incarnation,db.read().revision,sha256(bytes("wrong reuse")),"page");
        rejects(()->resumed.progressReceipt(crossKind,4,"{}"));
        long repairRev=db.read().revision;blobs.data.remove(newSource.id);
        rejects(()->resumed.repairExact(repairRev,restored.id,b.incarnation,newSource.id,broker.issue(restored.id,newSource.id,original)));
        rejects(()->resumed.repairExact(repairRev,restored.id,restored.incarnation,newSource.id,broker.issue(restored.id,newSource.id,different)));
        rejects(()->resumed.repairExact(repairRev,b.id,b.incarnation,shared.id,broker.issue(b.id,shared.id,original)));
        resumed.repairExact(repairRev,restored.id,restored.incarnation,newSource.id,broker.issue(restored.id,newSource.id,original));
        check(db.read().revision==repairRev&&db.read().books.get(restored.id).readerRecord.equals(retiredB.readerRecord)&&db.read().books.get(restored.id).page==retiredB.page&&blobs.verify(newSource),"Exact live repair changed identity/reader");
        System.out.println("PASS exact live repair stale incarnation, wrong hash, retired denial and unchanged reader");
        System.out.println("PASS restoration exact hash, fresh identity, old tombstone, notes/progress, reservation and commit replay");
        System.out.println("PASS receipt rollback, lost ACK, exact retry, removal/shared-reference retention and collision (in-memory store model)");
        System.out.println("PASS synthetic migration/typed commands: immutable metadata/hash parity, interrupted replay, explicit activation/failed CAS, shared refs, source token, commit receipt, CAS progress, remove mark, exact repair, origin/frame/replay and bounded revocable range.");
    }
}
