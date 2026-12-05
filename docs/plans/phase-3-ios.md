# Phase 3: iOS

## Goal

Serve the same JavaScript API on iOS for Capacitor 7–9 and cordova-ios 7+, on Workspace ONE SDK for iOS 26.11.0 (AWSDK, iOS 17+), with no credentials and nothing bundled in the npm package.

## Layout

| Path | Role |
|---|---|
| `ios/Sources/Ws1SdkHybrid/Core/` | Swift core on AWSDK, shared by both runtimes. No Capacitor or Cordova imports. |
| `ios/Sources/Ws1SdkHybrid/WS1SdkPlugin.swift` | Capacitor adapter (`CAPPlugin`, `CAPBridgedPlugin`). |
| `cordova/ios/WS1SdkCordovaPlugin.swift` | Cordova adapter (`CDVPlugin`), compiled into the app with the core files. |
| `Package.swift` | Swift package `Ws1SdkHybrid` for Capacitor with SPM: depends on `capacitor-swift-pm` and `iOS-WorkspaceONE-SDK`. |
| `Ws1SdkHybrid.podspec` | Pod for Capacitor with CocoaPods. The name matches what the Capacitor CLI derives from the npm name. |
| `ios/pods/*.podspec` | `:http` pods for `AWSDK.xcframework` and `fips.xcframework`, with the SHA-256 from Omnissa's `Package.swift` files. |

## API mapping

| JavaScript | AWSDK |
|---|---|
| `initialize`, `initSuccess`/`initFailure` | `AWControllerDelegate.controllerDidFinishInitialCheck(error:)` |
| `getGroupId` | `UserInformationController.retrieveUserInfo` → `groupID` |
| `getUsername` | `AWController.account?.username`, else `userName` from user info |
| `getServerName` | `deviceServicesURL()` reduced to `scheme://host[:port]` |
| `allowCopyPaste` | `!enableDataLossPrevention \|\| enableCopyAndPasteOut` |
| `restrictDocumentToApps`, `getAllowedApplications` | `sdkProfile().restrictionsPayload` |
| `allowOffline` | `offlineAccessPayload.enableOfflineAccess` |
| `getCustomSettings` | `customPayload.settings` |
| `isCompromised` | `DeviceInformationController.refreshDeviceCompromisedStatus` |
| `isCompliant` | `ComplianceEvaluationController.evaluateComplianceStatus` (`inapplicable` counts as compliant) |
| `isEnrolled` | `queryDeviceEnrollmentStatus` |
| `registerPushToken` | `AWController.APNSToken` |
| `encrypt` / `decrypt` | `AWController.encrypt` / `decrypt` on UTF-8 / base64 |
| `openFile` | `UIDocumentInteractionController` options menu |
| `loadURL`, `loadSuccess`/`loadFailure` | `URLSession` whose challenges go to `handleChallengeForURLSession` |
| `wipe`, `lock`, `unlock`, `stop/resumeNetworkActivity` | Controller delegate callbacks |
| `logout`, `changePasscode`, `lockSession` | `UNSUPPORTED_PLATFORM` |

## Start-up

- The adapters call `WS1Core.setUp()` when the plugin loads (Capacitor loads plugins with the bridge; Cordova uses `onload`).
- `setUp()` sets `callbackScheme` and the delegate, then calls `AWController.start()` when the app is active and on every `didBecomeActive`, as the SDK's integration guide describes.
- The callback scheme is the Info.plist key `WS1SdkCallbackScheme`, else the first registered scheme ending in `.awsdkcallback`.
- Open-URL callbacks: Capacitor posts `.capacitorOpenURL` (7–9, also from the scene delegate in 9); Cordova posts `CDVPluginHandleOpenURLNotification` (from the app delegate in 7, from the scene delegate in 8).

## Info.plist requirements

From the SDK's own messages:

- `LSApplicationQueriesSchemes`: `airwatch`, `AWSSOBroker2`, `awws1enroll`, `wsonesdk`.
- A callback URL scheme.
- `AWAppIdentifierPrefix` = `$(AppIdentifierPrefix)`.
- Plus `NSFaceIDUsageDescription` for the biometric unlock.

Cordova adds all of them through `plugin.xml`. In Capacitor apps, the plugin's `capacitor:update:before` hook (`capacitor/setup.mjs`) adds them on `cap sync`.

## Verification

- vitest checks that `plugin.xml` lists every Swift file, that the core has no runtime imports, and that the three adapters serve every method of `src/definitions.ts`.
- macOS CI builds simulator apps:
  - Capacitor 7 (CocoaPods), 8 and 9 (SPM), checking that `AWSDK.framework` and `fips.framework` are embedded;
  - cordova-ios 7.1.1 and 8.2.0, checking the Info.plist entries.
- Device testing is still to do.
