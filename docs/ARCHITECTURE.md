# Architecture

## Production responsibility split

- **Cloudflare** runs the website: domain, Worker/API routes, static assets, edge delivery, caching and scheduled triggers.
- **Supabase** is the only application data and media platform: PostgreSQL, settings, content, admin sessions, support tickets, analytics, YouTube OAuth state and Storage.
- The browser only calls same-origin Worker endpoints. Supabase secret/service credentials remain server-side in Cloudflare Worker Secrets.

## Request flow

1. Cloudflare receives requests at the root Worker entrypoint, `worker.js`.
2. The Worker handles API routes and serves static assets from `public/`.
3. The Worker accesses Supabase PostgreSQL through `src/worker/supabase-db.js`.
4. The Worker accesses the `luka-media` Supabase Storage bucket through the same server-side adapter.
5. Public media URLs remain on the site's `/media/<key>` route; the Worker streams objects from Supabase Storage.
6. Admin upload, list and delete operations use Supabase Storage. No Supabase secret is sent to the browser.

## Admin control room

- `public/admin.html` is the markup shell and login bootstrap.
- `public/assets/admin/admin.js` owns navigation, form handlers, list rendering and same-origin API calls.
- `public/assets/admin/admin.css` owns control-room presentation.
- The session cookie is HttpOnly; admin requests use same-origin credentials.
- Admin diagnostics verify database tables and perform temporary database and Storage write/read/delete probes, cleaning up both probes afterward.

## Legacy migration state

- Supabase is the production database. The recorded D1 migration marker confirms the one-time import completed on 2026-11-06.
- Existing R2 objects must be copied to Supabase Storage using `/admin-migrate.html` after the Worker deployment. The migration copies in small batches and preserves the R2 originals.
- Keep the legacy D1 and R2 bindings in `wrangler.toml` only until their data and media have been verified in Supabase. Do not remove either binding before the migration is confirmed.
- After media migration and verification, remove the legacy bindings and migration-only code in a separate cleanup change.

## Configuration boundaries

- Public configuration: `SUPABASE_URL` in Worker variables.
- Private credentials: `SUPABASE_SERVICE_ROLE_KEY` (or the server-side Supabase secret key), `ADMIN_PASSWORD`, `SESSION_SECRET` and Google OAuth credentials in Worker Secrets.
- Never expose privileged Supabase keys in browser code or commit secrets to GitHub.

## Change discipline

Run `npm run check` before deployment. Database changes must be additive and reviewed against existing production data. Never drop legacy storage or database resources until migration counts and media access have been verified.
