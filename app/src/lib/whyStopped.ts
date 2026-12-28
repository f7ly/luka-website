// Why a page couldn't open, in words a person can use: no internet, an update that just came out, or a fault of ours
// (which has been told to us already).
export type Why = 'net' | 'update' | 'ours';
export function whyStopped(error: any, online = true): Why {
  const said = String(error?.name || '') + ' ' + String(error?.message || error || '');
  if (!online || /network request failed|no internet|ما فيه نت|failed to fetch|load failed|internet connection|network connection was lost|timed? ?out/i.test(said)) return 'net';
  if (/AsyncRequireError|Loading module .+ failed|Failed to load split bundle|dynamically imported module|Importing a module script failed|Requiring unknown module/i.test(said)) return 'update';
  return 'ours';
}
