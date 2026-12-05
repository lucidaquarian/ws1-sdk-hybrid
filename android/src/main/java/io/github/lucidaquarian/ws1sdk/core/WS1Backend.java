package io.github.lucidaquarian.ws1sdk.core;

import android.app.Activity;

import java.util.List;

/**
 * The calls WS1Core makes into the Workspace ONE SDK. The real implementation is
 * {@code io.github.lucidaquarian.ws1sdk.sdk.SdkBackend}, installed by Ws1Application;
 * unit tests install a fake. Methods may block (most are IPC to the Hub app) and are
 * never called on the main thread by the adapters.
 */
public interface WS1Backend {
    /** Connects to the SDK (SDKManager.init). Called once per process, then cached. */
    void start() throws Exception;

    /** True once the SDK has finished its login / configuration flow in this process. */
    boolean isReady();

    String getGroupId() throws Exception;

    String getUsername() throws Exception;

    String getServerName() throws Exception;

    boolean allowCopyPaste() throws Exception;

    boolean allowOffline() throws Exception;

    boolean restrictDocumentToApps() throws Exception;

    List<String> getAllowedApplications() throws Exception;

    String getCustomSettings() throws Exception;

    boolean isCompromised() throws Exception;

    boolean isCompliant() throws Exception;

    boolean isEnrolled() throws Exception;

    void registerPushToken(String token) throws Exception;

    void openFile(Activity activity, String path) throws Exception;

    String encrypt(String plain) throws Exception;

    String decrypt(String encoded) throws Exception;
}
