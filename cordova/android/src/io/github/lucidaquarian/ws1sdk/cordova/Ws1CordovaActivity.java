package io.github.lucidaquarian.ws1sdk.cordova;

import android.content.Intent;
import android.os.Bundle;
import android.view.KeyEvent;
import android.view.MotionEvent;

import io.github.lucidaquarian.ws1sdk.sdk.WS1ActivityBridge;

import org.apache.cordova.CordovaActivity;

/**
 * Base class of the Cordova app's MainActivity. The plugin's after_prepare hook
 * (cordova/hooks/android-main-activity.js) makes the generated MainActivity extend it.
 * Connects the activity to the Workspace ONE SDK's login flow, passcode lock and
 * inactivity timeout.
 */
public class Ws1CordovaActivity extends CordovaActivity {
    private final WS1ActivityBridge ws1 = new WS1ActivityBridge(this);

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ws1.onCreate(savedInstanceState);
    }

    @Override
    public void onStart() {
        super.onStart();
        ws1.onStart();
    }

    @Override
    public void onResume() {
        super.onResume();
        ws1.onResume();
    }

    @Override
    public void onPause() {
        ws1.onPause();
        super.onPause();
    }

    @Override
    public void onStop() {
        ws1.onStop();
        super.onStop();
    }

    @Override
    public void onDestroy() {
        ws1.onDestroy();
        super.onDestroy();
    }

    @Override
    public void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        ws1.onNewIntent(intent);
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        ws1.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent event) {
        ws1.dispatchTouchEvent(event);
        return super.dispatchTouchEvent(event);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        ws1.dispatchKeyEvent(event);
        return super.dispatchKeyEvent(event);
    }

    @Override
    public boolean dispatchGenericMotionEvent(MotionEvent event) {
        ws1.dispatchGenericMotionEvent(event);
        return super.dispatchGenericMotionEvent(event);
    }
}
