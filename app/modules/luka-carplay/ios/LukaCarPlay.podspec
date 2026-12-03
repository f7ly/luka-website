Pod::Spec.new do |s|
  s.name           = 'LukaCarPlay'
  s.version        = '1.0.0'
  s.summary        = 'LuKaMusic on the car screen (CarPlay audio app)'
  s.author         = 'LuKa'
  s.homepage       = 'https://lukahere.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'CarPlay', 'UIKit'
  s.source_files   = '**/*.swift'
end
