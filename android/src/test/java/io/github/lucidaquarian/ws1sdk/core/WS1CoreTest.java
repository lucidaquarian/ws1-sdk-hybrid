package io.github.lucidaquarian.ws1sdk.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import android.app.Activity;

import org.junit.Before;
import org.junit.Test;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

public class WS1CoreTest {
    private WS1Core core;
    private FakeBackend backend;
    private final List<String> events = new ArrayList<>();
    private final List<Map<String, Object>> payloads = new ArrayList<>();

    @Before
    public void setUp() {
        core = new WS1Core(Runnable::run);
        backend = new FakeBackend();
        core.events().attach((name, data) -> {
            events.add(name);
            payloads.add(data);
        });
    }

    private static class Result {
        boolean success;
        WS1Exception error;
        int calls;
    }

    private Result initialize() {
        Result r = new Result();
        core.initialize(new WS1Core.Callback<Void>() {
            @Override
            public void onSuccess(Void value) {
                r.success = true;
                r.calls++;
            }

            @Override
            public void onError(WS1Exception error) {
                r.error = error;
                r.calls++;
            }
        });
        return r;
    }

    private static WS1ErrorCode codeOf(ThrowingRunnable r) {
        try {
            r.run();
        } catch (WS1Exception e) {
            return e.getCode();
        }
        fail("expected WS1Exception");
        return null;
    }

    private interface ThrowingRunnable {
        void run() throws WS1Exception;
    }

    @Test
    public void withoutBackendEverythingIsUnavailable() {
        Result r = initialize();
        assertEquals(WS1ErrorCode.UNAVAILABLE, r.error.getCode());
        assertTrue(r.error.getMessage().contains("Ws1Application"));
        assertEquals(WS1ErrorCode.UNAVAILABLE, codeOf(core::getGroupId));
        assertEquals(WS1ErrorCode.UNAVAILABLE, codeOf(core::logout));
        assertEquals(WS1ErrorCode.UNAVAILABLE, codeOf(() -> core.encrypt("x")));
    }

    @Test
    public void initializeResolvesImmediatelyWhenSdkIsReady() {
        backend.ready = true;
        core.setBackend(backend);
        Result r = initialize();
        assertTrue(r.success);
        assertEquals(Arrays.asList("initSuccess"), events);
        Result again = initialize();
        assertTrue(again.success);
        assertEquals("initSuccess is emitted once", 1, events.size());
        assertEquals(1, backend.starts);
    }

    @Test
    public void initializeWaitsForTheSdkFlow() {
        core.setBackend(backend);
        Result r = initialize();
        assertEquals(0, r.calls);
        core.notifyReady();
        assertTrue(r.success);
        assertEquals(1, r.calls);
        core.notifyReady();
        assertEquals(Arrays.asList("initSuccess"), events);
    }

    @Test
    public void readyFoundByALaterCallAlsoCompletesWaitingCalls() {
        core.setBackend(backend);
        Result first = initialize();
        assertEquals(0, first.calls);
        backend.ready = true;
        Result second = initialize();
        assertTrue(second.success);
        assertTrue("the earlier call is not left waiting", first.success);
        core.notifyReady();
        assertEquals(1, first.calls);
        assertEquals(Arrays.asList("initSuccess"), events);
    }

    @Test
    public void gettersDoNotRepeatInitFailure() {
        backend.startError = new IllegalStateException("Hub not installed");
        core.setBackend(backend);
        assertEquals(WS1ErrorCode.SDK_ERROR, codeOf(core::getGroupId));
        assertEquals(WS1ErrorCode.SDK_ERROR, codeOf(core::getUsername));
        assertTrue(events.isEmpty());
        initialize();
        assertEquals(Arrays.asList("initFailure"), events);
    }

    @Test
    public void decryptIsRefusedWhileLocked() throws WS1Exception {
        backend.ready = true;
        core.setBackend(backend);
        initialize();
        core.markLocked();
        assertEquals(WS1ErrorCode.SDK_ERROR, codeOf(() -> core.decrypt("x")));
        core.markUnlocked();
        core.decrypt("x");
    }

