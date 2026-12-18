"""Create explicit synthetic style and paired-task smoke-test inputs."""
import json
import hashlib
from pathlib import Path
ROOT = Path(__file__).parent / "fixtures"
ROOT.mkdir(exist_ok=True)
with (ROOT / "style_synthetic.jsonl").open("w", encoding="utf-8") as f:
    for game in range(120):
        for ply in range(10):
            row = {
                "game_id": f"fixture-game-{game:03d}", "date": f"2026-{1 + game // 28:02d}-{1 + game % 28:02d}",
                "position_id": f"abstract-ply-{ply:02d}", "legal_moves": ["move-A", "move-B"],
                "human_move": "move-A" if (game + ply) % 4 else "move-B",
                "base": {"move-A": 0.5, "move-B": 0.5}, "personal": {"move-A": 0.75, "move-B": 0.25},
            }
            f.write(json.dumps(row) + "\n")
with (ROOT / "tasks_synthetic.jsonl").open("w", encoding="utf-8") as f:
    # Fixture only: the human solves 40/100 and candidate 60/100 in weakness tasks.
    for task in range(100):
        row = {"cohort": "weakness", "bucket": "synthetic-fixture-only", "time_control": "fixture",
               "task_id": f"weakness-{task:03d}", "human_success": task < 40,
               "personal_success": task < 60}
        f.write(json.dumps(row) + "\n")
    # Candidate matches the human exactly on a separate synthetic strength bucket.
    for task in range(100):
        row = {"cohort": "strength", "bucket": "synthetic-fixture-only", "time_control": "fixture",
               "task_id": f"strength-{task:03d}", "human_success": task < 70,
               "personal_success": task < 70}
        f.write(json.dumps(row) + "\n")
print("Wrote synthetic-only fixtures under", ROOT)
style_path, task_path = ROOT / "style_synthetic.jsonl", ROOT / "tasks_synthetic.jsonl"
style_hash = hashlib.sha256(style_path.read_bytes()).hexdigest()
task_hash = hashlib.sha256(task_path.read_bytes()).hexdigest()
base_id = hashlib.sha256(b"synthetic-only base artifact fixture").hexdigest()
personal_id = hashlib.sha256(b"synthetic-only personal artifact fixture").hexdigest()
dataset_id = hashlib.sha256(f"style:{style_hash}\ntasks:{task_hash}\n".encode()).hexdigest()
manifest = {
    "schema_version": 1, "base_artifact_sha256": base_id, "personal_artifact_sha256": personal_id,
    "human_dataset_id": dataset_id, "style_input_sha256": style_hash, "tasks_input_sha256": task_hash,
    "weakness_multiplier": 1.5, "weakness_target_cap": 1.0, "strength_equivalence_margin": 0.05,
    "fixture_only": True,
}
(ROOT / "manifest_synthetic.json").write_text(json.dumps(manifest, indent=2, sort_keys=True) + "\n", encoding="utf-8")
