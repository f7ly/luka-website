# LuKa Studio section architecture

Every Studio page has its own implementation file in this directory. Each file registers one page factory under `window.LuKaStudioSections`, owns that page's data loading, rendering, forms, and page-specific actions, and receives only the shared application context from `admin.js`.

| Page | Implementation |
|---|---|
| Overview | `overview.js` |
| Analytics | `analytics.js` |
| Releases | `releases.js` |
| Music Catalog | `catalog.js` |
| Audio & Video | `library.js` |
| Media Library | `media.js` |
| Campaigns | `campaigns.js` |
| Milestones | `milestones.js` |
| YouTube | `youtube.js` |
| Artist Profile | `profile.js` |
| Website Editor | `builder.js` |
| Social Links | `links.js` |
| Messages | `inbox.js` |
| Team Access | `team.js` |
| Activity Log | `activity.js` |
| System Health | `system.js` |

`admin.js` is intentionally limited to the application shell, session bootstrap, navigation, shared UI helpers, route dispatch, delegated event handling, and setting the active section identifier. `sections.css` provides isolated visual rules for each page without coupling page styles to the shared shell. It does not own page markup or page data workflows.

Load order is explicit in `public/admin.html`: all section entrypoints load before the core. Every new page must be added to that script list, the core route registry, and `scripts/check-structure.mjs`.

The former grouped files under `modules/` are retained as historical source during this migration, but are not loaded by the active Studio. All privileged database and Storage operations continue through the Cloudflare Worker; the Supabase service-role key must never enter browser code.
