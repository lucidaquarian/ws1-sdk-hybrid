package io.github.lucidaquarian.ws1sdk.core;

import android.app.Activity;

import java.util.List;

/**
 * Runtime-independent access to the Workspace ONE Android SDK, used by both the
 * Capacitor and the Cordova adapters.
 *
 * Phase 1 scaffold: every SDK call fails with NOT_IMPLEMENTED. Phase 2 adds the
 * implementation on SDKManager / SDKContextManager / PushNotificationManager /
 * UriOpenerFactory.
 */
public final class WS1Core {
    /** Result callback for asynchronous operations. */
    public interface Callback<T> {
        void onSuccess(T value);

        void onError(WS1Exception error);
    }

    private static final WS1Core INSTANCE = new WS1Core();

    private final WS1EventHub events = new WS1EventHub();

    private WS1Core() {}

    public static WS1Core getInstance() {
        return INSTANCE;
    }

    public WS1EventHub events() {
        return events;
    }

    public void initialize(Activity activity, Callback<Void> callback) {
        callback.onError(WS1Exception.notImplemented("initialize"));
    }

    public String getGroupId() throws WS1Exception {
        throw WS1Exception.notImplemented("getGroupId");
    }

    public String getUsername() throws WS1Exception {
        throw WS1Exception.notImplemented("getUsername");
    }

    public String getServerName() throws WS1Exception {
        throw WS1Exception.notImplemented("getServerName");
    }

    public boolean allowCopyPaste() throws WS1Exception {
        throw WS1Exception.notImplemented("allowCopyPaste");
    }

    public boolean allowOffline() throws WS1Exception {
        throw WS1Exception.notImplemented("allowOffline");
    }

    public boolean restrictDocumentToApps() throws WS1Exception {
        throw WS1Exception.notImplemented("restrictDocumentToApps");
    }

    public List<String> getAllowedApplications() throws WS1Exception {
        throw WS1Exception.notImplemented("getAllowedApplications");
    }

    public String getCustomSettings() throws WS1Exception {
        throw WS1Exception.notImplemented("getCustomSettings");
    }

    public boolean isCompromised() throws WS1Exception {
        throw WS1Exception.notImplemented("isCompromised");
    }

    public boolean isCompliant() throws WS1Exception {
        throw WS1Exception.notImplemented("isCompliant");
    }

    public boolean isEnrolled() throws WS1Exception {
        throw WS1Exception.notImplemented("isEnrolled");
    }

    public void registerPushToken(String token) throws WS1Exception {
        requireNonEmpty(token, "token");
        throw WS1Exception.notImplemented("registerPushToken");
    }

    public void openFile(Activity activity, String path) throws WS1Exception {
        requireNonEmpty(path, "path");
        throw WS1Exception.notImplemented("openFile");
    }

    /** loadURL is an iOS-only SDK feature. */
    public void loadURL(String url) throws WS1Exception {
        throw new WS1Exception(WS1ErrorCode.UNSUPPORTED_PLATFORM, "loadURL is only available on iOS");
    }

    public String encrypt(String data) throws WS1Exception {
        if (data == null) throw new WS1Exception(WS1ErrorCode.INVALID_ARGUMENT, "'data' must be a string");
        throw WS1Exception.notImplemented("encrypt");
    }

    public String decrypt(String data) throws WS1Exception {
        if (data == null) throw new WS1Exception(WS1ErrorCode.INVALID_ARGUMENT, "'data' must be a string");
        throw WS1Exception.notImplemented("decrypt");
    }

    public void logout(Activity activity) throws WS1Exception {
        throw WS1Exception.notImplemented("logout");
    }

    public void changePasscode(Activity activity) throws WS1Exception {
        throw WS1Exception.notImplemented("changePasscode");
    }

    public void lockSession(Activity activity) throws WS1Exception {
        throw WS1Exception.notImplemented("lockSession");
    }

    private static void requireNonEmpty(String value, String name) throws WS1Exception {
        if (value == null || value.isEmpty()) {
            throw new WS1Exception(WS1ErrorCode.INVALID_ARGUMENT, "'" + name + "' must be a non-empty string");
        }
    }
}
