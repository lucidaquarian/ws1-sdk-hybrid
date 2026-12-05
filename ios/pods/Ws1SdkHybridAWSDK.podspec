# The Workspace ONE SDK for iOS (AWSDK.xcframework) from its GitHub release. CocoaPods
# downloads the archive and checks its SHA-256. The URL and checksum are the ones in the
# SDK's own Package.swift (github.com/euc-releases/iOS-WorkspaceONE-SDK).
Pod::Spec.new do |s|
  s.name = 'Ws1SdkHybridAWSDK'
  s.version = '26.11.0'
  s.summary = 'Omnissa Workspace ONE SDK for iOS, as published on GitHub, for ws1-sdk-hybrid.'
  s.homepage = 'https://github.com/euc-releases/iOS-WorkspaceONE-SDK'
  s.license = { :type => 'Commercial', :text => 'See the Omnissa Workspace ONE SDK license at https://github.com/euc-releases/iOS-WorkspaceONE-SDK' }
  s.author = 'Omnissa'
  s.source = {
    :http => "https://github.com/euc-releases/iOS-WorkspaceONE-SDK/releases/download/#{s.version}/AWSDK.xcframework.zip",
    :sha256 => '7e881b5cc2ad96c3e549fe8e1a0e675a1e58eea263532913e7a561b53471f607'
  }
  s.ios.deployment_target = '17.0'
  s.vendored_frameworks = 'AWSDK.xcframework'
  s.dependency 'Ws1SdkHybridCrypto', s.version.to_s
end
