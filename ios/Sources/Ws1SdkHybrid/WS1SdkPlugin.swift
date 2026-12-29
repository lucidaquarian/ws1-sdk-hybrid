import Capacitor
import Foundation
import UIKit

/// Capacitor adapter. Method names match WS1SdkPlugin in src/definitions.ts. Every call is
/// handed to WS1Core on the main thread.
@objc(WS1SdkPlugin)
public class WS1SdkPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "WS1SdkPlugin"
    public let jsName = "WS1Sdk"
    public let pluginMethods: [CAPPluginMethod] = [
        "initialize", "getGroupId", "getUsername", "getServerName", "allowCopyPaste", "allowOffline",
        "restrictDocumentToApps", "getAllowedApplications", "getCustomSettings", "isCompromised",
        "isCompliant", "isEnrolled", "registerPushToken", "openFile", "loadURL", "encrypt", "decrypt",
        "logout", "changePasscode", "lockSession",
    ].map { CAPPluginMethod(name: $0, returnType: CAPPluginReturnPromise) }

    private let core = WS1Core.shared
    private var sinkToken: UUID?
    /// Events for which JavaScript has no listener yet. Used on the main thread only.
    private var pending = WS1PendingEvents()

    override public func load() {
        NotificationCenter.default.addObserver(
            self, selector: #selector(handleOpenURL(_:)), name: .capacitorOpenURL, object: nil)
        WS1Core.onMain { [weak self] in
            guard let self = self else { return }
            self.sinkToken = self.core.events.attach { [weak self] name, data in
                self?.deliver(name, data)
            }
            self.core.setUp()
        }
    }

    /// Sends an event to the JavaScript listeners, or keeps it until the first listener for it
    /// is added (not Capacitor's retainUntilConsumed, which keeps every event without limit and
    /// would replay a lock that an unlock has since made stale). Main thread.
    private func deliver(_ name: String, _ data: [String: Any]) {
        guard hasListeners(name) else {
            pending.add(name, data)
            return
        }
        // A listener added on Capacitor's queue whose waiting events are not sent yet.
        flushPending(name)
        pending.supersede(name)
        notifyListeners(name, data: data)
    }

    private func flushPending(_ name: String) {
        for data in pending.take(name) { notifyListeners(name, data: data) }
    }

    override public func addListener(_ call: CAPPluginCall) {
        super.addListener(call)
        guard let name = call.getString("eventName") else { return }
        WS1Core.onMain { [weak self] in self?.flushPending(name) }
    }

    deinit {
        NotificationCenter.default.removeObserver(self)
        let token = sinkToken
        let core = self.core
        WS1Core.onMain { core.events.detach(token) }
    }

    @objc private func handleOpenURL(_ notification: Notification) {
        guard let object = notification.object as? [String: Any], let url = object["url"] as? URL else { return }
        let options = object["options"] as? [UIApplication.OpenURLOptionsKey: Any]
        let source = options?[.sourceApplication] as? String
        WS1Core.onMain { self.core.handleOpenURL(url, sourceApplication: source) }
    }

    // MARK: - Helpers

    private func onMain(_ block: @escaping () -> Void) {
        DispatchQueue.main.async(execute: block)
    }

    private static func reject(_ call: CAPPluginCall, _ error: WS1Error) {
        call.reject(error.message, error.code.rawValue)
    }

    private static func settle<T>(_ call: CAPPluginCall, _ result: WS1Result<T>, _ encode: (T) -> PluginCallResultData) {
        switch result {
        case .success(let value): call.resolve(encode(value))
        case .failure(let error): reject(call, error)
        }
    }

    private static func value(_ call: CAPPluginCall, _ result: WS1Result<String?>) {
        settle(call, result) { ["value": $0.map { $0 as Any } ?? NSNull()] }
    }

    private static func value(_ call: CAPPluginCall, _ result: WS1Result<Bool>) {
        settle(call, result) { ["value": $0] }
    }

    private static func done(_ call: CAPPluginCall, _ result: WS1Result<Void>) {
        settle(call, result) { _ in [:] }
    }

    // MARK: - Methods

    @objc func initialize(_ call: CAPPluginCall) {
        onMain {
            self.core.initialize { error in
                if let error = error { WS1SdkPlugin.reject(call, error) } else { call.resolve() }
            }
        }
    }

    @objc func getGroupId(_ call: CAPPluginCall) {
        onMain { self.core.getGroupId { WS1SdkPlugin.value(call, $0) } }
    }

    @objc func getUsername(_ call: CAPPluginCall) {
        onMain { self.core.getUsername { WS1SdkPlugin.value(call, $0) } }
    }

    @objc func getServerName(_ call: CAPPluginCall) {
        onMain { self.core.getServerName { WS1SdkPlugin.value(call, $0) } }
    }

    @objc func allowCopyPaste(_ call: CAPPluginCall) {
        onMain { WS1SdkPlugin.value(call, self.core.allowCopyPaste()) }
    }

    @objc func allowOffline(_ call: CAPPluginCall) {
        onMain { WS1SdkPlugin.value(call, self.core.allowOffline()) }
    }

    @objc func restrictDocumentToApps(_ call: CAPPluginCall) {
        onMain { WS1SdkPlugin.value(call, self.core.restrictDocumentToApps()) }
    }

    @objc func getAllowedApplications(_ call: CAPPluginCall) {
        onMain { WS1SdkPlugin.settle(call, self.core.getAllowedApplications()) { ["applications": $0] } }
    }

    @objc func getCustomSettings(_ call: CAPPluginCall) {
        onMain { WS1SdkPlugin.value(call, self.core.getCustomSettings()) }
    }

    @objc func isCompromised(_ call: CAPPluginCall) {
        onMain { self.core.isCompromised { WS1SdkPlugin.value(call, $0) } }
    }

    @objc func isCompliant(_ call: CAPPluginCall) {
        onMain { self.core.isCompliant { WS1SdkPlugin.value(call, $0) } }
    }

    @objc func isEnrolled(_ call: CAPPluginCall) {
        onMain { self.core.isEnrolled { WS1SdkPlugin.value(call, $0) } }
    }

    @objc func registerPushToken(_ call: CAPPluginCall) {
        let token = call.getString("token")
        onMain { WS1SdkPlugin.done(call, self.core.registerPushToken(token)) }
    }

    @objc func openFile(_ call: CAPPluginCall) {
        let path = call.getString("path")
        onMain { WS1SdkPlugin.done(call, self.core.openFile(path, from: self.bridge?.viewController)) }
    }

    @objc func loadURL(_ call: CAPPluginCall) {
        let url = call.getString("url")
        onMain { WS1SdkPlugin.done(call, self.core.loadURL(url)) }
    }

    @objc func encrypt(_ call: CAPPluginCall) {
        let data = call.getString("data")
        onMain { WS1SdkPlugin.settle(call, self.core.encrypt(data)) { ["value": $0] } }
    }

    @objc func decrypt(_ call: CAPPluginCall) {
        let data = call.getString("data")
        onMain { WS1SdkPlugin.settle(call, self.core.decrypt(data)) { ["value": $0] } }
    }

    @objc func logout(_ call: CAPPluginCall) {
        WS1SdkPlugin.reject(call, core.androidOnly("logout"))
    }

    @objc func changePasscode(_ call: CAPPluginCall) {
        WS1SdkPlugin.reject(call, core.androidOnly("changePasscode"))
    }

    @objc func lockSession(_ call: CAPPluginCall) {
        WS1SdkPlugin.reject(call, core.androidOnly("lockSession"))
    }
}
