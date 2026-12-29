#if canImport(Cordova)
import Cordova
#endif
import Foundation
import UIKit

/// Cordova adapter (service "WS1Sdk"). Contract with src/cordova/index.ts: each action takes
/// at most one options object, succeeds with a JSON object or no value, and fails with
/// { code, message }. Events go through one persistent "subscribeEvents" callback as
/// { event, data }. Compiled into the app together with the files of
/// ios/Sources/Ws1SdkHybrid/Core.
@objc(WS1SdkCordovaPlugin)
class WS1SdkCordovaPlugin: CDVPlugin {
    private let core = WS1Core.shared
    private var sinkToken: UUID?

    override func pluginInitialize() {
        // cordova-ios 8 posts this from its scene delegate, with "sourceApplication" and
        // "openInPlace" in userInfo. It is also posted by the app delegates (cordova-ios 7
        // without userInfo, 8 with the UIApplication options, together with the notification
        // below) and by the web view for links with custom schemes (empty userInfo): only the
        // scene delegate's is handled here, so that each URL reaches the SDK once.
        NotificationCenter.default.addObserver(
            self, selector: #selector(openURL(_:)),
            name: Notification.Name("CDVPluginHandleOpenURLNotification"), object: nil)
        // cordova-ios 7's app delegate (and 8's, in apps without scenes) posts this one with
        // { url, sourceApplication }.
        NotificationCenter.default.addObserver(
            self, selector: #selector(openURLWithSource(_:)),
            name: Notification.Name("CDVPluginHandleOpenURLWithAppSourceAndAnnotationNotification"), object: nil)
        WS1Core.onMain { self.core.setUp() }
    }

    override func onReset() {
        // The page navigated or reloaded: the JavaScript side subscribes again.
        let token = sinkToken
        sinkToken = nil
        WS1Core.onMain { self.core.events.detach(token) }
    }

    @objc private func openURL(_ notification: Notification) {
        guard let url = notification.object as? URL, let info = notification.userInfo,
              info["openInPlace"] != nil else { return }
        let source = info["sourceApplication"] as? String
        WS1Core.onMain { self.core.handleOpenURL(url, sourceApplication: source) }
    }

    @objc private func openURLWithSource(_ notification: Notification) {
        guard let data = notification.object as? [String: Any], let url = data["url"] as? URL else { return }
        let source = data["sourceApplication"] as? String
        WS1Core.onMain { self.core.handleOpenURL(url, sourceApplication: source) }
    }

    // MARK: - Helpers

    private func option(_ command: CDVInvokedUrlCommand, _ name: String) -> String? {
        let options = command.arguments.first as? [String: Any]
        return options?[name] as? String
    }

    private func send(_ command: CDVInvokedUrlCommand, _ result: CDVPluginResult) {
        commandDelegate.send(result, callbackId: command.callbackId)
    }

    private func fail(_ command: CDVInvokedUrlCommand, _ error: WS1Error) {
        send(command, CDVPluginResult(
            status: CDVCommandStatus.error,
            messageAs: ["code": error.code.rawValue, "message": error.message]))
    }

    private func settle<T>(_ command: CDVInvokedUrlCommand, _ result: WS1Result<T>, _ encode: (T) -> [String: Any]?) {
        switch result {
        case .success(let value):
            if let payload = encode(value) {
                send(command, CDVPluginResult(status: CDVCommandStatus.ok, messageAs: payload))
            } else {
                send(command, CDVPluginResult(status: CDVCommandStatus.ok))
            }
        case .failure(let error):
            fail(command, error)
        }
    }

    private func value(_ command: CDVInvokedUrlCommand, _ result: WS1Result<String?>) {
        settle(command, result) { ["value": $0.map { $0 as Any } ?? NSNull()] }
    }

    private func value(_ command: CDVInvokedUrlCommand, _ result: WS1Result<Bool>) {
        settle(command, result) { ["value": $0] }
    }

    private func done(_ command: CDVInvokedUrlCommand, _ result: WS1Result<Void>) {
        settle(command, result) { _ in nil }
    }

    private func onMain(_ block: @escaping () -> Void) {
        DispatchQueue.main.async(execute: block)
    }

    // MARK: - Actions

