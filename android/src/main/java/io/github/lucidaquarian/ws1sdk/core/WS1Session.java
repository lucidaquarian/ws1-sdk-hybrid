package io.github.lucidaquarian.ws1sdk.core;

/**
 * Session actions of the SDK activity delegate that is attached to the app's current
 * activity. Registered with {@link WS1Core#setSession} by the activity lifecycle bridge.
 */
public interface WS1Session {
    void logout();

    void changePasscode();

    void lockSession();
}
