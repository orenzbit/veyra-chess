D1 VERIFIED — Use game-archive userRating per account and time class. Reject sparse or declining forecasts. Verify with synthetic series.
D2 VERIFIED — Wire DailyPanel, Owl, the goal and one left drawer into main.ts. Preserve gated navigation, controls and engine. Check build and browser at two widths.
D3 VERIFIED (local fixtures) — Verify D1/D2 including storage, offline data gaps and keyboard navigation before PR.

Evidence: 10 assertions in node scripts/check-rating-trend.mjs. Also ran check-learn-flag, check-chess-dna-ui, check-dna-statistics and check-offline-cache. Chromium fixture at 1400 and 390 px used a mock session and cached games during archive fetch failure. Set 600 with six daily samples rising 500–550 over 20 days, verified 20 days estimated, reloaded, then opened and closed the menu with Escape and navigated archive → review → home. Full hosted journey and other browser suites pending.

Defaults: local storage per user, provider, username and speed. Remind on home after 30 days or snooze seven. Use last recorded rating per UTC day within 90 days, median pairwise slope, minimum five dates over 14 days and latest sample within 14 days. Positive trends only. Estimate is conditional and can change as imported history changes.
