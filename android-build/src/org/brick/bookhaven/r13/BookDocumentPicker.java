package org.brick.bookhaven.r13;

import android.content.Intent;

/** SAF document visibility must not depend on vendor-specific MIME inference.
 * The chosen content URI, extension, byte limits and archive/PDF format are
 * independently validated by the existing consumer. Nothing is auto-imported.
 */
public final class BookDocumentPicker {
    private BookDocumentPicker(){}
    static Intent create(boolean multiple){
        Intent open=new Intent(Intent.ACTION_OPEN_DOCUMENT);
        open.addCategory(Intent.CATEGORY_OPENABLE);
        open.setType("*/*");
        open.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if(multiple)open.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        return open;
    }
}
