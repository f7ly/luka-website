# LuKa Official Website

Cloudflare Workers website and private artist operating platform for LuKa.

## Platform architecture

- **Runtime and delivery:** Cloudflare Workers + Workers Assets.
- **Application database:** Supabase Postgres only.
- **File storage:** Supabase Storage (`luka-media`) only.
- **Authentication:** Worker-issued HttpOnly sessions backed by Supabase; optional team accounts use Supabase Auth invitations.
- **Legacy D1 and R2:** not used by application runtime. Existing legacy data is retained; no legacy resources are dropped by this project.

Cloudflare runs the website and API at the edge. Supabase owns the persistent application data, artist reports, team memberships, settings, and uploaded media.

## Repository map

```text
.
├── worker.js
├── wrangler.toml
├── src/worker/
│   ├── index.js
│   ├── supabase-db.js
│   └── services/admin-diagnostics.js
├── public/
│   ├── index.html
│   ├── script.js
│   ├── style.css
│   ├── admin.html
│   ├── accept-invite.html
│   └── assets/
│       ├── artist-profile.css
│       └── admin/
│           ├── platform.js             # Core navigation, routing and shared UI
│           ├── platform.css
│           └── modules/
│               ├── insights.js         # Dashboard and imported analytics
│               ├── catalog.js          # Releases, metadata and lyrics
│               ├── growth.js            # Campaigns and milestones
│               ├── library-media.js     # Supabase media and library
│               ├── website.js          # Homepage and social link settings
│               ├── inbox.js             # Support tickets
│               ├── operations.js        # Activity and system diagnostics
│               ├── youtube.js           # OAuth and resumable video uploads
│               ├── team.js              # Invitations and RBAC UI
│               └── profile.js           # Artist profile and Supabase settings
├── supabase/migrations/
├── scripts/check-structure.mjs
└── docs/ARCHITECTURE.md
```

## LuKa Studio modules

- **Overview:** live operational totals, recent content, audience activity, campaign pipeline, and Supabase diagnostics.
- **Audience & Analytics:** anonymous aggregate website visits and imported CSV reports from Spotify for Artists, Apple Music for Artists, YouTube Studio, and Shazam. The dashboard never fabricates private platform stream counts.
- **Release Studio:** release metadata, UPC/ISRC, credits, distribution links, notes, and lyrics.
- **Music Catalog:** release and visual CRUD, drafts, and publishing.
- **Audio & Video Library:** organized Supabase-backed audio, video, and frequency collections.
- **Media Vault:** uploads and deletes files in Supabase Storage.
- **Campaign Manager:** campaign planning, status, schedule, budget, goals, and destinations. It does not automatically buy ads, create pre-saves, pitch playlists, or claim conversions.
- **Milestones:** manually verified artist achievements.
- **YouTube Studio:** official Google OAuth connection and resumable 8 MB chunk video uploads.
- **Artist Profile:** artist identity plus a configurable profile card with badges, links, background effects, layout presets, a ported MIT-licensed 3D tilt algorithm, and a playlist audio player.
- **Website Builder:** homepage copy and visibility settings.
- **Messages & Support:** ticket inbox, status, replies, and visitor follow-up.
- **Team & Permissions:** Supabase Auth invitations and server-side roles (owner, admin, editor, analyst, support).

## Team roles

- **Owner:** full access, including team suspension and role management.
- **Admin:** manage collaborators and operational sections; cannot suspend the owner.
- **Editor:** write access to catalog, releases, library, media, campaigns, milestones, and artist settings.
- **Analyst:** read-only access.
- **Support:** support tickets only.

Team invitations are sent through Supabase Auth. Add `https://<your-domain>/accept-invite.html` to Supabase Auth's allowed redirect URLs before sending invitations. Supabase Auth email delivery must be configured. Invited users create their own password and sign in with their email address.

## Open-source references

The admin interaction patterns and artist profile ideas are adapted from MIT-licensed open-source projects. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for attribution. No private APIs, credentials, or proprietary service code are copied.

## Local validation

Requires Node.js 20 or newer. No package installation is needed.

```sh
npm run check
```

The check validates syntax for the Worker, public site and Studio bundles, plus API, storage, authentication, RLS, and page wiring contracts.

## Deployment

Cloudflare continues to use the root `worker.js` entrypoint and `public/` assets directory configured in `wrangler.toml`.

```sh
npx wrangler deploy
```

Set runtime credentials as Cloudflare Worker Secrets, never in Git:

- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_PASSWORD`
- `SESSION_SECRET`

`SUPABASE_URL` is a Worker variable. Never commit secret keys, passwords, or `.dev.vars`.

## Safety rules

- Do not drop or recreate production tables as part of routine code changes.
- Do not expose the Supabase service key to browser code.
- Keep admin APIs behind Worker session validation and role authorization.
- Keep Supabase as the only active application database and file store.
