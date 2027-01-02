#!/bin/sh
# Trains an ensemble for one player. Run from course-system/:
#   [KEEP=0.5] [NETS=5] [INIT=net.bin LR=0.0005] sh scripts/train-player.sh ../../Tal.pgn Tal work/tal/full
set -e
pgn=$1; name=$2; out=$3; mkdir -p "$out"
i=0
for cfg in "0.45 0.3" "0.45 0.3" "0.35 0.3" "0.55 0.2" "0.4 0.5"; do
  i=$((i+1)); [ $i -gt "${NETS:-5}" ] && break; set -- $cfg
  grep -q "^best validation" "$out/s$i.log" 2>/dev/null && continue
  SEED=$i DROP=$1 DECAY=${FIXDECAY:-$2} ./tal-net/target/release/talnet train "$pgn" "$name" "$out/s$i.bin" 60 > "$out/s$i.log" 2>&1
done
ls "$out"/s*.bin | paste -sd, > "$out/nets.txt"
