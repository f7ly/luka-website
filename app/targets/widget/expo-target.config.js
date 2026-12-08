/** LuKaMusic's home-screen widget (today's song) and the Live Activity for what's playing. */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = () => ({
  type: 'widget',
  name: 'LuKaWidget',
  displayName: 'LuKaMusic',
  bundleIdentifier: '.widget',
  deploymentTarget: '16.2',
  frameworks: ['SwiftUI', 'WidgetKit', 'ActivityKit'],
  colors: { $widgetBackground: '#000000', $accent: '#FFFFFF' },
});
