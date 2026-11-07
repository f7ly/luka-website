# Architecture

## Request flow

1. Cloudflare receives the request at the root Worker entrypoint, `worker.js`.
2. The entrypoint re-exports the Worker implementation from `src/worker/index.js`.
3. API routes are handled by the Worker before static-asset fallback.
4. Public HTML, admin HTML, stylesheets, and browser JavaScript are served from `public/`.
5. The browser talks only to same-origin `/api/*` endpoints. It never receives a Supabase secret.
6. The Worker data-access helper in `src/worker/supabase-db.js` authenticates server-side to Supabase and provides shared data operations.
7. The isolated diagnostics service in `src/worker/services/admin-diagnostics.js` checks Supabase tables and performs a temporary write/read/delete probe that is cleaned up immediately.
8. Uploaded media is stored in the Cloudflare R2 binding.

## Admin control room

- `public/admin.html` is the markup shell and login bootstrap.
- `public/assets/admin/admin.js` owns navigation, form handlers, list rendering, and same-origin API calls.
- `public/assets/admin/admin.css` owns control-room presentation.
- The session cookie is HttpOnly; admin requests use same-origin credentials.
- Navigation targets must match a section ID in the HTML. The structure check enforces this contract.

## Data ownership

Supabase is the primary source for content, settings, sessions, studio library, release metadata, visits, activity, tickets, and YouTube OAuth state. Cloudflare D1 is retained only as the legacy source for the one-time migration/export compatibility path. R2 stores uploaded files.

## Configuration boundaries

- Public configuration: `SUPABASE_URL` in Worker variables.
- Private credentials: `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_PASSWORD`, and `SESSION_SECRET` in Worker Secrets.
- Browser code must never contain or import private credentials.

## Change discipline

Run `npm run check` before deployment. Schema changes must be additive and reviewed against existing production data. Never use destructive table recreation to repair a UI or API issue.
