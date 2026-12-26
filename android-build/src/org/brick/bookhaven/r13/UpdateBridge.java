package org.brick.bookhaven.r13;

import android.webkit.JavascriptInterface;
import java.util.function.Supplier;

/**
 * Narrow WebView API for release updates. The host supplies a controller only
 * while the trusted local page is active; the bridge never exposes credentials.
 */
public final class UpdateBridge {
    private final Supplier<UpdateController> authorizedController;

    UpdateBridge(Supplier<UpdateController> authorizedController) {
        this.authorizedController = authorizedController;
    }

    @JavascriptInterface
    public String status() {
        UpdateController controller = authorizedController.get();
        return controller == null ? "{}" : controller.status();
    }

    @JavascriptInterface
    public void check(boolean manual) {
        UpdateController controller = authorizedController.get();
        if (controller != null) controller.check(manual);
    }

    @JavascriptInterface
    public void link() {
        UpdateController controller = authorizedController.get();
        if (controller != null) controller.link();
    }

    @JavascriptInterface
    public void download() {
        UpdateController controller = authorizedController.get();
        if (controller != null) controller.download();
    }

    @JavascriptInterface
    public void cancel() {
        UpdateController controller = authorizedController.get();
        if (controller != null) controller.cancel();
    }

    @JavascriptInterface
    public void install() {
        UpdateController controller = authorizedController.get();
        if (controller != null) controller.install();
    }
}
