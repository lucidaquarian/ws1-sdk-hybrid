// swift-tools-version: 5.9
import PackageDescription

// Swift Package for Capacitor apps that use Swift Package Manager (the default from
// Capacitor 8). The Capacitor CLI adds it to the app's CapApp-SPM package; the app's iOS
// deployment target must be 17.0 or later, which the Workspace ONE SDK requires.
let package = Package(
    name: "LucidaquarianWs1SdkHybrid",
    platforms: [.iOS(.v17)],
    products: [
        .library(name: "LucidaquarianWs1SdkHybrid", targets: ["Ws1SdkHybrid"])
    ],
    dependencies: [
        .package(url: "https://github.com/ionic-team/capacitor-swift-pm.git", "7.0.0"..<"10.0.0"),
        .package(url: "https://github.com/euc-releases/iOS-WorkspaceONE-SDK.git", exact: "26.11.0"),
    ],
    targets: [
        .target(
            name: "LucidaquarianWs1SdkHybrid",
            dependencies: [
                .product(name: "Capacitor", package: "capacitor-swift-pm"),
                .product(name: "AWSDK", package: "iOS-WorkspaceONE-SDK"),
            ],
            path: "ios/Sources/Ws1SdkHybrid"
        )
    ]
)
