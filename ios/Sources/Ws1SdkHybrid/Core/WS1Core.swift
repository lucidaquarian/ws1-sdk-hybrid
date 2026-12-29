import AWSDK
import Foundation
import UIKit

/// Runtime-independent access to the Workspace ONE iOS SDK (AWSDK), shared by the Capacitor
/// and the Cordova adapters.
///
/// Every method must be called on the main thread; completions are also called on the main
/// thread. The adapters call `setUp()` when the plugin loads, which configures `AWController`
/// and starts it each time the app becomes active, as the SDK expects.
public final class WS1Core: NSObject {
    public static let shared = WS1Core()

    /// Info.plist key naming the URL scheme the SDK's apps (Intelligent Hub, ...) call back on.
    public static let callbackSchemeKey = "WS1SdkCallbackScheme"
    /// Suffix of the default callback scheme, `<bundle id>.awsdkcallback`.
    public static let callbackSchemeSuffix = ".awsdkcallback"

    public let events = WS1EventHub()

    private var configured = false
    private var setUpError: WS1Error?
    private var ready = false
    /// The error of the last initial check, until a later check succeeds or initialize() reports it.
    private var lastInitError: WS1Error?
    private var pendingInit: [(WS1Error?) -> Void] = []
    /// True from `controller.start()` until the SDK reports the result of that check.
    private var checking = false
    private var documentController: UIDocumentInteractionController?
    private let loader = WS1URLLoader()

    private var controller: AWController { AWController.clientInstance() }

    // MARK: - Set-up and initialization

    /// Configures `AWController` (callback scheme, delegate) once, and starts it now if the app
    /// is active, otherwise as soon as it becomes active. Safe to call repeatedly.
    public func setUp() {
        guard !configured, setUpError == nil else { return }
        guard let scheme = WS1Core.resolveCallbackScheme() else {
            setUpError = WS1Error(
                .unavailable,
                "No callback URL scheme for the Workspace ONE SDK: register a URL scheme for the app "
                    + "(for example <bundle id>\(WS1Core.callbackSchemeSuffix)) and, if it does not end with "
                    + "\(WS1Core.callbackSchemeSuffix), name it in the Info.plist key \(WS1Core.callbackSchemeKey) "
                    + "(see the ws1-sdk-hybrid README)")
            return
        }
        configured = true
        controller.callbackScheme = scheme
        controller.delegate = self
        NotificationCenter.default.addObserver(
            self, selector: #selector(applicationDidBecomeActive),
            name: UIApplication.didBecomeActiveNotification, object: nil)
        if UIApplication.shared.applicationState == .active {
            startCheck()
        }
    }

    @objc private func applicationDidBecomeActive() {
        startCheck()
    }

    private func startCheck() {
        checking = true
        controller.start()
    }

