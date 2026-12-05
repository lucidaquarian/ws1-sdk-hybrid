package io.github.lucidaquarian.ws1sdk;

import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

import com.airwatch.app.AWApplication;
import com.airwatch.event.WS1AnchorEvents;
import com.airwatch.sdk.profile.AnchorAppStatus;
import com.airwatch.sdk.profile.ApplicationProfile;
import com.airwatch.sdk.shareddevice.ClearReasonCode;

import io.github.lucidaquarian.ws1sdk.core.WS1Core;
import io.github.lucidaquarian.ws1sdk.sdk.SdkBackend;

import java.security.cert.X509Certificate;

/**
 * Application class for apps that use ws1-sdk-hybrid. Use it directly
 * ({@code android:name="io.github.lucidaquarian.ws1sdk.Ws1Application"} on the
 * {@code <application>} element) or extend it.
 *
 * <p>It is the Workspace ONE SDK's {@link AWApplication}: it starts the SDK when the process
 * starts, connects it to the JavaScript API, and reports wipes as the {@code wipe} event.
 */
public class Ws1Application extends AWApplication {
    private static final String TAG = "ws1-sdk-hybrid";

    private WS1AnchorEvents eventHandler;

    /**
     * The activity the SDK opens once its login flow has finished: by default the app's
     * launcher activity (Capacitor's and Cordova's MainActivity).
     */
    @Override
    public Intent getMainActivityIntent() {
        Intent intent = getPackageManager().getLaunchIntentForPackage(getPackageName());
        if (intent == null) {
            throw new IllegalStateException("ws1-sdk-hybrid: the app has no launcher activity; override getMainActivityIntent()");
        }
        intent.setPackage(getPackageName());
        return intent;
    }

    @Override
    public void onPostCreate() {
        super.onPostCreate();
        SdkBackend.install(this);
    }

    @Override
    public void onSSLPinningRequestFailure(String host, X509Certificate certificate) {
        Log.w(TAG, "SSL pinning request failed for " + host);
    }

    @Override
    public void onSSLPinningValidationFailure(String host, X509Certificate certificate) {
        Log.w(TAG, "SSL pinning validation failed for " + host);
    }

    /** Wraps the SDK's own handler so that clear (wipe) commands also reach JavaScript. */
    @Override
    public WS1AnchorEvents getEventHandler() {
        if (eventHandler == null) eventHandler = new EventHandler(super.getEventHandler());
        return eventHandler;
    }

    private static final class EventHandler implements WS1AnchorEvents {
        private final WS1AnchorEvents base;

        EventHandler(WS1AnchorEvents base) {
            this.base = base;
        }

        @Override
        public void onClearAppDataCommandReceived(Context context, ClearReasonCode reason) {
            WS1Core.getInstance().emitWipe();
            if (base != null) base.onClearAppDataCommandReceived(context, reason);
        }

        @Override
        public void onAnchorAppCheckIn(Context context) {
            if (base != null) base.onAnchorAppCheckIn(context);
        }

        @Override
        public void onAnchorAppCheckOut(Context context) {
            if (base != null) base.onAnchorAppCheckOut(context);
        }

        @Override
        public void onApplicationConfigurationChange(Bundle bundle, Context context) {
            if (base != null) base.onApplicationConfigurationChange(bundle, context);
        }

        @Override
        public void onApplicationProfileReceived(Context context, String s, ApplicationProfile profile) {
            if (base != null) base.onApplicationProfileReceived(context, s, profile);
        }

        @Override
        public void onOGChangeStatusReceived(Context context) {
            if (base != null) base.onOGChangeStatusReceived(context);
        }

        @Override
        public void onAnchorAppStatusReceived(Context context, AnchorAppStatus status) {
            if (base != null) base.onAnchorAppStatusReceived(context, status);
        }

        @Override
        public void onAnchorAppUpgrade(Context context, boolean upgrade) {
            if (base != null) base.onAnchorAppUpgrade(context, upgrade);
        }

        @Override
        public void handleProfileReady(Context context, String a, String b, boolean c) {
            if (base != null) base.handleProfileReady(context, a, b, c);
        }

        @Override
        public void handleAutoEnrollmentStatus(int status) {
            if (base != null) base.handleAutoEnrollmentStatus(status);
        }

        @Override
        public void onEnrollmentComplete(Context context, String s) {
            if (base != null) base.onEnrollmentComplete(context, s);
        }

        @Override
        public void onLogRequest(com.airwatch.log.LogRequest request) {
            if (base != null) base.onLogRequest(request);
        }
    }
}
