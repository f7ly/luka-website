# LuKa Official Website

Cloudflare Workers website and private artist control room for LuKa.

## Stack

- **Runtime:** Cloudflare Workers
- **Static files:** Cloudflare Workers Assets from `public/`
- **Primary database:** Supabase (Postgres)
- **Media storage:** Cloudflare R2
- **Legacy compatibility:** Cloudflare D1 remains configured only for legacy one-time migration/export compatibility; it is not the primary content database.

## Repository map

```text
.
├── worker.js                  # Wrangler entrypoint (keep this path stable)
├── wrangler.toml              # Cloudflare bindings and deployment config
├── src/
│   └── worker/
│       ├── index.js           # Worker routes, auth, and server-side features
│       ├── supabase-db.js     # Supabase REST data-access helper
│       └── services/
│           └── admin-diagnostics.js # Supabase diagnostics service
├── public/
│   ├── index.html             # Public artist website
│   ├── admin.html             # Private control-room shell
│   ├── style.css              # Public-site styles
│   └── assets/
│       └── admin/
│           ├── admin.js       # Control-room interactions and API client
│           └── admin.css      # Control-room styles
├── scripts/
│   └── check-structure.mjs    # HTML/API/config contract checks
└── docs/
    └── ARCHITECTURE.md        # Runtime and data-flow notes
```

## Local validation

Requires Node.js 20 or newer. No package installation is needed.

```sh
npm run check
```

## Deployment

Cloudflare continues to use the root `worker.js` entrypoint and the `public/` assets directory configured in `wrangler.toml`.

```sh
npx wrangler deploy
```

Set runtime credentials as Cloudflare Worker Secrets, never in Git:

- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_PASSWORD`
- `SESSION_SECRET`

The Supabase project URL is a non-secret Worker variable named `SUPABASE_URL`. Never commit secret keys, passwords, or `.dev.vars`.

## Safety rules

- Do not drop or recreate production tables as part of routine code changes.
- Do not expose the Supabase service key to browser code.
- Keep admin APIs behind the Worker session check.
- Keep Supabase as the primary database; D1 is legacy compatibility only.
