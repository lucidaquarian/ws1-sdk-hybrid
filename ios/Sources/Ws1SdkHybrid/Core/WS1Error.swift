import Foundation

/// Error codes shared with the JavaScript API (WS1ErrorCode in src/definitions.ts).
public enum WS1ErrorCode: String {
    case unavailable = "UNAVAILABLE"
    case unsupportedPlatform = "UNSUPPORTED_PLATFORM"
    case notInitialized = "NOT_INITIALIZED"
    case invalidArgument = "INVALID_ARGUMENT"
    case fileNotFound = "FILE_NOT_FOUND"
    case sdkError = "SDK_ERROR"
    case notImplemented = "NOT_IMPLEMENTED"
}

/// Error passed to the adapters, which reject the JavaScript call with `code` and `message`.
public struct WS1Error: Error {
    public let code: WS1ErrorCode
    public let message: String

    public init(_ code: WS1ErrorCode, _ message: String) {
        self.code = code
        self.message = message
    }

    /// Wraps an error reported by the SDK.
    static func sdk(_ error: Error?, _ fallback: String) -> WS1Error {
        guard let error = error else { return WS1Error(.sdkError, fallback) }
        let text = (error as NSError).localizedDescription
        return WS1Error(.sdkError, text.isEmpty ? fallback : text)
    }
}

public typealias WS1Result<T> = Result<T, WS1Error>
