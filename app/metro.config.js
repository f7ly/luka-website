// The usual setup, with one part swapped in the browser's build only: a scrolling list that says when a finger takes it
// and lets go, as the iPhone's does (the web's own never says it, so nothing that waits for it works there).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const config = getDefaultConfig(__dirname);
const given = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, name, platform) => {
  if (platform === 'web' && name === './ScrollViewBase' && /react-native-web/.test(context.originModulePath)) return { type: 'sourceFile', filePath: path.join(__dirname, 'src/web/ScrollBase.js') };
  return (given || context.resolveRequest)(context, name, platform);
};
module.exports = config;
