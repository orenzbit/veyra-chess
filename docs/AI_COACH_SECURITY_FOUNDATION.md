# Veyra AI Coach security foundation

**Status: first security foundation only. Not a complete AI Coach release.**

## Included in this increment

- OpenAI-compatible Chat Completions request builder with a fixed request shape. Tool/function calling and streaming are intentionally not enabled.
- HTTPS-only provider base URLs, port 443 only, domain names only, and IPv4 DNS resolution.
- Rejects loopback, private, link-local, shared, documentation, benchmark, multicast, and reserved IPv4 ranges.
- Pins the validated DNS address for the actual TLS request, keeps hostname-based TLS verification, and does not follow redirects.
- Request/response size caps, request timeout, and generic provider errors that do not echo provider response bodies.
- AES-256-GCM API-key encryption with authenticated associated data bound to both user ID and connection ID.
- Fixed coach policy and a strict allowlist of chess context fields. Raw PGN, arbitrary account fields, user IDs, email addresses, and conversation history are not forwarded by the prompt builder.
- Explicit server-side sharing consent is required before building a provider prompt. The caller must load this consent from the authenticated user's server-side settings, never from a client-supplied boolean.
- Common email, phone, UUID, and API-token patterns are redacted from text fields before they are sent.

## Deliberate V1 limits

- This is only the security foundation. It does not yet create persistent API connections, database tables, API endpoints, the Coach UI, or the Knowledge Admin UI.
- Only OpenAI-compatible Chat Completions with Bearer authentication is supported by this request helper. A custom URL alone does not make an arbitrary protocol compatible.
- Provider URLs must resolve to public IPv4 addresses and use HTTPS on port 443. IPv6-only and nonstandard-port providers are rejected in this increment.
- No raw PGN, usernames, emails, account IDs, or chat history are sent by the prompt builder. The model receives the current question, validated chess fields, and selected reference material after explicit consent.
- Pattern redaction is a best-effort minimization layer, not a guarantee that every possible secret or personal detail is detected.
- Prompt injection cannot be eliminated by prompt wording or filters. Impact is limited by giving the model no tools, no database access, no network access, no secrets in its prompt, and no ability to perform account actions.
- Model output remains untrusted. The eventual UI must render it as text, not executable HTML, and must never execute model-generated code or SQL.

## Required deployment configuration for a future integration

**AI_CONNECTOR_ENCRYPTION_KEY** must be set only in the server-side Netlify Functions environment. It must contain 32 random bytes encoded as Base64 or 64 hexadecimal characters. Do not put it in source code, client configuration, Supabase rows, or logs. This increment does not set or rotate any production secret.

## Verification

**scripts/check-ai-security.mjs** has six suites covering URL/IP validation, DNS pinning, HTTPS request handling, key encryption/ownership binding, prompt/data minimization, and error redaction. The local run completed five passes (30/30 suite passes) using mocked DNS and HTTPS. These are deterministic unit tests, not proof of real-provider compatibility or production isolation. GitHub Actions is configured to repeat the suite five times on the PR.

## Next implementation gates

1. Add the server-only connection and knowledge tables through a CLI-generated migration, then test grants and row ownership in disposable PostgreSQL.
2. Add authenticated, owner-scoped connection CRUD and model discovery endpoints. Never return stored plaintext API keys.
3. Add the chat endpoint, load sharing consent from the authenticated user's server-side record, and assemble only that user's authorized chess context.
4. Add the owner-only Knowledge Admin interface with draft/publish, immutable version history, and rollback. Security policy stays in code and cannot be overridden by knowledge documents.
5. Add account-isolation, prompt-injection, SSRF, secret-redaction, and browser acceptance tests before any deployment.

No production database, production environment variable, merge, or deployment was changed by this increment.
