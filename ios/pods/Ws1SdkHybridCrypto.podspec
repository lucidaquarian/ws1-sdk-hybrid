# The Workspace ONE crypto module (fips.xcframework) the SDK needs at run time, from its GitHub
# release. CocoaPods downloads the archive and checks its SHA-256. The URL and checksum are the
# ones in the module's own Package.swift (github.com/euc-releases/ws1-crypto-sdk).
Pod::Spec.new do |s|
  s.name = 'Ws1SdkHybridCrypto'
  s.version = '26.11.0'
  s.summary = 'Omnissa Workspace ONE crypto module, as published on GitHub, for ws1-sdk-hybrid.'
  s.homepage = 'https://github.com/euc-releases/ws1-crypto-sdk'
  s.license = { :type => 'Commercial', :text => 'See the Omnissa Workspace ONE SDK license at https://github.com/euc-releases/ws1-crypto-sdk' }
  s.author = 'Omnissa'
  s.source = {
    :http => "https://github.com/euc-releases/ws1-crypto-sdk/releases/download/#{s.version}/crypto.xcframework.zip",
    :sha256 => 'e6262c22ea27b8d39493fb03a123bbd9f98491163cd8124b10044bf499cc8ba6'
  }
  s.ios.deployment_target = '17.0'
  s.vendored_frameworks = 'fips.xcframework'
end
