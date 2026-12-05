package io.github.lucidaquarian.ws1sdk.sdk;

import android.app.Activity;
import android.app.Application;

import com.airwatch.crypto.MasterKeyManager;
import com.airwatch.dlp.openIn.UriOpenerFactory;
import com.airwatch.notification.PushNotificationManager;
import com.airwatch.sdk.SDKManager;
import com.airwatch.sdk.context.SDKContext;
import com.airwatch.sdk.context.SDKContextManager;

import io.github.lucidaquarian.ws1sdk.core.WS1Backend;
import io.github.lucidaquarian.ws1sdk.core.WS1Core;
import io.github.lucidaquarian.ws1sdk.core.WS1ErrorCode;
import io.github.lucidaquarian.ws1sdk.core.WS1Exception;

import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** {@link WS1Backend} on the Workspace ONE Android SDK. */
public final class SdkBackend implements WS1Backend {
    private final Application app;
    private volatile SDKManager manager;

    private SdkBackend(Application app) {
        this.app = app;
    }

    /** Called by Ws1Application once the SDK's own application setup has run. */
    public static void install(Application app) {
        WS1Core core = WS1Core.getInstance();
        core.setBackend(new SdkBackend(app));
        SdkState.watch(core);
    }

    @Override
    public void start() throws Exception {
        if (manager == null) manager = SDKManager.init(app);
    }

    private SDKManager sdk() throws WS1Exception {
        SDKManager m = manager;
        if (m == null) throw new WS1Exception(WS1ErrorCode.NOT_INITIALIZED, "SDKManager is not initialized");
        return m;
    }

    @Override
    public boolean isReady() {
        return SdkState.isConfigured();
    }

    @Override
    public String getGroupId() throws Exception {
        return sdk().getGroupId();
    }

    @Override
    public String getUsername() throws Exception {
        return sdk().getEnrollmentUsername();
    }

    @Override
    public String getServerName() throws Exception {
        return sdk().getServerName();
    }

    @Override
    public boolean allowCopyPaste() throws Exception {
        return SdkSettings.allowCopyPaste();
    }

    @Override
    public boolean allowOffline() throws Exception {
        return SdkSettings.allowOffline();
    }

    @Override
    public boolean restrictDocumentToApps() throws Exception {
        return SdkSettings.restrictDocumentToApps();
    }

    @Override
    public List<String> getAllowedApplications() throws Exception {
        return SdkSettings.allowedApplications();
    }

    @Override
    public String getCustomSettings() throws Exception {
        return sdk().getCustomSettings();
    }

    @Override
    public boolean isCompromised() throws Exception {
        return sdk().isCompromised();
    }

    @Override
    public boolean isCompliant() throws Exception {
        return sdk().isCompliant();
    }

    @Override
    public boolean isEnrolled() throws Exception {
        return sdk().isEnrolled();
    }

    @Override
    public void registerPushToken(String token) throws Exception {
        PushNotificationManager.getInstance(app).registerToken(token);
    }

    /** The opener shows UI, so it runs on the main thread; its errors are reported back. */
    @Override
    public void openFile(Activity activity, String path) throws Exception {
        AtomicReference<RuntimeException> error = new AtomicReference<>();
        CountDownLatch done = new CountDownLatch(1);
        activity.runOnUiThread(() -> {
            try {
                UriOpenerFactory.getInstance().openFile(activity, path);
            } catch (RuntimeException e) {
                error.set(e);
            } finally {
                done.countDown();
            }
        });
        if (!done.await(10, TimeUnit.SECONDS)) {
            throw new WS1Exception(WS1ErrorCode.SDK_ERROR, "Timed out opening " + path);
        }
        if (error.get() != null) throw error.get();
    }

    @Override
    public String encrypt(String plain) throws Exception {
        String out = keyManager().encryptAndEncodeString(plain);
        if (out == null) throw new WS1Exception(WS1ErrorCode.SDK_ERROR, "Encryption failed");
        return out;
    }

    @Override
    public String decrypt(String encoded) throws Exception {
        String out = keyManager().decodeAndDecryptString(encoded);
        if (out == null) throw new WS1Exception(WS1ErrorCode.SDK_ERROR, "Decryption failed (not produced by encrypt, or the key changed)");
        return out;
    }

    private static MasterKeyManager keyManager() throws Exception {
        SDKContext ctx = SDKContextManager.getSDKContext();
        MasterKeyManager km = ctx == null ? null : ctx.getKeyManager();
        if (km == null) throw new WS1Exception(WS1ErrorCode.NOT_INITIALIZED, "The SDK key manager is not available yet");
        return km;
    }
}
