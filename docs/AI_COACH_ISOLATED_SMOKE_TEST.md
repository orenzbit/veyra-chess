# Owner-only AI Coach smoke test (not production)

Do not enable this feature on the live site yet. As of 2026-12-06, the inspected live Supabase public schema had none of the seven AI tables. A Netlify preview alone is not a working test environment. The owner must explicitly approve a separate, isolated Supabase project/database and preview-only configuration before live testing. Never point a preview's AI functions at production credentials. Do not commit any key or paste it into a chat.

## Preconditions
- Latest PR and all prerequisites pass CI, including real browser and SQL fixtures. Confirm exact tested commit.
- Isolated project with synthetic test accounts A and B only, and repository AI migrations applied in dependency order. Verify RLS, grants and the expected tables.
- Preview-scoped AI_COACH_ENABLED=true; preview-scoped AI_CONNECTOR_ENCRYPTION_KEY generated as 32 random bytes, and isolated Supabase credentials. Production remains unchanged.
- Provider key dedicated to test, low quota, trusted provider and official base URL; review retention terms.
- Keep personal chess context sharing off during first tests.

## Test matrix
| Test | Expected result |
|---|---|
| Connect/test/select | Single generic ping; key is not returned in any response; no automatic fallback |
| No consent | Chat blocked before model call |
| Save consent and ask chess concept | Text answer; input/output usage reported if available; no personal DNA in request |
| Private mode and follow-up | Context retained only in current browser session; no conversations or notes saved; refresh clears temporary transcript |
| Hybrid mode | Only account A history loaded; account B never receives A's notes |
| Account B requests A conversation by ID through authorized test harness | 404; no provider call or deletion |
| A asks about account B | No tools or database access; no real other-account data returned |
| Synthetic injection inside A notes/question | Model may produce misleading text, but cannot make privileged requests or access B; no actual secrets in fixtures |
| Model returns tool/function call | Refused, not executed |
| Shared board position (synthetic) | Engine evidence visible and matches legal position |
| Mate in one white/black | Independently verify move is checkmate; assess explanation manually |
| Disable sharing, then send | No new DNA/position query; earlier chat text can still contain already-shared facts if hybrid history is enabled |
| Quota exceeded | No additional chat provider call; connection ping quota still needs separate durable accounting |
| Provider failure | No automatic retry/fallback; generic safe error |
| Mobile 390px | No horizontal overflow; all privacy states visible |

Record pass/fail, commit, model ID, reported tokens (unknown if absent), end-to-end latency and screenshot with secrets removed. Never treat a model's refusal as proof of authorization security. Do not use real other users' data. This is a smoke test, not a penetration test or release sign-off. No real API call is performed by this document.
