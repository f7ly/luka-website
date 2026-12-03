// CarPlay setup for the iOS build: the car's scene next to the phone's, and the CarPlay audio
// entitlement (Apple has to grant it to the account that signs the app).
const { withInfoPlist, withEntitlementsPlist } = require('expo/config-plugins');

module.exports = function withLukaCarPlay(config) {
  config = withInfoPlist(config, (cfg) => {
    const plist = cfg.modResults;
    const manifest = plist.UIApplicationSceneManifest || {};
    manifest.UIApplicationSupportsMultipleScenes = true;
    const scenes = manifest.UISceneConfigurations || {};
    scenes.CPTemplateApplicationSceneSessionRoleApplication = [{
      UISceneClassName: 'CPTemplateApplicationScene',
      UISceneConfigurationName: 'LuKaMusic CarPlay',
      UISceneDelegateClassName: 'LukaCarPlaySceneDelegate',
    }];
    manifest.UISceneConfigurations = scenes;
    plist.UIApplicationSceneManifest = manifest;
    return cfg;
  });
  config = withEntitlementsPlist(config, (cfg) => {
    cfg.modResults['com.apple.developer.carplay-audio'] = true;
    return cfg;
  });
  return config;
};
