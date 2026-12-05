# Veyra AI Coach: chat, hybrid memory and usage control

**Status:** first authenticated chat backend increment. This is not yet a complete user-facing coach release.

## Included

- Adds POST /api/ai-coach?action=chat for actual model responses through the user's manually selected connection.
- Requires a separate, explicit provider_consent setting before any question is sent to the selected provider. Consent defaults to false and is cryptographically irrelevant but database-bound to the exact selected connection; changing or deleting that connection revokes consent.
- Chess-context sharing is a separate opt-in. When it is off, Veyra does not query Chess DNA reports, forward the current FEN, or run position analysis for the provider prompt.
- When chess-context sharing is enabled, the server loads only the latest Chess DNA report scoped by the authenticated user ID and reduces it to allowlisted aggregates. Raw PGNs, emails, usernames, account IDs and API keys are not forwarded.
- If a FEN is supplied with chess-context sharing enabled, Veyra runs its own bounded local WASM engine and adds the resulting evidence. Client-supplied evaluation and best-move fields are ignored.
- UCI move strings found in the answer are checked against the supplied position. Illegal UCI suggestions are explicitly flagged; legal moves that differ from the engine's top choice are not automatically called incorrect.
- Hybrid memory stores private conversations and user-edited memory notes. Only the last 10 messages are sent as bounded context to the provider. Private-only mode does not load or save conversations or memory notes.
- Conversation, message, memory, DNA-report and connection queries are scoped by the server-authenticated user ID. Conversation messages also use a composite database foreign key over conversation_id and user_id.
- Adds a curated, version-controlled Veyra knowledge library describing the product, coach, data boundaries, engine role, provider selection and memory behavior.
- API keys are decrypted only on the server immediately before the provider call. They are not placed in prompts, responses or logs.
- No provider fallback is performed.
- Adds a daily per-user request quota and an atomic per-user concurrency lease. PostgreSQL advisory locks serialize reservations; expired leases are cleaned up and each lease expires after two minutes if a function is terminated unexpectedly.
- Usage counters record requests and provider-reported input/output tokens. The server enforces the configured daily request and parallel request limits.
- Tables have RLS enabled, browser roles have no direct table grants, and only service_role can access the tables and quota RPC functions.

## Endpoints

- POST /api/ai-coach?action=chat with question, optional conversationId, and optional chessContext.
- GET /api/ai-coach?action=conversations
- GET /api/ai-coach?action=messages&conversationId=UUID
- DELETE /api/ai-coach?action=conversation&conversationId=UUID
- DELETE /api/ai-coach?action=all-memory
- GET /api/ai-coach?action=memory
- POST /api/ai-coach?action=memory with notes

The connection settings endpoint also accepts providerConsent. This consent is distinct from shareChessContext.

## Required server configuration

- AI_COACH_ENABLED=true
- AI_CONNECTOR_ENCRYPTION_KEY: 32 random bytes encoded as Base64 or 64 hex characters.
- Existing Supabase server environment variables for service-role database access.

No environment variables, production secrets, live Supabase tables or production deployments are changed by this PR.

## Limits and non-goals

- Only the OpenAI-compatible Chat Completions adapter is executable in this increment.
- Streaming, tools, native Gemini/Anthropic serializers, proactive coaching, and the user-facing settings/chat UI are not included.
- Hybrid memory is deliberately bounded: recent chat turns plus user-edited notes. Automatic long-term memory extraction is not included. Users can purge their saved conversations and notes, including while Private Only mode is active.
- The model is an explanation layer, not the chess rules authority. Veyra's local engine provides deterministic evidence when a position is supplied.
- Provider tests are mocked. No real user API key is used by automated tests.
- No merge or production deployment.

## Verification

- npm run check:ai-security: provider transport, prompt injection, message-role validation, encryption and sanitization.
- npm run check:ai-connections: BYOK ownership, consent settings and safe API responses.
- npm run check:ai-chat: authenticated chat, privacy boundaries, conversation history, memory modes, quota, concurrency, chess evidence and provider failures.
- npm run check:ai-coach-migration: isolated Postgres 17 migration, RLS, grants, owner-bound messages, consent defaults, quota and concurrency RPCs.
- GitHub Actions runs the AI security, adapter, chess evidence, migration, connection and chat suites five times.
