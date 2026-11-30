/** The profile card's settings are stored as JSON in settings.profile_config. */
export function readProfileConfig(settings) {
  try {
    const config = JSON.parse(settings?.profile_config || '{}');
    return config && typeof config === 'object' ? config : {};
  } catch {
    return {};
  }
}
