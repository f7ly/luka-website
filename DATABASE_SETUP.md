# LuKa D1 database setup

The production database is the Cloudflare D1 database configured in `wrangler.toml`:

- Database name: `luka-content`
- Binding: `DB`
- Database ID: configured in `wrangler.toml`

## Recommended: apply ordered migrations

Run these commands from the repository root with Wrangler authenticated to the correct Cloudflare account:

```bash
npx wrangler d1 migrations list luka-content --remote
npx wrangler d1 migrations apply luka-content --remote
npx wrangler d1 migrations list luka-content --remote
```

Migrations are applied in filename order from `migrations/`:

1. `0001_init.sql` — content, settings, support tickets and daily visits.
2. `0002_studio_features.sql` — audio/video/frequency library, release metadata, admin activity and YouTube OAuth storage.
3. `0003_ambient_and_indexes.sql` — background-sound defaults and query indexes.

The migrations use `IF NOT EXISTS` and `INSERT OR IGNORE` so they can safely bring an existing database up to date without deleting its records. D1 records applied migration names in its migration history.

## Cloudflare Dashboard alternative

1. Open Cloudflare Dashboard → **Workers & Pages** → **D1 SQL Database**.
2. Open **luka-content**.
3. Open the **Console** tab.
4. Execute the SQL files in order: 0001, then 0002, then 0003. If the first migration has already been applied, do not run it again manually; apply only the missing migrations.
5. Verify the tables using the query below.

```sql
SELECT name
FROM sqlite_master
WHERE type = 'table'
  AND name NOT LIKE 'sqlite_%'
ORDER BY name;
```

## Export existing D1 data for the Supabase migration

After the updated Worker has been deployed, sign in to the existing admin dashboard in the same browser and open:

`https://lukahere.com/api/admin/export-d1`

The endpoint requires the existing admin session cookie and returns a private, no-store JSON export. It includes settings, content, support tickets, daily visit totals, studio library items, release metadata and studio activity. It does not export admin sessions or YouTube OAuth tokens/states; admin users sign in again and the YouTube channel can be reconnected after the database cutover. R2 media objects are not copied because they remain in the existing `luka-media` bucket and their stored URLs/keys are preserved.

Keep the downloaded export private. It contains support-ticket contact details and messages. Import it into Supabase only after reviewing the table counts, then verify the imported counts before changing the Worker database connection. Do not delete the original D1 database.

## Important safety notes

- Do **not** run `schema.sql` from old copies or any SQL containing `DROP TABLE`. The canonical migration files are the safe source of truth.
- Do not create a second D1 database. The Worker uses the existing `DB` binding and configured database ID.
- R2 media files are stored in the `luka-media` bucket; D1 stores their URLs/keys and metadata, not the binary audio/video files.
- YouTube OAuth refresh tokens are stored encrypted by the Worker. Keep `SESSION_SECRET`, Google OAuth credentials and other secrets in Cloudflare Worker Secrets, never in SQL or GitHub.
- No SQL migration can deploy the Worker or static website; deploy those separately after database migrations.