    @Test
    public void startFailureIsReportedAndRetried() {
        backend.startError = new IllegalStateException("Hub not installed");
        core.setBackend(backend);
        Result r = initialize();
        assertEquals(WS1ErrorCode.SDK_ERROR, r.error.getCode());
        assertEquals("Hub not installed", r.error.getMessage());
        assertEquals(Arrays.asList("initFailure"), events);

        backend.startError = null;
        backend.ready = true;
        assertTrue(initialize().success);
        assertEquals(2, backend.starts);
    }

    @Test
    public void gettersStartTheSdkAndWrapErrors() throws WS1Exception {
        core.setBackend(backend);
        assertEquals("grp", core.getGroupId());
        assertEquals("user", core.getUsername());
        assertEquals("srv", core.getServerName());
        assertTrue(core.allowCopyPaste());
        assertFalse(core.allowOffline());
        assertEquals(Arrays.asList("a", "b"), core.getAllowedApplications());
        assertNull(core.getCustomSettings());
        assertEquals(1, backend.starts);

        backend.allowed = null;
        assertEquals(0, core.getAllowedApplications().size());

        backend.callError = new Exception("boom");
        WS1ErrorCode code = codeOf(core::isCompliant);
        assertEquals(WS1ErrorCode.SDK_ERROR, code);
    }

    @Test
    public void exceptionWithoutMessageUsesItsErrorCode() {
        assertEquals("SDK_NOT_ENROLLED", WS1Core.messageOf(new CodedException()));
        assertEquals("IllegalStateException", WS1Core.messageOf(new IllegalStateException()));
    }

    @Test
    public void argumentsAreValidatedBeforeTheSdk() {
        core.setBackend(backend);
        assertEquals(WS1ErrorCode.INVALID_ARGUMENT, codeOf(() -> core.registerPushToken("")));
        assertEquals(WS1ErrorCode.INVALID_ARGUMENT, codeOf(() -> core.openFile(null, null)));
        assertEquals(WS1ErrorCode.FILE_NOT_FOUND, codeOf(() -> core.openFile(null, "/no/such/file.pdf")));
        assertEquals(WS1ErrorCode.INVALID_ARGUMENT, codeOf(() -> core.encrypt(null)));
        assertEquals(WS1ErrorCode.UNSUPPORTED_PLATFORM, codeOf(() -> core.loadURL("https://x")));
        assertEquals(0, backend.starts);
    }

    @Test
    public void openFileAcceptsFileUrls() throws Exception {
        core.setBackend(backend);
        File f = File.createTempFile("ws1", ".pdf");
        f.deleteOnExit();
        // No activity: the path is resolved first, then the missing activity is reported.
        assertEquals(WS1ErrorCode.NOT_INITIALIZED, codeOf(() -> core.openFile(null, "file://" + f.getPath())));
    }

    @Test
    public void fileUrlsAreDecoded() {
        assertEquals("/data/files/My Doc.pdf", WS1Core.localPath("file:///data/files/My%20Doc.pdf"));
        assertEquals("/data/files/r\u00e9sum\u00e9.pdf", WS1Core.localPath("file:///data/files/r%C3%A9sum%C3%A9.pdf"));
        assertEquals("/data/files/My Doc.pdf", WS1Core.localPath("file:///data/files/My Doc.pdf"));
        assertEquals("/data/files/a.pdf", WS1Core.localPath("/data/files/a.pdf"));
    }

    @Test
    public void lockIsEmittedOncePerLock() {
        core.markLocked();
        core.markLocked();
        assertTrue(core.isLocked());
        core.markUnlocked();
        core.markUnlocked();
        assertEquals(Arrays.asList("lock", "unlock"), events);
    }

    @Test
    public void cryptoNeedsInitSuccess() throws WS1Exception {
        core.setBackend(backend);
        assertEquals(WS1ErrorCode.NOT_INITIALIZED, codeOf(() -> core.encrypt("x")));
        core.notifyReady();
        assertEquals("enc(x)", core.encrypt("x"));
        assertEquals("dec(y)", core.decrypt("y"));
    }

