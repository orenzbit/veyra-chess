# Third-Party Notices

## cm-chessboard
Repository: https://github.com/shaack/cm-chessboard
License: MIT
Usage: Chessboard rendering and interaction.

## cm-chessboard standard piece artwork
Repository: https://github.com/shaack/cm-chessboard
License: CC BY-SA 3.0
Usage: Unmodified standard SVG artwork only; approved exception to the MIT-only code policy.
File: `public/vendor/cm-chessboard/pieces/standard.svg`
Source: https://github.com/shaack/cm-chessboard/blob/2069b9ef3c10f1e2f005dad9eb9a2c35ee60a865/assets/pieces/standard.svg
Authors: Cburnett and Rfc1394 (Wikimedia Commons); adapted for cm-chessboard by Stefan Haack.
License terms: https://creativecommons.org/licenses/by-sa/3.0/
SHA256: `b85bba95342a9483420999cedeb1c503e6db16cdd7a0da1f3a228549a13134c5`
The upstream attribution and license are retained in the SVG. This exception does not cover other assets or the noncommercial Staunty set.

## Chess Art
Repository: https://github.com/maurimo/chess-art
License: MIT
Usage: Legacy PRMI artwork retained on disk; no longer selected by the application's boards.

## React 18.2.0
Repository: https://github.com/facebook/react
License: MIT
Usage: UI runtime via cdnjs CDN.
Runtime URLs:
- https://cdnjs.cloudflare.com/ajax/libs/react/18.2.0/umd/react.production.min.js
- https://cdnjs.cloudflare.com/ajax/libs/react-dom/18.2.0/umd/react-dom.production.min.js

## Chessy engine
Repository: https://github.com/den-run-ai/chessy
License: MIT
Usage: browser/WASM analysis engine.

## Veyra Openings dataset
- Source: authored for Veyra Chess (`data-src/tabia-openings.txt` → `public/data/openings.json`)
- License: MIT
- Notes: no third-party opening tables used; every line validated move-by-move.

## js-chess-engine
- Source: https://github.com/josefjadrny/js-chess-engine (npm `js-chess-engine`)
- License: MIT
- Copyright (c) Josef Jadrny
- Use: rules and move-generation core, bundled with Veyra's own MIT rules API (`rules-src/chess-compat.mjs`) into `public/vendor/veyra-rules/`.

## daxaur/tabia — opening repertoires and module format
- Source: https://github.com/daxaur/tabia (data files `src/data/*.js` only)
- License: MIT
- Copyright (c) 2026 dax
- Notes: 14 repertoires and the repertoire module format. The vendor files of that repository (Stockfish and piece sets) are not used here.

## Anthropic claude-code-security-review
- Source: https://github.com/anthropics/claude-code-security-review
- License: MIT
- Use: development tooling only (security-review criteria); not shipped to users.


## chess-elo-guesser-ai
Repository: https://github.com/dubiouscandle/chess-elo-guesser-ai
License: MIT
Copyright: (c) 2025 Gavin Liu; LICENSE checked at commit c91ee4d5ca0e7f6b278a399b6a941aedb2d5a2a1
Usage: Idea only, credited: guessing a player's rating from the moves of one game, used by Analyze it yourself. No code, model or data is copied; the project's code is a PyTorch model and Flask server that Veyra does not use.

## ALTCHA
Repository: https://github.com/altcha-org/altcha
License: MIT
Version: altcha@3.3.0 (npm). The vendored file `public/vendor/altcha/altcha.i18n.min.js` is byte-identical to `dist/main/altcha.i18n.min.js` of that package (sha256 `6274613eb63f019f256327a371155710f17b1ff7d2b5cfcc8b8fa50e8dc056bc`); `npm run check:human` verifies this.
Usage: Self-hosted proof-of-work human check. PBKDF2 runs on browser WebCrypto; the bundle contains no WebAssembly, so the optional `hash-wasm` dependency is not shipped.

## altcha-lib
Repository: https://github.com/altcha-org/altcha-lib
License: MIT
Usage: Server-side creation and verification of human-check challenges in `netlify/functions/human.mjs`.

## Historical opening research

Only aggregate factual counts of replies at positions occurring in at least five games are bundled. No games, commentary, code, models or assets are redistributed. The championship source credits mainali123/Chess-Dataset and PGN Mentor. Upstream game redistribution rights have not been established. Archive fingerprints are in docs/evidence/opening-sources.json.

https://github.com/jessupthefish/chess-game-db · World championship reply counts only. The project cites PGN Mentor via mainali123/Chess-Dataset

License: MIT

MIT License

Copyright (c) 2026 Steven Jessup

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


https://github.com/nguyenpham/ocgdb · Database format reviewed only

License: MIT

MIT License

Copyright (c) 2021 nguyenpham

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.


https://github.com/iAmEthanMai/chess-games-dataset · Aggregate reply counts for practical trap checks, reconstructed from legally verified move sequences. No CSV files redistributed.

License: MIT

MIT License

Copyright (c) 2020 Ethan Mai

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
