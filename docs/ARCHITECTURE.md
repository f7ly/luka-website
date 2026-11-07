# LuKa project architecture

## Public website
- `public/index.html` is the public homepage shell.
- `public/website/core/app.js` is the public website entry point.
- `public/website/runtime/site-runtime.js` temporarily contains the existing public runtime, preserved intact during the first safe relocation. Its functionality will be extracted into isolated feature modules in subsequent refactor steps.
- `public/website/styles/site.css` temporarily contains the existing public stylesheet, preserved intact during the first safe relocation. Styles will be separated by component and section after selector/dependency analysis.
- `public/assets/` contains public media and artist-profile styles.
- `public/script.js` and `public/style.css` are compatibility shims; new code should use the canonical paths above.

## Admin
- `public/admin.html` is the Studio shell.
- `public/assets/admin/admin.js` owns shared Studio navigation, session and API behavior.
- `public/assets/admin/sections/` contains the isolated Studio section modules and their styles.
- `public/assets/admin/modules/` and legacy files are retained until references and runtime usage are fully audited; do not delete based only on filenames.

## Worker and data
- `worker.js` remains the Cloudflare entry point and re-exports `src/worker/index.js`.
- `src/worker/` contains API and Supabase integration. It is intentionally outside the public-site refactor.
- Supabase remains the source of truth for database and storage. No schema or data changes are part of this refactor.
