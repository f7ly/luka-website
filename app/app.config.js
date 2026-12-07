// app.json holds the settings; this only lets a build choose where the web app lives
// (LuKa Studio's preview at /app-preview, the public web app at the root of app.lukahere.com).
module.exports = ({ config }) => ({
  ...config,
  experiments: { ...config.experiments, baseUrl: process.env.LUKA_BASE_URL ?? config.experiments?.baseUrl },
});