    @objc(subscribeEvents:)
    func subscribeEvents(_ command: CDVInvokedUrlCommand) {
        // Typed explicitly: cordova-ios 7 returns an implicitly unwrapped optional, 8 a non-optional.
        let noResult: CDVPluginResult = CDVPluginResult(status: CDVCommandStatus.noResult)
        noResult.setKeepCallbackAs(true)
        send(command, noResult)
        onMain {
            self.core.events.detach(self.sinkToken)
            self.sinkToken = self.core.events.attach { [weak self] name, data in
                let message: [String: Any] = ["event": name, "data": data]
                let result: CDVPluginResult = CDVPluginResult(status: CDVCommandStatus.ok, messageAs: message)
                result.setKeepCallbackAs(true)
                self?.send(command, result)
            }
        }
    }

    @objc(initialize:)
    func initialize(_ command: CDVInvokedUrlCommand) {
        onMain {
            self.core.initialize { error in
                if let error = error {
                    self.fail(command, error)
                } else {
                    self.send(command, CDVPluginResult(status: CDVCommandStatus.ok))
                }
            }
        }
    }

    @objc(getGroupId:)
    func getGroupId(_ command: CDVInvokedUrlCommand) {
        onMain { self.core.getGroupId { self.value(command, $0) } }
    }

    @objc(getUsername:)
    func getUsername(_ command: CDVInvokedUrlCommand) {
        onMain { self.core.getUsername { self.value(command, $0) } }
    }

    @objc(getServerName:)
    func getServerName(_ command: CDVInvokedUrlCommand) {
        onMain { self.core.getServerName { self.value(command, $0) } }
    }

    @objc(allowCopyPaste:)
    func allowCopyPaste(_ command: CDVInvokedUrlCommand) {
        onMain { self.value(command, self.core.allowCopyPaste()) }
    }

    @objc(allowOffline:)
    func allowOffline(_ command: CDVInvokedUrlCommand) {
        onMain { self.value(command, self.core.allowOffline()) }
    }

    @objc(restrictDocumentToApps:)
    func restrictDocumentToApps(_ command: CDVInvokedUrlCommand) {
        onMain { self.value(command, self.core.restrictDocumentToApps()) }
    }

    @objc(getAllowedApplications:)
    func getAllowedApplications(_ command: CDVInvokedUrlCommand) {
        onMain { self.settle(command, self.core.getAllowedApplications()) { ["applications": $0] } }
    }

    @objc(getCustomSettings:)
    func getCustomSettings(_ command: CDVInvokedUrlCommand) {
        onMain { self.value(command, self.core.getCustomSettings()) }
    }

    @objc(isCompromised:)
    func isCompromised(_ command: CDVInvokedUrlCommand) {
        onMain { self.core.isCompromised { self.value(command, $0) } }
    }

    @objc(isCompliant:)
    func isCompliant(_ command: CDVInvokedUrlCommand) {
        onMain { self.core.isCompliant { self.value(command, $0) } }
    }

    @objc(isEnrolled:)
    func isEnrolled(_ command: CDVInvokedUrlCommand) {
        onMain { self.core.isEnrolled { self.value(command, $0) } }
    }

    @objc(registerPushToken:)
    func registerPushToken(_ command: CDVInvokedUrlCommand) {
        let token = option(command, "token")
        onMain { self.done(command, self.core.registerPushToken(token)) }
    }

    @objc(openFile:)
    func openFile(_ command: CDVInvokedUrlCommand) {
        let path = option(command, "path")
        onMain { self.done(command, self.core.openFile(path, from: self.viewController)) }
    }

    @objc(loadURL:)
    func loadURL(_ command: CDVInvokedUrlCommand) {
        let url = option(command, "url")
        onMain { self.done(command, self.core.loadURL(url)) }
    }

    @objc(encrypt:)
    func encrypt(_ command: CDVInvokedUrlCommand) {
        let data = option(command, "data")
        onMain { self.settle(command, self.core.encrypt(data)) { ["value": $0] } }
    }

    @objc(decrypt:)
    func decrypt(_ command: CDVInvokedUrlCommand) {
        let data = option(command, "data")
        onMain { self.settle(command, self.core.decrypt(data)) { ["value": $0] } }
    }

    @objc(logout:)
    func logout(_ command: CDVInvokedUrlCommand) {
        fail(command, core.androidOnly("logout"))
    }

    @objc(changePasscode:)
    func changePasscode(_ command: CDVInvokedUrlCommand) {
        fail(command, core.androidOnly("changePasscode"))
    }

    @objc(lockSession:)
    func lockSession(_ command: CDVInvokedUrlCommand) {
        fail(command, core.androidOnly("lockSession"))
    }
}
