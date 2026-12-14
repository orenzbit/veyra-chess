# Veyra AI Coach: BYOK connection manager increment

**Status:** server-side connection storage and settings foundation. The feature flag remains off unless `AI_COACH_ENABLED=true` is set in the server environment.

## Included

- `ai_connections` stores user-owned provider connections.
- API keys are encrypted with AES-256-GCM and associated data bound to both the authenticated user ID and connection ID.
- API keys are never returned by list, create, update, test, or delete responses.
- `ai_settings` persists the approved product choices: coach behavior, hybrid memory mode, manual provider selection, context-sharing consent, proactive setting, output-token cap, daily request limit, and concurrency limit.
- The selected connection is protected by a composite foreign key over `(selected_connection_id, user_id)`; one user cannot select another user's connection.
- A PostgreSQL trigger serializes concurrent connection inserts per user and enforces a hard maximum of 10 connections.
- Tables have RLS enabled, no browser-role grants, and service-role grants only. Netlify handlers derive user identity from `liveSession` and scope every query by that ID.
- Connection creation does not call the provider. A provider request occurs only when the user explicitly chooses the Test Connection action.
- Test Connection sends only a fixed generic prompt, no PGN, Chess DNA, account profile, memory, or conversation history.
- Provider test output is not returned. Only success, safe usage counts, latency, and connection status are returned.
- Settings default to BOTH / HYBRID / MANUAL, with chess-context sharing and proactive coaching off.

## Endpoints

- `GET /api/ai-connections?action=list`
- `POST /api/ai-connections?action=create`
- `POST /api/ai-connections?action=test`
- `PATCH /api/ai-connections?action=update`
- `DELETE /api/ai-connections?id=<connection-id>`
- `GET /api/ai-connections?action=settings`
- `POST /api/ai-connections?action=select`
- `POST|PATCH /api/ai-connections?action=settings`

## Required server configuration

- `AI_COACH_ENABLED=true` enables the feature.
- `AI_CONNECTOR_ENCRYPTION_KEY` must be 32 random bytes encoded as Base64 or 64 hex characters. It must exist only in Netlify Functions environment variables.
- Do not set either value in client code or commit them to Git.

Neither variable is set by this change. The live Supabase project is not modified; the migration is only added to the repository and tested in an isolated Postgres 17 container.

## Safety boundaries

- Only adapters compiled into Veyra are accepted. Users cannot upload or execute adapter code.
- A custom Base URL must pass the existing HTTPS, public-IPv4 DNS, DNS-pinning, no-redirect and response-size controls when tested.
- The current executable adapter is OpenAI-compatible Chat Completions only.
- The 10-connection cap is enforced in the database trigger to cover concurrent requests, not only by an application-side count.
- Service-role access bypasses RLS, so owner scoping is enforced in every server query and selected-connection ownership is additionally enforced by the composite foreign key.

## Deliberate exclusions

- No chat endpoint, conversations, persistent/private memory storage, Knowledge Admin UI, proactive jobs, or Coach UI yet.
- No native Gemini or Anthropic adapter yet.
- No live provider test, production database migration, production secret, merge, or deployment.

## Verification

- `npm run check:ai-coach-migration`: isolated Postgres 17 schema, RLS, grants, owner-bound selection, connection deletion cleanup, and 10-connection cap.
- `npm run check:ai-connections`: mocked database/API tests for owner isolation, encrypted key storage, explicit provider test, manual selection, settings, and safe responses.
- GitHub Actions repeats the migration and connection suites five times.
