// The pages open now, when a page was opened from a sound that lies over a story: the story stands over everything that isn't
// a sheet of its own, so that page would be under it.
type Route = { key?: string; name: string; params?: object };
type State = { key: string; index: number; routes: Route[] };
/** What stands over a story by itself. */
const OVER = /^(player|story|story-settings|story-create|featured-wave|new-playlist|gift|edit-track|studio-track|edit-profile|new-message|jam\/index|join\/\[code\]|wave-(create|post|gallery|more|layout|text|stitch|edit|note))$/;
/** The same pages with the sound's own in the story's place; null while nothing is under it. */
export function instead(state: State | undefined, params: object): (Omit<State, 'key'> & { key: string }) | null {
  if (!state) return null; const at = state.routes.map((r) => r.name).lastIndexOf('story');
  if (at < 0 || state.routes.slice(at + 1).every((r) => OVER.test(r.name))) return null;
  return { ...state, routes: state.routes.map((r, i) => (i === at ? { name: 'sound', params } : r)) };
}
