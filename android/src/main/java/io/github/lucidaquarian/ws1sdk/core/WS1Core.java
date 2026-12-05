package io.github.lucidaquarian.ws1sdk.core;

import android.app.Activity;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

/**
 * Runtime-independent access to the Workspace ONE Android SDK, shared by the Capacitor and
 * the Cordova adapters.
 *
 * <p>The SDK itself is reached through a {@link WS1Backend}, which Ws1Application installs
 * when the process starts. Getters may block (IPC to the Hub app), so adapters call them off
 * the main thread. Session actions go to the {@link WS1Session} of the current activity.
 */
public final class WS1Core {
    /** Result callback for asynchronous operations. */
    public interface Callback<T> {
        void onSuccess(T value);

        void onError(WS1Exception error);
    }

    static final String NO_BACKEND_MESSAGE =
            "The Workspace ONE SDK is not set up in this app: the Application class must be "
                    + "io.github.lucidaquarian.ws1sdk.Ws1Application or extend it (see the ws1-sdk-hybrid README)";

    private static final WS1Core INSTANCE = new WS1Core(Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "ws1-sdk-hybrid");
        t.setDaemon(true);
        return t;
    }));

    private final WS1EventHub events = new WS1EventHub();
    private final Executor executor;
    private final Object lock = new Object();
    /** Serializes start attempts without holding {@link #lock}, which the main thread takes. */
    private final Object startLock = new Object();
    private final List<Callback<Void>> pendingInit = new ArrayList<>();

    private volatile WS1Backend backend;
    private volatile WS1Session session;
    private boolean started;
    private boolean ready;
    private boolean locked;

    WS1Core(Executor executor) {
        this.executor = executor;
    }

    public static WS1Core getInstance() {
        return INSTANCE;
    }

    public WS1EventHub events() {
        return events;
    }

    /** Installed by Ws1Application. */
    public void setBackend(WS1Backend backend) {
        this.backend = backend;
    }

    /** Set by the activity lifecycle bridge of the current activity. */
    public void setSession(WS1Session session) {
        this.session = session;
    }

    /** Clears the session only if it is still the given one (an older activity being destroyed). */
    public void clearSession(WS1Session expected) {
        if (session == expected) session = null;
    }

    // --- initialization ----------------------------------------------------------------------

    /**
     * Connects to the SDK and completes once the SDK flow (enrollment check, login, settings)
     * has finished: succeeds with initSuccess, fails with initFailure. Safe to call repeatedly.
     */
    public void initialize(Callback<Void> callback) {
        executor.execute(() -> {
            WS1Exception failure = null;
            boolean done;
            List<Callback<Void>> waiting = Collections.emptyList();
            try {
                ensureStarted();
            } catch (WS1Exception e) {
                failure = e;
            }
            synchronized (lock) {
                if (failure == null && !ready && backend.isReady()) {
                    markReadyLocked();
                    // Calls that were waiting for notifyReady(), which now returns early.
                    waiting = drainPendingLocked();
                }
                done = failure != null || ready;
                if (!done) pendingInit.add(callback);
            }
            for (Callback<Void> cb : waiting) cb.onSuccess(null);
            if (failure != null) {
                // Only here: getters that retry the start fail on their own, without an event.
                events.emit("initFailure", reasonPayload(failure.getMessage()));
                callback.onError(failure);
            }
            else if (done) callback.onSuccess(null);
        });
    }

    /**
     * Called by the lifecycle bridge once the SDK flow has completed and the app's own
     * activity is in the foreground.
     */
    public void notifyReady() {
        List<Callback<Void>> waiting;
        synchronized (lock) {
            if (!ready) markReadyLocked();
            waiting = drainPendingLocked();
        }
        for (Callback<Void> cb : waiting) cb.onSuccess(null);
    }

    /** Called by the lifecycle bridge when the SDK flow failed (not enrolled, blocked, ...). */
    public void notifyInitFailure(String reason) {
        List<Callback<Void>> waiting;
        synchronized (lock) {
            waiting = drainPendingLocked();
        }
        events.emit("initFailure", reasonPayload(reason));
        WS1Exception e = new WS1Exception(WS1ErrorCode.SDK_ERROR, reason == null ? "SDK initialization failed" : reason);
        for (Callback<Void> cb : waiting) cb.onError(e);
    }

    public boolean isReady() {
        synchronized (lock) {
            return ready;
        }
    }

    private void markReadyLocked() {
        ready = true;
        events.emit("initSuccess", Collections.emptyMap());
    }

    private List<Callback<Void>> drainPendingLocked() {
        List<Callback<Void>> out = new ArrayList<>(pendingInit);
        pendingInit.clear();
        return out;
    }

    /**
     * Starts the backend once. The start can block (SDKManager.init), so it runs outside
     * {@link #lock}: notifyReady() and isReady() are called on the main thread.
     */
    private void ensureStarted() throws WS1Exception {
        WS1Backend b = backend;
        if (b == null) throw new WS1Exception(WS1ErrorCode.UNAVAILABLE, NO_BACKEND_MESSAGE);
        synchronized (startLock) {
            synchronized (lock) {
                if (started) return;
            }
            try {
                b.start();
            } catch (Exception e) {
                // Not cached: the Hub may be installed or the device enrolled later in this process.
                throw new WS1Exception(WS1ErrorCode.SDK_ERROR, messageOf(e));
            }
            synchronized (lock) {
                started = true;
            }
        }
    }

    private WS1Backend startedBackend() throws WS1Exception {
        ensureStarted();
        return backend;
    }

    // --- events from the lifecycle bridge ----------------------------------------------------

    public void emitLock() {
        events.emit("lock", Collections.emptyMap());
    }

    public void emitUnlock() {
        events.emit("unlock", Collections.emptyMap());
    }

    /**
     * Records that the SDK locked the app and emits lock, once per lock. Kept here rather than
     * in the activity bridge so that a lock survives the activity being recreated.
     */
    public void markLocked() {
        synchronized (lock) {
            if (locked) return;
            locked = true;
        }
        emitLock();
    }

    public boolean isLocked() {
        synchronized (lock) {
            return locked;
        }
    }

    /** Clears the lock recorded by {@link #markLocked} and emits unlock, if it was locked. */
    public void markUnlocked() {
        synchronized (lock) {
            if (!locked) return;
            locked = false;
        }
        emitUnlock();
    }

    public void emitWipe() {
        events.emit("wipe", Collections.emptyMap());
    }

    public void emitStopNetworkActivity(int status) {
        Map<String, Object> data = new HashMap<>();
        data.put("status", status);
        events.emit("stopNetworkActivity", data);
    }

    public void emitResumeNetworkActivity() {
        events.emit("resumeNetworkActivity", Collections.emptyMap());
    }

    // --- SDK calls ---------------------------------------------------------------------------

    private interface SdkCall<T> {
        T call(WS1Backend b) throws Exception;
    }

    private <T> T sdk(SdkCall<T> call) throws WS1Exception {
        WS1Backend b = startedBackend();
        try {
            return call.call(b);
        } catch (WS1Exception e) {
            throw e;
        } catch (Exception e) {
            throw new WS1Exception(WS1ErrorCode.SDK_ERROR, messageOf(e));
        }
    }

    public String getGroupId() throws WS1Exception {
        return sdk(WS1Backend::getGroupId);
    }

    public String getUsername() throws WS1Exception {
        return sdk(WS1Backend::getUsername);
    }

    public String getServerName() throws WS1Exception {
        return sdk(WS1Backend::getServerName);
    }

    public boolean allowCopyPaste() throws WS1Exception {
        return sdk(WS1Backend::allowCopyPaste);
    }

    public boolean allowOffline() throws WS1Exception {
        return sdk(WS1Backend::allowOffline);
    }

    public boolean restrictDocumentToApps() throws WS1Exception {
        return sdk(WS1Backend::restrictDocumentToApps);
    }

    public List<String> getAllowedApplications() throws WS1Exception {
        List<String> apps = sdk(WS1Backend::getAllowedApplications);
        return apps == null ? Collections.emptyList() : apps;
    }

    public String getCustomSettings() throws WS1Exception {
        return sdk(WS1Backend::getCustomSettings);
    }

    public boolean isCompromised() throws WS1Exception {
        return sdk(WS1Backend::isCompromised);
    }

    public boolean isCompliant() throws WS1Exception {
        return sdk(WS1Backend::isCompliant);
    }

    public boolean isEnrolled() throws WS1Exception {
        return sdk(WS1Backend::isEnrolled);
    }

    public void registerPushToken(String token) throws WS1Exception {
        requireNonEmpty(token, "token");
        sdk(b -> {
            b.registerPushToken(token);
            return null;
        });
    }

    /** Opens a local file (plain path or file:// URL) through the SDK's DLP-aware opener. */
    public void openFile(Activity activity, String path) throws WS1Exception {
        requireNonEmpty(path, "path");
        String local = localPath(path);
        if (!new File(local).isFile()) {
            throw new WS1Exception(WS1ErrorCode.FILE_NOT_FOUND, "No file at " + path);
        }
        if (activity == null) {
            throw new WS1Exception(WS1ErrorCode.NOT_INITIALIZED, "openFile needs the app's activity to be running");
        }
        sdk(b -> {
            b.openFile(activity, local);
            return null;
        });
    }

    /** loadURL is an iOS-only SDK feature. */
    public void loadURL(String url) throws WS1Exception {
        throw new WS1Exception(WS1ErrorCode.UNSUPPORTED_PLATFORM, "loadURL is only available on iOS");
    }

    public String encrypt(String data) throws WS1Exception {
        if (data == null) throw new WS1Exception(WS1ErrorCode.INVALID_ARGUMENT, "'data' must be a string");
        requireReady("encrypt");
        return sdk(b -> b.encrypt(data));
    }

    public String decrypt(String data) throws WS1Exception {
        if (data == null) throw new WS1Exception(WS1ErrorCode.INVALID_ARGUMENT, "'data' must be a string");
        requireReady("decrypt");
        // The SDK locked the app (passcode, inactivity): page scripts must not read protected data.
        if (isLocked()) throw new WS1Exception(WS1ErrorCode.SDK_ERROR, "decrypt is not available while the app is locked");
        return sdk(b -> b.decrypt(data));
    }

    // --- session actions ---------------------------------------------------------------------

    public void logout() throws WS1Exception {
        requireSession("logout").logout();
    }

    public void changePasscode() throws WS1Exception {
        requireSession("changePasscode").changePasscode();
    }

    public void lockSession() throws WS1Exception {
        requireSession("lockSession").lockSession();
    }

    private WS1Session requireSession(String method) throws WS1Exception {
        if (backend == null) throw new WS1Exception(WS1ErrorCode.UNAVAILABLE, NO_BACKEND_MESSAGE);
        WS1Session s = session;
        if (s == null) {
            throw new WS1Exception(WS1ErrorCode.NOT_INITIALIZED, method + " needs the app's activity to be running");
        }
        return s;
    }

    private void requireReady(String method) throws WS1Exception {
        if (backend == null) throw new WS1Exception(WS1ErrorCode.UNAVAILABLE, NO_BACKEND_MESSAGE);
        if (!isReady()) {
            throw new WS1Exception(WS1ErrorCode.NOT_INITIALIZED, method + " is available after initSuccess");
        }
    }

    // --- helpers -----------------------------------------------------------------------------

    private static Map<String, Object> reasonPayload(String reason) {
        Map<String, Object> data = new HashMap<>();
        if (reason != null) data.put("reason", reason);
        return data;
    }

    static String messageOf(Throwable e) {
        String m = e.getMessage();
        if (m == null || m.isEmpty()) {
            // AirWatchSDKException carries a status code instead of a message.
            try {
                Object code = e.getClass().getMethod("getErrorCode").invoke(e);
                if (code != null) m = code.toString();
            } catch (ReflectiveOperationException | RuntimeException ignored) {
                // Not an AirWatchSDKException.
            }
        }
        return (m == null || m.isEmpty()) ? e.getClass().getSimpleName() : m;
    }

    /** A plain path, or the path of a file: URL (percent-decoded, as file plugins produce them). */
    static String localPath(String path) {
        if (!path.startsWith("file:")) return path;
        try {
            String decoded = java.net.URI.create(path).getPath();
            if (decoded != null && !decoded.isEmpty()) return decoded;
        } catch (IllegalArgumentException ignored) {
            // Not a valid URI (for example an unencoded space): use the text after the scheme.
        }
        return path.startsWith("file://") ? path.substring("file://".length()) : path.substring("file:".length());
    }

    private static void requireNonEmpty(String value, String name) throws WS1Exception {
        if (value == null || value.isEmpty()) {
            throw new WS1Exception(WS1ErrorCode.INVALID_ARGUMENT, "'" + name + "' must be a non-empty string");
        }
    }
}
