# Veyra AI Coach: chess evidence and verification increment

## Purpose

The AI model is not the chess rules authority or evaluation engine. Veyra supplies deterministic evidence from the existing chess stack and validates candidate moves before they are described as legal.

## Included

- Uses the existing Veyra WASM chess engine through `loadEngine()`.
- Validates FEN with the existing Veyra rules module before engine work.
- Caps search at depth 8 / 50,000 nodes by default and depth 12 / 250,000 nodes maximum.
- Validates the engine's best move against the legal-move list from Veyra's existing rules layer.
- Returns evaluation in centipawns from White's point of view, plus depth, node count, engine version and source.
- Verifies an AI-suggested UCI move is legal.
- Reports whether a legal suggestion matches the engine's top choice. A legal move that differs from the top choice is not automatically labelled incorrect.
- Keeps a bounded 128-entry process-local LRU cache keyed by FEN, engine version and search budget. It stores only deterministic board-analysis evidence, not user identity or conversation data.
- Uses no external AI provider and consumes no user API tokens.

## Limitations

- The current engine API returns a principal best move, not a full MultiPV line. This increment does not claim to validate every strategic explanation or every legal alternative.
- Engine scores are search results, not mathematical proof of a position's objective value.
- The cache is process-local and may be lost when Netlify recycles a function instance.
- No changes are made to the existing Chess DNA engine or its stored data.

## Verification

Run `npm run check:ai-chess-evidence`. Tests use an injected deterministic engine stub and the real Veyra rules layer. They do not require an API key or call an external provider.
