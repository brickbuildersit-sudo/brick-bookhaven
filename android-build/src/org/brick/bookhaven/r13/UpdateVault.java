package org.brick.bookhaven.r13;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Only update-scoped bearer stored; never a password or Drive cookie. */
final class UpdateVault {
    private static final String ALIAS="bookhaven-private-update-v1";
    private final SharedPreferences prefs;
    UpdateVault(Context context){prefs=context.getSharedPreferences("bookhaven-update-v1",Context.MODE_PRIVATE);}
    private javax.crypto.SecretKey key()throws Exception{
        KeyStore ks=KeyStore.getInstance("AndroidKeyStore");ks.load(null);
        if(!ks.containsAlias(ALIAS)){KeyGenerator gen=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");gen.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());gen.generateKey();}
        return (javax.crypto.SecretKey)ks.getKey(ALIAS,null);
    }
    synchronized void save(String token)throws Exception{
        if(!token.matches("[A-Za-z0-9_-]{1,512}\\.[A-Za-z0-9_-]{43}"))throw new IllegalArgumentException();
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.ENCRYPT_MODE,key());
        String iv=Base64.encodeToString(c.getIV(),Base64.NO_WRAP),ct=Base64.encodeToString(c.doFinal(token.getBytes(java.nio.charset.StandardCharsets.UTF_8)),Base64.NO_WRAP);
        if(!prefs.edit().putString("iv",iv).putString("ct",ct).commit())throw new java.io.IOException("UPDATE_VAULT");
    }
    synchronized String read(){try{
        String iv=prefs.getString("iv",null),ct=prefs.getString("ct",null);if(iv==null||ct==null)return null;
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,Base64.decode(iv,Base64.NO_WRAP)));
        return new String(c.doFinal(Base64.decode(ct,Base64.NO_WRAP)),java.nio.charset.StandardCharsets.UTF_8);
    }catch(Exception e){clear();return null;}}
    synchronized void clear(){prefs.edit().remove("iv").remove("ct").apply();}
}
