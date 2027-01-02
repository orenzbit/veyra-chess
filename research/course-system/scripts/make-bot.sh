#!/bin/sh
# The whole bot for one player: networks, candidates, engine opinion, second judge, result on practice games.
# Run from course-system/ after: (cd tal-net && cargo build --release)
#   sh scripts/make-bot.sh ../../Tal.pgn Tal work/tal/full
# Fewer games: KEEP=0.5. Start from the other players' net: INIT=work/pre/others.bin LR=0.0004 FIXDECAY=0.05
# The vault games are not touched here.
set -e
pgn=$1; name=$2; out=$3
sh scripts/train-player.sh "$pgn" "$name" "$out"
for s in val test; do
  ./tal-net/target/release/talnet cands "$(cat "$out/nets.txt")" "$pgn" "$name" $s "$out/$s.cands"
  sh scripts/score.sh "$out/$s.cands" "$out/$s.scored" "${MAX:-4000}"
done
node scripts/rerank.mjs train "$out/val.scored" "$out/judge.json"
node scripts/rerank.mjs eval "$out/judge.json" "$out/test.scored"
