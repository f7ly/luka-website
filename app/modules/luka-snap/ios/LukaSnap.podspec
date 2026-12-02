Pod::Spec.new do |s|
  s.name           = 'LukaSnap'
  s.version        = '1.0.0'
  s.summary        = 'Shares a song card to Snapchat with Snap Creative Kit'
  s.author         = 'LuKa'
  s.homepage       = 'https://lukahere.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'SnapSDK/SCSDKCreativeKit'
  s.source_files   = '**/*.swift'
end
