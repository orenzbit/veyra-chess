#!/bin/sh
# One net that learned from the OTHER players (never from a game of Tal or Morphy), to start from.
# Run from course-system/: sh scripts/pretrain.sh work/pre
set -e
D=../..; P=""; N=""; out=$1; mkdir -p "$out"
for n in Anand Anderssen Capablanca Carlsen Fischer Karpov Kasparov Marshall Nakamura PolgarJ; do
  S=$n; [ $n = PolgarJ ] && S=Polgar; P="$P,$D/$n.pgn"; N="$N,$S"
done
EXCLUDE=Tal,Morphy KEEP=0.13 SEED=1 DROP=0.35 DECAY=0.05 ./tal-net/target/release/talnet train "${P#,}" "${N#,}" "$out/others.bin" 60 > "$out/others.log" 2>&1
