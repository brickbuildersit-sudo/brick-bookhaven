package org.brick.bookhaven.r13;

public final class PreviewRangeTest {
    public static void main(String[] args) {
        PreviewRange cap=new PreviewRange("qa",128L*1024*1024,3);
        assert !cap.reserve(0);
        assert !cap.reserve(-1);
        assert !cap.reserve(OriginalDriveClient.MAX_RANGE+1);
        assert cap.requests==0 && cap.consumed==0;
        for(int i=0;i<256;i++)assert cap.reserve(1);
        assert !cap.reserve(1);
        PreviewRange bytes=new PreviewRange("qa",128L*1024*1024,3);
        long total=64L*1024*1024;
        while(total>0){long next=Math.min(total,OriginalDriveClient.MAX_RANGE);assert bytes.reserve(next);total-=next;}
        assert !bytes.reserve(1);
        System.out.println("PASS: preview range count/byte budgets and invalid reservations");
    }
}
