package org.brick.bookhaven.r13;
import java.util.Arrays;
public final class WebAssetPolicyTest {
    public static void main(String[] args){
        assert WebAssetPolicy.isLocal("https","appassets.androidplatform.net",null,-1);
        assert !WebAssetPolicy.isLocal("http","appassets.androidplatform.net",null,443);
        assert !WebAssetPolicy.isLocal("https","appassets.androidplatform.net.evil.invalid",null,443);
        assert !WebAssetPolicy.isLocal("https","appassets.androidplatform.net","evil",443);
        assert !WebAssetPolicy.isLocal("https","appassets.androidplatform.net",null,444);
        assert WebAssetPolicy.isPageRoute("/prototype/index.html");
        assert !WebAssetPolicy.isPageRoute("/prototype/game.mjs");
        assert !WebAssetPolicy.isSafePath("/assets/../secret");
        assert !WebAssetPolicy.isSafePath("/assets/\\secret");
        assert !WebAssetPolicy.isBundledAsset("secret.txt");
        assert Arrays.equals(WebAssetPolicy.range("bytes=-3",10),new long[]{7,9});
        assert Arrays.equals(WebAssetPolicy.range("bytes=2-",10),new long[]{2,9});
        assert WebAssetPolicy.range("bytes=-0",10)==null;
        assert WebAssetPolicy.range("bytes=-",10)==null;
        assert WebAssetPolicy.range("bytes=1-2,4-5",10)==null;
        assert WebAssetPolicy.range("bytes=99999999999999999999-",10)==null;
        System.out.println("PASS WebAssetPolicy: 16 assertions");
    }
}