    /// The scheme named in Info.plist, else the first registered scheme ending in
    /// `.awsdkcallback`.
    static func resolveCallbackScheme(bundle: Bundle = .main) -> String? {
        if let named = bundle.object(forInfoDictionaryKey: callbackSchemeKey) as? String, !named.isEmpty {
            return named
        }
        let types = bundle.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]] ?? []
        for type in types {
            for scheme in type["CFBundleURLSchemes"] as? [String] ?? []
            where scheme.lowercased().hasSuffix(callbackSchemeSuffix) {
                return scheme
            }
        }
        return nil
    }

    /// Completes once the SDK's initial check has finished: succeeds after initSuccess, fails
    /// after initFailure. Safe to call repeatedly. If the check already failed before this call
    /// (for example before JavaScript was ready), fails at once with that error and asks the SDK
    /// to check again, so a later call waits for the new result.
    public func initialize(_ done: @escaping (WS1Error?) -> Void) {
        setUp()
        if let error = setUpError {
            events.emit("initFailure", ["reason": error.message])
            done(error)
            return
        }
        if ready {
            done(nil)
            return
        }
        if let error = lastInitError {
            lastInitError = nil
            done(error)
            startCheck()
            return
        }
        pendingInit.append(done)
        // A call after a failed check that earlier calls were waiting for: no check is running,
        // so start one rather than wait for the app to become active again.
        if !checking && UIApplication.shared.applicationState == .active {
            startCheck()
        }
    }

    public var isReady: Bool { ready }

    /// Passes a URL the app was opened with to the SDK. Returns true if it was the SDK's.
    @discardableResult
    public func handleOpenURL(_ url: URL, sourceApplication: String?) -> Bool {
        guard configured else { return false }
        return controller.handleOpenURL(url, fromApplication: sourceApplication)
    }

    private func finishInitialCheck(_ error: NSError?) {
        checking = false
        let waiting = pendingInit
        pendingInit.removeAll()
        if let error = error {
            let failure = WS1Error.sdk(error, "SDK initialization failed")
            events.emit("initFailure", ["reason": failure.message])
            // Kept for an initialize() call that comes later; already reported to the waiting ones.
            lastInitError = waiting.isEmpty ? failure : nil
            waiting.forEach { $0(failure) }
            return
        }
        lastInitError = nil
        if !ready {
            ready = true
            events.emit("initSuccess")
        }
        waiting.forEach { $0(nil) }
    }

    private func checkSetUp() -> WS1Error? {
        setUp()
        if let error = setUpError { return error }
        return nil
    }

    private func requireReady(_ method: String) -> WS1Error? {
        if let error = checkSetUp() { return error }
        return ready ? nil : WS1Error(.notInitialized, "\(method) is available after initSuccess")
    }

    private func profile() -> WS1Result<Profile> {
        if let error = checkSetUp() { return .failure(error) }
        guard let profile = controller.sdkProfile() else {
            return .failure(WS1Error(.notInitialized, "The SDK profile is not available yet (wait for initSuccess)"))
        }
        return .success(profile)
    }

    // MARK: - Connection information

    public func getGroupId(_ done: @escaping (WS1Result<String?>) -> Void) {
        userInfo { done($0.map { WS1Core.nonEmpty($0.groupID) }) }
    }

    public func getUsername(_ done: @escaping (WS1Result<String?>) -> Void) {
        if let error = checkSetUp() { return done(.failure(error)) }
        if let name = WS1Core.nonEmpty(controller.account?.username) { return done(.success(name)) }
        userInfo { done($0.map { WS1Core.nonEmpty($0.userName) }) }
    }

    /// The Device Services server as `scheme://host[:port]`.
    public func getServerName(_ done: @escaping (WS1Result<String?>) -> Void) {
        if let error = checkSetUp() { return done(.failure(error)) }
        let raw = controller.deviceServicesURL() ?? DeviceInformationController.sharedController.deviceServicesURL
        done(.success(raw.flatMap(WS1Core.serverName(from:))))
    }

    static func serverName(from raw: String) -> String? {
        guard !raw.isEmpty else { return nil }
        guard let url = URL(string: raw), let scheme = url.scheme, let host = url.host else { return raw }
        return url.port.map { "\(scheme)://\(host):\($0)" } ?? "\(scheme)://\(host)"
    }

    private func userInfo(_ done: @escaping (WS1Result<UserInformation>) -> Void) {
        if let error = checkSetUp() { return done(.failure(error)) }
        UserInformationController.sharedInstance.retrieveUserInfo { info, error in
            WS1Core.onMain {
                if let info = info {
                    done(.success(info))
                } else {
                    done(.failure(WS1Error.sdk(error, "The SDK returned no user information")))
                }
            }
        }
    }

    // MARK: - Profile settings

    /// Copy/paste out of the app is restricted only when data loss prevention is enabled.
    public func allowCopyPaste() -> WS1Result<Bool> {
        profile().map { profile -> Bool in
            guard let restrictions = profile.restrictionsPayload, restrictions.enableDataLossPrevention else {
                return true
            }
            return restrictions.enableCopyAndPasteOut
        }
    }

    public func allowOffline() -> WS1Result<Bool> {
        profile().map { $0.offlineAccessPayload?.enableOfflineAccess ?? false }
    }

    public func restrictDocumentToApps() -> WS1Result<Bool> {
        profile().map { profile -> Bool in
            guard let restrictions = profile.restrictionsPayload else { return false }
            return restrictions.enableDataLossPrevention && restrictions.restrictDocumentToApps
        }
    }

    public func getAllowedApplications() -> WS1Result<[String]> {
        profile().map { $0.restrictionsPayload?.allowedApplications ?? [] }
    }

    public func getCustomSettings() -> WS1Result<String?> {
        profile().map { $0.customPayload?.settings }
    }

    // MARK: - Device and app state

    public func isCompromised(_ done: @escaping (WS1Result<Bool>) -> Void) {
        if let error = checkSetUp() { return done(.failure(error)) }
        DeviceInformationController.sharedController.refreshDeviceCompromisedStatus { compromised, _, _ in
            WS1Core.onMain { done(.success(compromised)) }
        }
    }

    /// True when the app is compliant, or when no compliance policy applies to it.
    public func isCompliant(_ done: @escaping (WS1Result<Bool>) -> Void) {
        if let error = checkSetUp() { return done(.failure(error)) }
        let evaluator = ComplianceEvaluationController()
        evaluator.evaluateComplianceStatus { result in
            withExtendedLifetime(evaluator) {}
            WS1Core.onMain { done(.success(result != .noncompliant)) }
        }
    }

    public func isEnrolled(_ done: @escaping (WS1Result<Bool>) -> Void) {
        if let error = checkSetUp() { return done(.failure(error)) }
        controller.queryDeviceEnrollmentStatus { enrolled, error in
            WS1Core.onMain {
                if let error = error {
                    done(.failure(WS1Error.sdk(error, "Could not query the enrollment status")))
                } else {
                    done(.success(enrolled))
                }
            }
        }
    }

    // MARK: - Actions

    /// Registers the app's APNs device token (hex string) with the SDK.
    public func registerPushToken(_ token: String?) -> WS1Result<Void> {
        guard let token = token, !token.isEmpty else {
            return .failure(WS1Error(.invalidArgument, "'token' must be a non-empty string"))
        }
        if let error = checkSetUp() { return .failure(error) }
        controller.APNSToken = token
        return .success(())
    }

    /// Shows the "open in" menu for a local file (plain path or file:// URL).
    public func openFile(_ path: String?, from viewController: UIViewController?) -> WS1Result<Void> {
        guard let path = path, !path.isEmpty else {
            return .failure(WS1Error(.invalidArgument, "'path' must be a non-empty string"))
        }
        let url = WS1Core.fileURL(path)
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: url.path, isDirectory: &isDirectory), !isDirectory.boolValue else {
            return .failure(WS1Error(.fileNotFound, "No file at \(path)"))
        }
        if let error = checkSetUp() { return .failure(error) }
        guard let view = viewController?.view else {
            return .failure(WS1Error(.notInitialized, "openFile needs the app's view to be loaded"))
        }
        let document = UIDocumentInteractionController(url: url)
        documentController = document
        let anchor = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        guard document.presentOptionsMenu(from: anchor, in: view, animated: true) else {
            documentController = nil
            return .failure(WS1Error(.sdkError, "No app can open \(url.lastPathComponent)"))
        }
        return .success(())
    }

    static func fileURL(_ path: String) -> URL {
        if path.hasPrefix("file://"), let url = URL(string: path) ?? URL(string: path.addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? "") {
            return url
        }
        return URL(fileURLWithPath: path)
    }

    /// Starts loading a URL through the SDK's authentication handling; the result arrives as
    /// loadSuccess (response body as UTF-8 text) or loadFailure.
    public func loadURL(_ urlString: String?) -> WS1Result<Void> {
        // Only web URLs: URLSession also reads file: URLs, which would hand the app's own
        // files to page scripts.
        guard let urlString = urlString, let url = URL(string: urlString),
              let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http", url.host != nil else {
            return .failure(WS1Error(.invalidArgument, "'url' must be an absolute http or https URL"))
        }
        if let error = checkSetUp() { return .failure(error) }
        loader.load(url) { [weak self] result in
            WS1Core.onMain {
                switch result {
                case .success(let body):
                    self?.events.emit("loadSuccess", ["response": body.map { $0 as Any } ?? NSNull()])
                case .failure(let message):
                    self?.events.emit("loadFailure", ["error": message.message])
                }
            }
        }
        return .success(())
    }

    /// Encrypts UTF-8 text with the SDK-managed key; returns base64.
    public func encrypt(_ text: String?) -> WS1Result<String> {
        guard let text = text else { return .failure(WS1Error(.invalidArgument, "'data' must be a string")) }
        if let error = requireReady("encrypt") { return .failure(error) }
        do {
            return .success(try controller.encrypt(Data(text.utf8)).base64EncodedString())
        } catch {
            return .failure(WS1Error.sdk(error, "Encryption failed"))
        }
    }

    /// Decrypts base64 produced by `encrypt`.
    public func decrypt(_ encoded: String?) -> WS1Result<String> {
        guard let encoded = encoded else { return .failure(WS1Error(.invalidArgument, "'data' must be a string")) }
        guard let data = Data(base64Encoded: encoded) else {
            return .failure(WS1Error(.invalidArgument, "'data' is not base64"))
        }
        if let error = requireReady("decrypt") { return .failure(error) }
        do {
            let plain = try controller.decrypt(data)
            guard let text = String(data: plain, encoding: .utf8) else {
                return .failure(WS1Error(.sdkError, "Decrypted data is not UTF-8 text"))
            }
            return .success(text)
        } catch {
            return .failure(WS1Error.sdk(error, "Decryption failed (not produced by encrypt, or the key changed)"))
        }
    }

    /// logout, changePasscode and lockSession exist only in the Android SDK.
    public func androidOnly(_ method: String) -> WS1Error {
        WS1Error(.unsupportedPlatform, "\(method) is only available on Android")
    }

    // MARK: - Helpers

    static func nonEmpty(_ value: String?) -> String? {
        guard let value = value, !value.isEmpty else { return nil }
        return value
    }

    static func onMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread { block() } else { DispatchQueue.main.async(execute: block) }
    }
}

// MARK: - AWControllerDelegate

extension WS1Core: AWControllerDelegate {
    public func controllerDidFinishInitialCheck(error: NSError?) {
        WS1Core.onMain { self.finishInitialCheck(error) }
    }

    public func controllerDidWipeCurrentUserData() {
        WS1Core.onMain { self.events.emit("wipe") }
    }

    public func controllerDidLockDataAccess() {
        WS1Core.onMain { self.events.emit("lock") }
    }

    public func controllerDidUnlockDataAccess() {
        WS1Core.onMain { self.events.emit("unlock") }
    }

    public func applicationShouldStopNetworkActivity(reason: NetworkActivityStatus) {
        WS1Core.onMain { self.events.emit("stopNetworkActivity", ["status": reason.rawValue]) }
    }

    public func applicationCanResumeNetworkActivity() {
        WS1Core.onMain { self.events.emit("resumeNetworkActivity") }
    }
}
