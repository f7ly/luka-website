Pod::Spec.new do |s|
  s.name           = 'LukaDevice'
  s.version        = '1.0.0'
  s.summary        = 'Asks iOS for Bluetooth and local network access'
  s.author         = 'LuKa'
  s.homepage       = 'https://lukahere.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '16.4' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'ExpoAudio'
  s.frameworks     = 'CoreBluetooth', 'Network', 'LocalAuthentication', 'AVKit', 'Intents', 'CoreSpotlight', 'UniformTypeIdentifiers', 'MediaToolbox', 'AVFoundation'
  s.weak_frameworks = 'ActivityKit'
  s.source_files   = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
