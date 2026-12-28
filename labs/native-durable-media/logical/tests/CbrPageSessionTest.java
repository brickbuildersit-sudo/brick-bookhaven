package lab.bookhaven.logical;
import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.atomic.*;
public final class CbrPageSessionTest {
    interface Attempt{void run()throws Exception;}
    static int negatives=0;
    static void deny(Attempt a)throws Exception{try{a.run();throw new AssertionError("Accepted negative");}catch(IOException|IllegalArgumentException expected){negatives++;}}
    static void check(boolean v){if(!v)throw new AssertionError();}
    static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte v:b)s.append(String.format(Locale.ROOT,"%02x",v&255));return s.toString();}
    public static void main(String[] args)throws Exception {
        Path pack=Paths.get(args[0]);CbrPack.Source source=new CbrPack.Source(args[1],Long.parseLong(args[2]));
        AtomicBoolean live=new AtomicBoolean(true),released=new AtomicBoolean();AtomicLong clock=new AtomicLong(100);
        CbrPageSession.Owner owner=new CbrPageSession.Owner(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),4);
        CbrPageSession.Owner wrong=new CbrPageSession.Owner(owner.navigation,owner.entry,UUID.randomUUID(),owner.source,owner.pack,4);
        CbrPageSession.Owner stale=new CbrPageSession.Owner(owner.navigation,owner.entry,owner.incarnation,owner.source,owner.pack,3);
        try(CbrPackLease lease=new CbrPackLease(FileChannel.open(pack),()->released.set(true),source,args[3],Files.size(pack),live::get);
            CbrPageSession session=new CbrPageSession(owner,lease.index,lease,o->live.get(),clock::get)){
            check(session.catalogue(owner,0).size()==32&&session.catalogue(owner,96).size()==14);
            deny(()->session.catalogue(wrong,0));deny(()->session.catalogue(owner,1));deny(()->session.catalogue(stale,0));
            deny(()->session.issue(owner,110,0,1));deny(()->session.issue(owner,0,0,CbrPageSession.MAX_WINDOW+1));deny(()->session.issue(owner,0,lease.index.pages.get(0).size,1));
            CbrPageSession.Grant ticket=session.issue(owner,0,0,10);
            deny(()->session.issue(owner,0,0,10));deny(()->session.consume(wrong,ticket.token,0,10));
            deny(()->session.consume(owner,ticket.token,1,10));deny(()->session.consume(owner,ticket.token,0,10));
            UUID expired=session.issue(owner,0,0,10).token;clock.addAndGet(CbrPageSession.TTL);deny(()->session.consume(owner,expired,0,10));
            int ordinal=109,length=lease.index.pages.get(ordinal).size;MessageDigest digest=MessageDigest.getInstance("SHA-256");
            // Deliberately use many exact nonzero windows and only one active body.
            for(int offset=0;offset<length;){int count=Math.min(65536,length-offset);CbrPageSession.Grant grant=session.issue(owner,ordinal,offset,count);
                try(InputStream body=session.consume(owner,grant.token,offset,count)){
                    deny(()->session.issue(owner,0,0,1));byte[] b=new byte[8192];int n;while((n=body.read(b))!=-1)digest.update(b,0,n);
                }final int at=offset;deny(()->session.consume(owner,grant.token,at,count));offset+=count;
            }
            check(hex(digest.digest()).equals(lease.index.pages.get(ordinal).sha));
            CbrPageSession.Grant revoked=session.issue(owner,0,0,64);try(InputStream body=session.consume(owner,revoked.token,0,64)){check(body.read()>=0);live.set(false);deny(()->body.read());}
            deny(()->session.issue(owner,0,0,1));deny(()->session.cancel(wrong));check(session.cancel(owner));check(released.get());
        }
        System.out.println("CBR_PAGE_SESSION PASS negative="+negatives+" exact last page, catalogue, stale/owner/window/replay/expiry/revocation");
    }
}
