package io.github.lucidaquarian.ws1sdk.core;

/** Failure reported to JavaScript as { code, message }. */
public class WS1Exception extends Exception {
    private static final long serialVersionUID = 1L;

    private final WS1ErrorCode code;

    public WS1Exception(WS1ErrorCode code, String message) {
        super(message);
        this.code = code;
    }

    public WS1Exception(WS1ErrorCode code, String message, Throwable cause) {
        super(message, cause);
        this.code = code;
    }

    public WS1ErrorCode getCode() {
        return code;
    }

    public static WS1Exception notImplemented(String method) {
        return new WS1Exception(WS1ErrorCode.NOT_IMPLEMENTED, method + " is not implemented yet");
    }
}
