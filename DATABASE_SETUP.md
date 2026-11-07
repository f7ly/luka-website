# LuKa production data and media

## Official architecture

- Cloudflare Workers runs the website and API only.
- Supabase PostgreSQL is the only application database.
- Supabase Storage bucket `luka-media` is the only media/file store used by the application.
- D1 and R2 bindings, migration endpoints and migration UI have been removed from the application.

## Supabase project

Project reference: `zqahlelnmxknwunixknl`

Required Worker configuration:

- Variable: `SUPABASE_URL`
- Secret: `SUPABASE_SERVICE_ROLE_KEY` (keep private; never place it in browser code)
- Existing auth secrets: `ADMIN_PASSWORD`, `SESSION_SECRET`
- Existing YouTube integration secrets, if used: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

The `luka-media` Storage bucket is public for media delivery and has a 100 MB per-object limit. Upload, list and delete operations are performed only by the Worker using its server-side credential.

## Migration record

The Supabase setting `_system_d1_migrated_at` is retained as historical metadata from the one-time import on 2026-11-06. It is not consulted by runtime application routes.

Recorded imported row counts:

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

The media migration interface reported 12 files copied to Supabase Storage. The original R2 objects were preserved, but the application no longer has an R2 binding or reads from R2.

## Runtime verification

Open `/api/health`. A healthy deployment must report:

- `ok: true`
- `databaseReady: true`
- `schemaReady: true`
- `storageReady: true`
- `primaryDatabase: "Supabase"`

Then sign in to `/admin`, confirm the media library loads, upload a small test file, open its public `/media/<key>` URL, and verify that delete works. Run the System Health diagnostics after these functional tests.

## Secrets and safety

Never expose the Supabase service-role/secret key to browser JavaScript, HTML, public variables, screenshots or Git commits. Keep privileged access in Worker Secrets. Do not enable broad public write access to Storage or database tables.

## Artist dashboard additions

- `site_places` stores daily country-level visit aggregates from Cloudflare request metadata only; it does not store visitor IP addresses or identities.
- `artist_milestones` stores manually verified artist achievements and their source.
- `release_metadata.lyrics` stores private working lyrics per release.
- The Worker accesses these records server-side with its Supabase service credential. Public and authenticated Data API roles have no table grants; RLS remains enabled.

- `artist_metrics` stores normalized platform report metrics imported by the artist (plays, listeners, Shazam count, radio spins, purchases and video views). It does not claim live Apple Music API access. The admin Worker is the only application writer/reader.

## Campaign planning

- `artist_campaigns` stores private campaign plans for releases, pre-saves, social rollouts, videos, playlist pitching and other promotional work.
- Campaign records include status, linked release, goal, planned budget in SAR, start/end dates, destination URL and working notes.
- Records and identity-sequence access are private to the Worker service role. Anonymous and authenticated Data API roles have no table or sequence grants; RLS is enabled.
- Campaign plans are planning records only. They do not submit Spotify playlist pitches, purchase ads, create pre-saves or report campaign conversions automatically.
