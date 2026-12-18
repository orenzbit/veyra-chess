# Shared daily report
D1 VERIFIED. Compare #198 and #199. Both started analysis independently. Preserve both views, practice and coach.
D2 VERIFIED after D1. main.ts owns scheduling and daily-review.ts ranks by accuracy. DailyPanel only renders. Protect against duplicate games, account changes and old results.
D3 VERIFIED after D2. Check types, daily suites and navigation with the real worker. Verify published branch before closing redundant PR. No main merge.

Imported #199 at 6048f20 onto #198. Home and Archive display the same three highest accuracy results from up to eight eligible games, using the same tie breaks. Keep remaining analyses for refresh and retry within the current daily record. The last profile and day persist in local browser storage when available. There is no cross-device or cross-tab lock.

10 daily checks passed. Chromium with a local test account, simulated duplicate archive entries and real WASM produced one card and 24 worker evaluations for 24 plies when navigating during analysis. Reload, Archive and opening the saved review produced zero new position evaluations. The first reload encountered an unavailable CDN via the service worker. The successful run used local React and blocked service workers. Offline behaviour was not verified.
