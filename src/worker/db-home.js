// Where the database is. DB_HOME in wrangler.toml says it: "first" (beside the files), "moving" (the first one, read only, while its
// rows are taken over) or "second". The files and the sign-in by email stay with the first either way.
const SECOND = 'https://fgwavuditlamxfvfsokz.supabase.co';
export const isSecond = (env) => env?.DB_HOME === 'second';
export const isMoving = (env) => env?.DB_HOME === 'moving';
export const firstHome = (env) => ({ base: String(env.SUPABASE_URL || '').replace(/\/+$/, ''), key: String(env.SUPABASE_SERVICE_ROLE_KEY || '') });
export const secondHome = (env) => ({ base: SECOND, key: String(env.SUPABASE_PARIS_KEY || '') });
/** The one in use. (The second without its key is an error, never the first one again: rows would be in two places.) */
export const homeOf = (env) => (isSecond(env) ? secondHome(env) : firstHome(env));
/** Asked where the files and the sign-ins are, wherever the rest is. */
export const STAYS = new Set(['app_new_files', 'app_files_to_close', 'app_auth_person', 'app_files_inside', 'app_files_of']);
/** The rooms beside it (near-db.js). */
export const nearOf = (env) => (isSecond(env) ? { hint: 'weur', one: 'near-paris', catalog: 'near-paris-catalog' } : { hint: 'oc', one: 'near-one', catalog: 'near-catalog' });
/** Said to someone who writes while it moves: nothing is lost, they try again. */
export const notNow = () => Object.assign(new Error('Try again.'), { status: 503, unsure: true });
