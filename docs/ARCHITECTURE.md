# Architecture

## Production responsibility split

- **Cloudflare** runs the website only: domain routing, Worker/API execution, static asset delivery, edge caching and scheduled triggers.
- **Supabase is the single source of truth** for all application data and uploaded files: PostgreSQL, settings, content, admin sessions, support tickets, analytics, YouTube OAuth state and the `luka-media` Storage bucket.
- The browser calls same-origin Worker endpoints. Supabase privileged credentials remain server-side in Worker Secrets.

## Request flow

1. Cloudflare receives requests at the root Worker entrypoint, `worker.js`.
2. The Worker handles API routes and serves static assets from `public/`.
3. The Worker accesses Supabase PostgreSQL through `src/worker/supabase-db.js`.
4. The Worker accesses the `luka-media` Supabase Storage bucket through the same server-side adapter.
5. Public media URLs remain on the site's `/media/<key>` route; the Worker streams objects from Supabase Storage.
6. Admin upload, list and delete operations use Supabase Storage. No Supabase secret is sent to the browser.

## Admin control room

- `public/admin.html` is the markup shell and login bootstrap.
- `public/assets/admin/admin.js` is the active Studio core and owns the application shell, session bootstrap, navigation, shared API helpers, route dispatch and delegated event handling. The previous monolithic admin file is preserved at `public/assets/admin/legacy/admin-legacy.js` for reference only.
- `public/assets/admin/platform.css` owns the Studio presentation.
- Each of the 16 dashboard routes has a self-contained implementation under `public/assets/admin/sections/`. Each section owns its page rendering, data loading, forms and section-specific workflows; the shared core only supplies common services and dispatches routes. The old grouped files under `public/assets/admin/modules/` are retained as historical migration sources and are not loaded by the active admin page.
- The session cookie is HttpOnly; admin requests use same-origin credentials.
- Admin diagnostics verify database tables and perform temporary database and Storage write/read/delete probes, cleaning up both probes afterward.

## Legacy systems status

- Application code and `wrangler.toml` have no D1 database or R2 bucket bindings.
- D1/R2 migration endpoints and the old migration page have been removed.
- The one-time D1 import marker remains only as historical metadata inside Supabase; it is not used to route or read application data.
- The media migration interface reported 12 files copied to Supabase Storage. Original legacy objects were preserved and are now disconnected from the application.

## Configuration boundaries

- Public configuration: `SUPABASE_URL` in Worker variables.
- Private credentials: `SUPABASE_SERVICE_ROLE_KEY` (or the server-side Supabase secret key), `ADMIN_PASSWORD`, `SESSION_SECRET` and Google OAuth credentials in Worker Secrets.
- Never expose privileged Supabase keys in browser code or commit secrets to GitHub.

## Change discipline

Run `npm run check` before deployment. Database changes must be additive and reviewed against existing production data. Supabase is the only permitted application database and media store.
