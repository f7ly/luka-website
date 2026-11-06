LuKa® — OFFICIAL WEBSITE + PRIVATE CONTROL ROOM

WHAT'S INCLUDED
- public/: the original chrome-themed website and bundled animated GIF, retained from your supplied ZIP.
- public/admin.html: private dashboard for managing releases, visual content and social links.
- worker.js: Cloudflare Worker API, password-protected admin session, uploads to R2, content from D1 and optional YouTube API integration.
- schema.sql: database tables and starter social links.
- wrangler.toml: Cloudflare Worker, static assets, D1 and R2 bindings.

DASHBOARD FEATURES
- Add/edit/delete music releases and visual posts.
- Upload audio, video, GIF and image files up to 100 MB each.
- Add external links (YouTube, streaming platforms) and artwork URLs.
- Publish or hide items and set their display order.
- Edit artist name, bio, YouTube, Instagram, X and Apple Music links.
- Public website reads published content from the dashboard.
- Optional YouTube feed: latest 3 uploads and top 3 by views, ranked among the latest 50 uploads.

IMPORTANT PLATFORM LIMIT
Uploading a track here publishes it on the LuKa website only. It does not distribute music to Spotify/Apple Music or upload videos to YouTube. Those platforms require their own distributor/account and official OAuth/API permissions. The dashboard can store and display those platform links.

CLOUDFLARE SETUP (one-time)
1. Install Node.js, then run: npm install -g wrangler
2. Log in: wrangler login
3. Create the database: wrangler d1 create luka-content
   Copy the database_id from the output into wrangler.toml, replacing REPLACE_WITH_YOUR_D1_DATABASE_ID.
4. Create storage: wrangler r2 bucket create luka-media
5. Create the tables: wrangler d1 execute luka-content --remote --file=./schema.sql
6. Set an admin password of at least 12 characters (do not put it in any file): wrangler secret put ADMIN_PASSWORD
7. Set a random SESSION_SECRET of at least 32 characters: wrangler secret put SESSION_SECRET
8. Optional YouTube API key: wrangler secret put YOUTUBE_API_KEY
   Restrict the key in Google Cloud to YouTube Data API v3. Never put the key in browser JavaScript or share it in chat.
9. Deploy: wrangler deploy
10. Open https://YOUR-WORKER-URL/admin and sign in (username: LuKa).

DOMAIN / EXISTING SITE SAFETY
This project deploys as a separate Worker named luka-official-site. Test its workers.dev URL first. Do NOT change the current lukahere.com DNS records or replace your existing Worker until this new version is tested. After testing, attach the domain/route to this Worker in Cloudflare, or merge the API and assets configuration into your existing Worker. Only one Worker should own the same route.

SECURITY / STORAGE
- Admin password and session secret are Cloudflare secrets, not frontend code.
- The R2 bucket has no public bucket endpoint; uploaded files are served through the Worker URLs so the public website can display them. Anyone with a media URL can view that media.
- Use a strong unique admin password. Keep your Cloudflare account protected with two-factor authentication.
- Maximum upload size enforced by this app: 100 MB per file. Cloudflare account and plan limits may also apply.

LOCAL PREVIEW
Open public/index.html for a static design preview. The dashboard and content management require deployment to Cloudflare with D1/R2 configured; they cannot save content when opened as a local file.
