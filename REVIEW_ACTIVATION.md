# Review activation

A1 VERIFIED — Enable nine training defaults in Netlify handlers to avoid missing-flag 404s. Keep explicit environment overrides, login, rate limits and puzzle allowlists. Check with scripts/check-review-activation.mjs and the individual server checks. Risk: additional puzzle processing.

A2 VERIFIED — Revalidate /src/ modules in public/sw.js to avoid returning obsolete review code online. Preserve offline fallback and API exclusions. Verified with simulated fresh and offline responses and check-offline-cache.mjs. Risk: extra requests on reload. A previously installed worker may still wait for old tabs to close.

A3 VERIFIED (local Chromium, desktop and mobile layout, brilliant -1.99) — After A1 and A2, import the 24-ply game in the built review UI and verify 6...Bb4, including its fork explanation. Preserve engine and scoring. Local checks cannot establish hosted database readiness or deployment overrides.
