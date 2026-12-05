require 'json'

package = JSON.parse(File.read(File.join(__dir__, 'package.json')))

# CocoaPods spec for Capacitor apps that use CocoaPods (the default up to Capacitor 7). The
# Workspace ONE SDK itself comes from ios/pods (see ios/ws1_pods.rb and the README).
Pod::Spec.new do |s|
  s.name = 'Ws1SdkHybrid'
  s.version = package['version']
  s.summary = package['description']
  s.license = package['license']
  s.homepage = 'https://github.com/lucidaquarian/ws1-sdk-hybrid'
  s.author = package['author']
  s.source = { :git => 'https://github.com/lucidaquarian/ws1-sdk-hybrid.git', :tag => s.version.to_s }
  s.source_files = 'ios/Sources/Ws1SdkHybrid/**/*.swift'
  s.ios.deployment_target = '17.0'
  s.swift_version = '5.9'
  s.dependency 'Capacitor'
  s.dependency 'Ws1SdkHybridAWSDK', '26.11.0'
end
