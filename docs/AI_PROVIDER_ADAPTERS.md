# Veyra AI Coach: provider adapter increment

**Status:** first provider-adapter increment. It is not yet a complete BYOK connection manager or user-facing coach.

## Included

- A compiled adapter registry with an explicit OpenAI-compatible Chat Completions adapter.
- Normalization of assistant text, finish reason, provider request ID, provider model, and token usage.
- Explicit capability declarations. Streaming, tools, vision, JSON mode, and model discovery are currently disabled.
- Manual provider selection: a request uses exactly the selected adapter and connection. There is no silent fallback.
- Adapter code is compiled and maintained by Veyra. Users may supply connection details, but cannot upload or execute adapter code.
- Output token limits are checked before a provider request.
- Regression tests for standard and block-based text responses, malformed responses, manual selection, no fallback, and token limits.

## Important scope limits

- Only OpenAI-compatible Chat Completions is executable in this increment.
- Gemini Native and Anthropic Native adapters are not implemented yet. They require their own request/response serializers and safe authentication-header handling.
- A custom URL and API key do not define an arbitrary API protocol. A provider must implement a supported adapter or be added through a reviewed Veyra code change.
- The adapter currently relies on the security transport in `ai-security.mjs`, which enforces HTTPS, public IPv4 DNS resolution and pinning, port 443, no redirects, and request/response caps.
- The adapter does not perform chess analysis. It receives structured chess evidence from the future Veyra orchestrator and explains it.

## Verification

Run `npm run check:ai-provider-adapters`. The CI workflow repeats this test suite five times. These are adapter unit tests with a mocked transport, not live-provider interoperability tests.

## Next increments

1. Add the user-owned connection schema and owner-scoped CRUD endpoints.
2. Add native Gemini and Anthropic adapters using the same hardened transport.
3. Add a chess benchmark corpus and engine-backed verification.
4. Add the AI usage optimizer and persistent/private memory.
