#!/usr/bin/env python3
"""Bounded offline evaluation for one frozen base and one personal candidate."""
from __future__ import annotations
import argparse
import datetime
import hashlib
import json
import math
import re
import random
import sys
from collections import defaultdict
from pathlib import Path

MAX_ROWS = 100_000
MAX_BOOTSTRAP = 10_000
STYLE_MIN_GAMES = 20
STYLE_MIN_POSITIONS = 200
TASK_MIN_PAIRS_PER_BUCKET = 30
ROUNDING_TOLERANCE = 0.00005


def read_jsonl(path: Path, cap: int = MAX_ROWS):
    rows = []
    with path.open(encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            if not line.strip():
                continue
            if len(rows) >= cap:
                raise ValueError(f"{path}: row cap ({cap}) exceeded")
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                raise ValueError(f"{path}:{n}: invalid JSON") from exc
            if not isinstance(obj, dict):
                raise ValueError(f"{path}:{n}: row must be an object")
            rows.append(obj)
    return rows


def validate_dist(name, dist, legal):
    if not isinstance(dist, dict) or set(dist) != legal:
        raise ValueError(f"{name}: distribution keys must exactly equal legal_moves")
    vals = list(dist.values())
    if not all(isinstance(v, (int, float)) and math.isfinite(v) and 0 <= v <= 1 for v in vals):
        raise ValueError(f"{name}: probabilities must be finite values in [0,1]")
    if abs(sum(vals) - 1) > len(vals) * ROUNDING_TOLERANCE + 1e-7:
        raise ValueError(f"{name}: distribution exceeds Maia four-decimal rounding tolerance")
    return {k: float(v) for k, v in dist.items()}


def split_games(rows, holdout_fraction):
    by_game = {}
    for r in rows:
        gid, date = r.get("game_id"), r.get("date")
        if not isinstance(gid, str) or not gid or not isinstance(date, str) or not date:
            raise ValueError("style rows require non-empty game_id and date")
        try:
            datetime.date.fromisoformat(date)
        except ValueError as exc:
            raise ValueError(f"game {gid}: date must use YYYY-MM-DD") from exc
        if gid in by_game and by_game[gid] != date:
            raise ValueError(f"game {gid}: conflicting dates")
        by_game[gid] = date
    ordered = sorted(by_game.items(), key=lambda x: (x[1], x[0]))
    if len(ordered) < 2:
        raise ValueError("need at least two whole games for temporal split")
    n_hold = min(max(1, math.ceil(len(ordered) * holdout_fraction)), len(ordered)-1)
    return {g for g, _ in ordered[:-n_hold]}, {g for g, _ in ordered[-n_hold:]}


def bootstrap_interval(values, reps, seed):
    """Percentile interval from resampling independent game/task clusters."""
    items = list(values.values()) if isinstance(values, dict) else list(values)
    rng = random.Random(seed)
    means = []
    for _ in range(reps):
        means.append(sum(items[rng.randrange(len(items))] for _ in items) / len(items))
    means.sort()
    return [means[int(.025*(reps-1))], means[int(.975*(reps-1))]]


def widen_with_hoeffding(interval, estimate, n, value_range, alpha=.05):
    """Keep finite-sample intervals non-zero even when paired values all match."""
    low, high = value_range
    radius = (high-low) * math.sqrt(math.log(2/alpha)/(2*n))
    return [max(low, min(interval[0], estimate-radius)), min(high, max(interval[1], estimate+radius))]


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as f:
        for block in iter(lambda: f.read(1024*1024), b""):
            digest.update(block)
    return digest.hexdigest()


def dataset_id(style_hash, task_hash):
    return hashlib.sha256(f"style:{style_hash}\ntasks:{task_hash}\n".encode()).hexdigest()


def temporal_style(rows, holdout_fraction, reps, seed):
    train, holdout = split_games(rows, holdout_fraction)
    if train & holdout:
        raise AssertionError("whole-game leakage")
    observations = defaultdict(list)
    seen = set()
    for i, r in enumerate(rows):
        gid = r["game_id"]
        if gid not in holdout:
            continue
        position_id = r.get("position_id")
        if not isinstance(position_id, str) or not position_id:
            raise ValueError(f"style row {i}: position_id is required")
        if (gid, position_id) in seen:
            raise ValueError(f"style row {i}: duplicate position_id within game")
        seen.add((gid, position_id))
        moves, human_move = r.get("legal_moves"), r.get("human_move")
        if not isinstance(moves, list) or not moves or len(set(moves)) != len(moves):
            raise ValueError(f"style row {i}: legal_moves must be non-empty and unique")
        legal = set(moves)
        if human_move not in legal:
            raise ValueError(f"style row {i}: human_move is not legal")
        base = validate_dist(f"style row {i} base", r.get("base"), legal)
        personal = validate_dist(f"style row {i} personal", r.get("personal"), legal)
        observations[gid].append((
            -math.log(max(base[human_move], 1e-12)),
            -math.log(max(personal[human_move], 1e-12)),
            float(max(base, key=base.get) == human_move),
            float(max(personal, key=personal.get) == human_move),
        ))
    if not observations:
        raise ValueError("temporal holdout has no scored positions")
    game_nll_delta, game_base_hit, game_personal_hit = {}, {}, {}
    game_base_nll, game_personal_nll, n_positions = {}, {}, 0
    for gid, obs in observations.items():
        game_nll_delta[gid] = sum(x[1]-x[0] for x in obs)/len(obs)
        game_base_hit[gid] = sum(x[2] for x in obs)/len(obs)
        game_personal_hit[gid] = sum(x[3] for x in obs)/len(obs)
        game_base_nll[gid] = sum(x[0] for x in obs)/len(obs)
        game_personal_nll[gid] = sum(x[1] for x in obs)/len(obs)
        n_positions += len(obs)
    enough = len(observations) >= STYLE_MIN_GAMES and n_positions >= STYLE_MIN_POSITIONS
    return {
        "status": "SAMPLE_THRESHOLD_MET_UNVERIFIED" if enough else "INSUFFICIENT_EVIDENCE",
        "train_games": len(train), "holdout_games": len(observations), "holdout_positions": n_positions,
        "base_mean_nll_per_game": sum(game_base_nll.values())/len(game_base_nll),
        "personal_mean_nll_per_game": sum(game_personal_nll.values())/len(game_personal_nll),
        "personal_minus_base_nll_per_game": sum(game_nll_delta.values())/len(game_nll_delta),
        "personal_minus_base_nll_95pct_game_bootstrap_ci": bootstrap_interval(game_nll_delta, reps, seed),
        "base_top1_rate_per_game": sum(game_base_hit.values())/len(game_base_hit),
        "personal_top1_rate_per_game": sum(game_personal_hit.values())/len(game_personal_hit),
        "base_top1_95pct_game_bootstrap_ci": widen_with_hoeffding(bootstrap_interval(game_base_hit, reps, seed+1), sum(game_base_hit.values())/len(game_base_hit), len(game_base_hit), (0, 1)),
        "personal_top1_95pct_game_bootstrap_ci": widen_with_hoeffding(bootstrap_interval(game_personal_hit, reps, seed+2), sum(game_personal_hit.values())/len(game_personal_hit), len(game_personal_hit), (0, 1)),
        "minima": {"holdout_games": STYLE_MIN_GAMES, "holdout_positions": STYLE_MIN_POSITIONS},
    }


def target_user_success_rate(user_rate, multiplier=1.5):
    if not 0 <= user_rate <= 1 or multiplier <= 0:
        raise ValueError("rates must be in [0,1] and multiplier must be positive")
    return min(1.0, multiplier * user_rate)


def task_track(rows, reps, seed, strength_margin):
    groups = defaultdict(dict)
    for i, r in enumerate(rows):
        cohort, bucket, tc, task = (r.get("cohort"), r.get("bucket"), r.get("time_control"), r.get("task_id"))
        if cohort not in ("weakness", "strength"):
            raise ValueError(f"task row {i}: cohort must be weakness or strength")
        if not all(isinstance(v, str) and v for v in (bucket, tc, task)):
            raise ValueError(f"task row {i}: bucket, time_control, and task_id are required")
        human, personal = r.get("human_success"), r.get("personal_success")
        if type(human) is not bool or type(personal) is not bool:
            raise ValueError(f"task row {i}: success outcomes must be booleans")
        group_key = (cohort, bucket, tc)
        if task in groups[group_key]:
            raise ValueError(f"task row {i}: duplicate task_id in {group_key}")
        groups[group_key][task] = (float(human), float(personal))
    if not groups:
        raise ValueError("task input is empty")
    reports = []
    for index, (key, pairs) in enumerate(sorted(groups.items())):
        cohort, bucket, tc = key
        human_rate = sum(h for h, _ in pairs.values()) / len(pairs)
        personal_rate = sum(p for _, p in pairs.values()) / len(pairs)
        enough = len(pairs) >= TASK_MIN_PAIRS_PER_BUCKET
        rng = random.Random(seed+index)
        diffs, target_gaps = [], []
        ids = sorted(pairs)
        for _ in range(reps):
            sample = [pairs[ids[rng.randrange(len(ids))]] for _ in ids]
            h = sum(x[0] for x in sample)/len(sample)
            p = sum(x[1] for x in sample)/len(sample)
            diffs.append(p-h)
            if cohort == "weakness":
                target_gaps.append(p-target_user_success_rate(h))
        diffs.sort()
        point_diff = personal_rate-human_rate
        diff_ci = widen_with_hoeffding([diffs[int(.025*(reps-1))], diffs[int(.975*(reps-1))]], point_diff, len(pairs), (-1, 1))
        report = {
            "cohort": cohort, "bucket": bucket, "time_control": tc,
            "paired_tasks": len(pairs), "human_success_rate": human_rate,
            "personal_success_rate": personal_rate,
            "personal_minus_human_rate": personal_rate-human_rate,
            "personal_minus_human_rate_95pct_paired_task_bootstrap_ci": diff_ci,
            "status": "INSUFFICIENT_EVIDENCE" if not enough else "INCONCLUSIVE",
            "minima": {"paired_tasks_per_bucket_and_time_control": TASK_MIN_PAIRS_PER_BUCKET},
        }
        if cohort == "weakness":
            point_target = target_user_success_rate(human_rate)
            target_gaps.sort()
            target_point = personal_rate-point_target
            target_ci = widen_with_hoeffding([target_gaps[int(.025*(reps-1))], target_gaps[int(.975*(reps-1))]], target_point, len(pairs), (-1.5, 1))
            zero_baseline = human_rate == 0
            report.update({
                "target_multiplier": 1.5, "target_cap": 1.0,
                "target_personal_success_rate": point_target,
                "personal_minus_target_rate": personal_rate-point_target,
                "personal_minus_target_rate_95pct_paired_task_bootstrap_ci": target_ci,
                "status": "INSUFFICIENT_EVIDENCE" if not enough else "UNINFORMATIVE_ZERO_BASELINE" if zero_baseline else (
                    "TARGET_MET" if target_ci[0] >= 0 else "TARGET_MISSED" if target_ci[1] < 0 else "INCONCLUSIVE"
                ),
                "zero_human_baseline_uninformative": zero_baseline,
            })
        else:
            report["equivalence_margin"] = strength_margin
            report["strength_equivalence_status"] = "INSUFFICIENT_EVIDENCE" if not enough else (
                "EQUIVALENT" if diff_ci[0] >= -strength_margin and diff_ci[1] <= strength_margin
                else "NOT_EQUIVALENT" if diff_ci[1] < -strength_margin or diff_ci[0] > strength_margin
                else "INCONCLUSIVE"
            )
            report["status"] = report["strength_equivalence_status"]
        reports.append(report)
    return reports


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--style-jsonl", type=Path, required=True)
    p.add_argument("--tasks-jsonl", type=Path, required=True)
    p.add_argument("--manifest-json", type=Path, required=True)
    p.add_argument("--base-artifact-id", required=True)
    p.add_argument("--personal-artifact-id", required=True)
    p.add_argument("--holdout-fraction", type=float, default=.2)
    p.add_argument("--bootstrap-reps", type=int, default=2000)
    p.add_argument("--seed", type=int, default=20261204)
    p.add_argument("--strength-equivalence-margin", type=float, default=.05)
    args = p.parse_args(argv)
    if not 0.1 <= args.holdout_fraction <= .5:
        p.error("--holdout-fraction must be between 0.1 and 0.5")
    if not 200 <= args.bootstrap_reps <= MAX_BOOTSTRAP:
        p.error(f"--bootstrap-reps must be 200..{MAX_BOOTSTRAP}")
    if not 0 <= args.strength_equivalence_margin <= .5:
        p.error("--strength-equivalence-margin must be between 0 and 0.5")
    try:
        manifest = json.loads(args.manifest_json.read_text(encoding="utf-8"))
        if not isinstance(manifest, dict):
            raise ValueError("manifest must be a JSON object")
        if manifest.get("schema_version") != 1:
            raise ValueError("manifest schema_version must be 1")
        for key, value in (("base_artifact_sha256", args.base_artifact_id), ("personal_artifact_sha256", args.personal_artifact_id)):
            if not re.fullmatch(r"[0-9a-f]{64}", value):
                raise ValueError(f"{key} must be a lowercase SHA-256 hex digest")
            if manifest.get(key) != value:
                raise ValueError(f"manifest {key} does not match the requested artifact identity")
        style_hash, task_hash = sha256_file(args.style_jsonl), sha256_file(args.tasks_jsonl)
        if manifest.get("style_input_sha256") != style_hash or manifest.get("tasks_input_sha256") != task_hash:
            raise ValueError("manifest input hashes do not match the JSONL files")
        data_id = dataset_id(style_hash, task_hash)
        if manifest.get("human_dataset_id") != data_id:
            raise ValueError("manifest human_dataset_id does not match paired input hashes")
        if manifest.get("weakness_multiplier") != 1.5 or manifest.get("weakness_target_cap") != 1.0:
            raise ValueError("manifest weakness target must pin multiplier 1.5 and cap 1.0")
        if manifest.get("strength_equivalence_margin") != args.strength_equivalence_margin:
            raise ValueError("manifest strength_equivalence_margin does not match the CLI value")
        result = {
            "evidence_label": "INPUT DATA NOT AUTHENTICATED BY THIS HARNESS",
            "artifact_identity": {"base_sha256": args.base_artifact_id, "personal_candidate_sha256": args.personal_artifact_id,
                                  "human_dataset_sha256": data_id},
            "input_sha256": {"style": style_hash, "tasks": task_hash},
            "style_temporal_holdout": temporal_style(read_jsonl(args.style_jsonl), args.holdout_fraction, args.bootstrap_reps, args.seed),
            "paired_task_evaluation": task_track(read_jsonl(args.tasks_jsonl), args.bootstrap_reps, args.seed, args.strength_equivalence_margin),
            "interpretation": "Offline acceptance metrics only. Sample-count labels do not verify inputs, artifacts, buckets, time controls, or leakage.",
        }
    except (OSError, ValueError) as exc:
        print(f"evaluation error: {exc}", file=sys.stderr)
        return 2
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
