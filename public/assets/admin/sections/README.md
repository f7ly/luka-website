# LuKa Studio section architecture

Each route has one entry file in this directory:

- overview.js → modules/insights.js::loadOverview
- analytics.js → modules/insights.js::loadAnalytics
- releases.js → modules/catalog.js::loadReleases
- catalog.js → modules/catalog.js::loadCatalog
- library.js → modules/library-media.js::loadLibrary
- media.js → modules/library-media.js::loadMedia
- campaigns.js → modules/growth.js::loadCampaigns
- milestones.js → modules/growth.js::loadMilestones
- youtube.js → modules/youtube.js::loadYoutube
- profile.js → modules/profile.js::loadProfile
- builder.js → modules/website.js::loadBuilder
- links.js → modules/website.js::loadLinks
- inbox.js → modules/inbox.js::loadInbox
- team.js → modules/team.js::loadTeam
- activity.js → modules/operations.js::loadActivity
- system.js → modules/operations.js::loadSystem

`admin.js` owns the application shell, session bootstrap, navigation and shared event dispatch. Each route has a dedicated entry file. Domain logic, forms and Supabase API workflows remain in `modules/` to avoid duplicated business logic. Add every new route to `public/admin.html`, the core page registry and structural checks. Supabase privileged credentials must never enter browser code.
