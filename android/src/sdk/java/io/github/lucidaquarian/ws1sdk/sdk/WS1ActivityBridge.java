package io.github.lucidaquarian.ws1sdk.sdk;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.MotionEvent;

import com.airwatch.login.SDKBaseActivityDelegate;
import com.airwatch.login.SDKGatewayActivityDelegate;

import io.github.lucidaquarian.ws1sdk.core.WS1Core;
import io.github.lucidaquarian.ws1sdk.core.WS1Session;

/**
 * Connects one activity (Capacitor's or Cordova's MainActivity) to the Workspace ONE SDK:
 * forwards its lifecycle, input and activity results to the SDK's activity delegate, which
 * runs the login flow, the passcode lock and the inactivity timeout. Reports lock, unlock and
 * readiness to {@link WS1Core}, and serves the session actions (logout, changePasscode,
 * lockSession) for the JavaScript API.
 *
 * <p>Used by Ws1BridgeActivity (Capacitor) and Ws1CordovaActivity (Cordova). Every method
 * must be called on the main thread from the matching activity callback.
 */
public final class WS1ActivityBridge implements SDKBaseActivityDelegate.Callback, WS1Session {
    private final Activity activity;
    private final WS1Core core = WS1Core.getInstance();
    private SDKGatewayActivityDelegate delegate;
    private boolean locked;

    public WS1ActivityBridge(Activity activity) {
        this.activity = activity;
    }

    public void onCreate(Bundle savedInstanceState) {
        delegate = new SDKGatewayActivityDelegate(activity, this);
        delegate.onCreate(savedInstanceState);
        core.setSession(this);
    }

    public void onStart() {
        delegate.onStart();
    }

    public void onResume() {
        core.setSession(this);
        // Sends the user to the SDK's splash / login screen if the SDK is not ready yet.
        delegate.onResume();
        SdkState.watch(core);
        if (delegate.isAppReady() && SdkState.isConfigured()) {
            core.notifyReady();
            if (locked && delegate.isSessionValid()) {
                locked = false;
                core.emitUnlock();
            }
        }
    }

    public void onPause() {
        delegate.onPause();
    }

    public void onStop() {
        delegate.onStop();
    }

    public void onDestroy() {
        delegate.onDestroy();
        core.clearSession(this);
    }

    public void onNewIntent(Intent intent) {
        delegate.onNewIntent(intent);
    }

    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        delegate.onActivityResult(requestCode, resultCode, data);
    }

    /** User interaction resets the SDK's inactivity timer. */
    public void dispatchTouchEvent(MotionEvent event) {
        if (delegate != null) delegate.dispatchTouchEvent(event);
    }

    public void dispatchKeyEvent(KeyEvent event) {
        if (delegate != null) delegate.dispatchKeyEvent(event);
    }

    public void dispatchGenericMotionEvent(MotionEvent event) {
        if (delegate != null) delegate.dispatchGenericMotionEvent(event);
    }

    // --- SDKBaseActivityDelegate.Callback --------------------------------------------------------

    @Override
    public void onTimeOut(SDKBaseActivityDelegate d) {
        markLocked();
    }

    private void markLocked() {
        if (locked) return;
        locked = true;
        core.emitLock();
    }

    // --- WS1Session (called from the adapters' threads) ----------------------------------------

    @Override
    public void logout() {
        activity.runOnUiThread(() -> delegate.logout());
    }

    @Override
    public void changePasscode() {
        activity.runOnUiThread(() -> delegate.changePasscode());
    }

    @Override
    public void lockSession() {
        activity.runOnUiThread(() -> {
            markLocked();
            delegate.lockSession();
        });
    }
}
