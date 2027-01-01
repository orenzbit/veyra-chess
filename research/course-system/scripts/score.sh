#!/bin/sh
# Runs the engine scoring on two cores: sh scripts/score.sh <in.jsonl> <out.jsonl> [max positions]
node scripts/score-candidates.mjs "$1" "$2.p0" "${3:-1e9}" 0 2 &
node scripts/score-candidates.mjs "$1" "$2.p1" "${3:-1e9}" 1 2 &
wait
cat "$2.p0" "$2.p1" > "$2" && rm "$2.p0" "$2.p1"
