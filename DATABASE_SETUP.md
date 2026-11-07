# LuKa production data and media

## Official architecture

- Cloudflare Workers runs the website and API.
- Supabase PostgreSQL stores all application data.
- Supabase Storage bucket `luka-media` stores uploaded images, audio and video.
- Cloudflare D1 and R2 are legacy migration sources only and must not be removed until the migration is verified.

## Supabase project

Project reference: `zqahlelnmxknwunixknl`

Required Cloudflare Worker configuration:

- Variable: `SUPABASE_URL`
- Secret: `SUPABASE_SERVICE_ROLE_KEY` (keep private; never place it in browser code)
- Existing auth secrets: `ADMIN_PASSWORD`, `SESSION_SECRET`
- Existing YouTube integration secrets, if used: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

The `luka-media` Storage bucket is public for media delivery and has a 100 MB per-object limit. Upload, list and delete operations are performed only by the Cloudflare Worker using its server-side credential.

## Database migration status

The Supabase setting `_system_d1_migrated_at` records a completed migration at 2026-11-06. The recorded imported row counts were:

| Table | Imported rows |
|---|---:|
| settings | 11 |
| content | 0 |
| tickets | 0 |
| site_visits | 1 |
| studio_library | 0 |
| release_metadata | 0 |
| studio_activity | 0 |
| youtube_oauth | 0 |

Admin sessions are not migrated; sign in again if required. YouTube OAuth can be reconnected if it was not present at migration time.

## Media migration from R2

After the latest Worker code is deployed:

1. Sign in to the admin dashboard in the same browser.
2. Open `https://lukahere.com/admin-migrate.html`.
3. Use **Migrate media files to Supabase**.
4. Keep the page open until it reports completion. It copies R2 objects in batches and does not delete the originals.
5. Open the admin media library and test existing media links and new upload/delete operations.
6. Run the admin System Health checks. Both database and Storage probes must pass.

The media migration endpoint is admin-session protected. Failed objects are reported and can be retried safely because uploads use upsert.

## Final legacy cleanup

Only after the media migration is complete and verified:

- Remove the `MEDIA` R2 binding from `wrangler.toml`.
- Remove the D1 `DB` binding after confirming the D1 import marker and row counts are final.
- Remove D1/R2-only migration and export routes/helpers.
- Keep Cloudflare Worker, static assets, domain, routing and scheduled tasks.

Never delete the old D1 database or R2 bucket until the new Supabase data and media have been verified independently.
