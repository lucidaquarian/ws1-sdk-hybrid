# Declares the Workspace ONE SDK pods for a Capacitor app that uses CocoaPods. In ios/App/Podfile:
#
#   require_relative '../../node_modules/ws1-sdk-hybrid/ios/ws1_pods'
#
#   target 'App' do
#     capacitor_pods
#     ws1_sdk_hybrid_pods
#   end
#
# The SDK is not on the CocoaPods trunk, so these pods point CocoaPods at the specs shipped in
# this package, which download the SDK's GitHub release archives and check their SHA-256.
def ws1_sdk_hybrid_pods
  specs = File.join(__dir__, 'pods')
  pod 'Ws1SdkHybridCrypto', :podspec => File.join(specs, 'Ws1SdkHybridCrypto.podspec')
  pod 'Ws1SdkHybridAWSDK', :podspec => File.join(specs, 'Ws1SdkHybridAWSDK.podspec')
end
