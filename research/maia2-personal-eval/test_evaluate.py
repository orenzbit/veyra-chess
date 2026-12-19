"""Unit guard and deterministic acceptance checks; all evidence is synthetic."""
import unittest
from evaluate import split_games, validate_dist, temporal_style, task_track, target_user_success_rate

class EvaluationTests(unittest.TestCase):
    def test_rounded_distribution_and_exact_legal_alignment(self):
        validate_dist("ok", {"a": .5, "b": .4999}, {"a", "b"})
        with self.assertRaises(ValueError):
            validate_dist("bad", {"a": .5}, {"a", "b"})

    def test_split_keeps_whole_games_and_uses_latest_dates(self):
        rows = [{"game_id": f"g{i}", "date": f"2026-01-{i+1:02d}"} for i in range(10)]
        train, held = split_games(rows, .2)
        self.assertEqual(len(held), 2)
        self.assertFalse(train & held)
        self.assertEqual(held, {"g8", "g9"})

    def test_small_style_samples_are_insufficient(self):
        rows = [{"game_id": f"g{i}", "date": f"2026-01-{i+1:02d}", "position_id": "p0",
                 "legal_moves": ["a", "b"], "human_move": "a",
                 "base": {"a": .5, "b": .5}, "personal": {"a": .5, "b": .5}} for i in range(10)]
        self.assertEqual(temporal_style(rows, .2, 200, 7)["status"], "INSUFFICIENT_EVIDENCE")

    def test_40_to_60_target_and_cap(self):
        self.assertAlmostEqual(target_user_success_rate(.4), .6)
        self.assertEqual(target_user_success_rate(.8), 1.0)
        rows = [{"cohort": "weakness", "bucket": "tactics", "time_control": "rapid", "task_id": str(i),
                 "human_success": i < 40, "personal_success": i < 60} for i in range(100)]
        report = task_track(rows, 500, 7, .05)[0]
        self.assertEqual(report["human_success_rate"], .4)
        self.assertAlmostEqual(report["target_personal_success_rate"], .6)
        self.assertEqual(report["personal_success_rate"], .6)
        self.assertIn(report["status"], {"TARGET_MET", "TARGET_MISSED", "INCONCLUSIVE"})
        self.assertEqual(report["status"], "INCONCLUSIVE")

    def test_weakness_target_met_and_missed_are_separate_from_uncertain(self):
        def rows(candidate_count):
            return [{"cohort": "weakness", "bucket": "endgames", "time_control": "rapid", "task_id": str(i),
                     "human_success": i < 200, "personal_success": i < candidate_count} for i in range(500)]
        met = task_track(rows(400), 500, 9, .05)[0]
        missed = task_track(rows(50), 500, 9, .05)[0]
        self.assertEqual(met["status"], "TARGET_MET")
        self.assertEqual(missed["status"], "TARGET_MISSED")

    def test_strength_requires_two_sided_equivalence_and_one_bucket_group(self):
        rows = [{"cohort": "strength", "bucket": "openings", "time_control": "blitz", "task_id": str(i),
                 "human_success": i % 2 == 0, "personal_success": i % 2 == 0} for i in range(5000)]
        report = task_track(rows, 200, 5, .05)[0]
        self.assertEqual(report["strength_equivalence_status"], "EQUIVALENT")
        self.assertAlmostEqual(report["personal_minus_human_rate_95pct_paired_task_bootstrap_ci"][0], -.05, delta=.02)
        sparse = [{"cohort": "strength", "bucket": "sparse", "time_control": "blitz", "task_id": f"s{i}",
                   "human_success": i % 2 == 0, "personal_success": i % 2 == 0} for i in range(40)]
        sparse_report = task_track(sparse, 200, 5, .05)[0]
        self.assertEqual(sparse_report["strength_equivalence_status"], "INCONCLUSIVE")
        rows[0]["bucket"] = "other"
        result = task_track(rows, 200, 5, .05)
        self.assertEqual(len(result), 2)
        self.assertEqual({r["status"] for r in result}, {"INSUFFICIENT_EVIDENCE", "EQUIVALENT"})

    def test_zero_success_baseline_is_uninformative(self):
        rows = [{"cohort": "weakness", "bucket": "synthetic", "time_control": "rapid", "task_id": str(i),
                 "human_success": False, "personal_success": False} for i in range(40)]
        report = task_track(rows, 200, 3, .05)[0]
        self.assertEqual(report["status"], "UNINFORMATIVE_ZERO_BASELINE")

if __name__ == "__main__":
    unittest.main()