    @Test
    public void logoutAndWipeWaitForTheNextLogin() throws WS1Exception {
        core.setBackend(backend);
        core.notifyReady();
        core.setSession(new FakeSession());
        core.logout();
        assertFalse(core.isReady());
        assertEquals(WS1ErrorCode.NOT_INITIALIZED, codeOf(() -> core.encrypt("x")));
        Result r = initialize();
        assertEquals(0, r.calls);
        core.notifyReady();
        assertTrue(r.success);
        core.emitWipe();
        assertFalse(core.isReady());
        assertEquals(Arrays.asList("initSuccess", "initSuccess", "wipe"), events);
    }

    @Test
    public void sessionActionsNeedAnActivity() throws WS1Exception {
        core.setBackend(backend);
        assertEquals(WS1ErrorCode.NOT_INITIALIZED, codeOf(core::lockSession));
        List<String> actions = new ArrayList<>();
        WS1Session session = new WS1Session() {
            @Override
            public void logout() {
                actions.add("logout");
            }

            @Override
            public void changePasscode() {
                actions.add("changePasscode");
            }

            @Override
            public void lockSession() {
                actions.add("lockSession");
            }
        };
        core.setSession(session);
        core.logout();
        core.changePasscode();
        core.lockSession();
        assertEquals(Arrays.asList("logout", "changePasscode", "lockSession"), actions);

        core.clearSession(new FakeSession());
        core.lockSession();
        core.clearSession(session);
        assertEquals(WS1ErrorCode.NOT_INITIALIZED, codeOf(core::lockSession));
    }

    @Test
    public void lifecycleEventsAreEmitted() {
        core.emitLock();
        core.emitUnlock();
        core.emitWipe();
        core.emitStopNetworkActivity(3);
        core.emitResumeNetworkActivity();
        assertEquals(Arrays.asList("lock", "unlock", "wipe", "stopNetworkActivity", "resumeNetworkActivity"), events);
        assertEquals(3, payloads.get(3).get("status"));
    }

    private static class CodedException extends Exception {
        private static final long serialVersionUID = 1L;

        @SuppressWarnings("unused")
        public String getErrorCode() {
            return "SDK_NOT_ENROLLED";
        }
    }

    private static class FakeSession implements WS1Session {
        @Override
        public void logout() {}

        @Override
        public void changePasscode() {}

        @Override
        public void lockSession() {}
    }

    private static class FakeBackend implements WS1Backend {
        int starts;
        boolean ready;
        Exception startError;
        Exception callError;
        List<String> allowed = Arrays.asList("a", "b");

        private void check() throws Exception {
            if (callError != null) throw callError;
        }

        @Override
        public void start() throws Exception {
            starts++;
            if (startError != null) throw startError;
        }

        @Override
        public boolean isReady() {
            return ready;
        }

        @Override
        public String getGroupId() throws Exception {
            check();
            return "grp";
        }

        @Override
        public String getUsername() throws Exception {
            check();
            return "user";
        }

        @Override
        public String getServerName() throws Exception {
            check();
            return "srv";
        }

        @Override
        public boolean allowCopyPaste() throws Exception {
            check();
            return true;
        }

        @Override
        public boolean allowOffline() throws Exception {
            check();
            return false;
        }

        @Override
        public boolean restrictDocumentToApps() throws Exception {
            check();
            return true;
        }

        @Override
        public List<String> getAllowedApplications() throws Exception {
            check();
            return allowed;
        }

        @Override
        public String getCustomSettings() throws Exception {
            check();
            return null;
        }

        @Override
        public boolean isCompromised() throws Exception {
            check();
            return false;
        }

        @Override
        public boolean isCompliant() throws Exception {
            check();
            return true;
        }

        @Override
        public boolean isEnrolled() throws Exception {
            check();
            return true;
        }

        @Override
        public void registerPushToken(String token) throws Exception {
            check();
        }

        @Override
        public void openFile(Activity activity, String path) throws Exception {
            check();
        }

        @Override
        public String encrypt(String plain) throws Exception {
            check();
            return "enc(" + plain + ")";
        }

        @Override
        public String decrypt(String encoded) throws Exception {
            check();
            return "dec(" + encoded + ")";
        }
    }
}
