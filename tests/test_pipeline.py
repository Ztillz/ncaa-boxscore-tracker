import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("pipeline", ROOT / "run_update.py")
pipeline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pipeline)


class PipelineTests(unittest.TestCase):
    def test_tournament_field_excludes_other_postseason_and_unfinished_games(self):
        events = []
        remaining = list(range(64))
        while len(remaining) > 1:
            next_round = []
            for index in range(0, len(remaining), 2):
                a, b = remaining[index:index + 2]
                headline = "Men's Basketball Championship - National Championship" if len(remaining) == 2 else "NCAA Men's Basketball Championship - East Region - 1st Round"
                events.append({"id": str(len(events)), "season": {"year": 2026},
                               "status": {"type": {"completed": True}}, "competitions": [{
                                   "notes": [{"headline": headline}],
                                   "competitors": [{"id": str(t), "team": {"displayName": f"Team {t}"}} for t in (a, b)]}]})
                next_round.append(a)
            remaining = next_round
        # Duplicate discovery must not inflate the field. Other postseason and live games do not qualify.
        events += [events[0], {"id": "nit", "season": {"year": 2026}, "status": {"type": {"completed": True}},
                              "competitions": [{"notes": [{"headline": "NIT - National Championship"}],
                                                "competitors": [{"id": "nit-a", "team": {"displayName": "Other"}}]}]},
                   {"id": "live", "season": {"year": 2026}, "status": {"type": {"completed": False}},
                    "competitions": [{"notes": [{"headline": "NCAA Men's Basketball Championship - First Four"}]}]}]
        field = pipeline.build_tournament_field(events, 2026)
        self.assertEqual(len(field["team_ids"]), 64)
        self.assertEqual(field["games"], 63)
        self.assertNotIn("nit-a", field["team_ids"])
        with self.assertRaises(ValueError):
            pipeline.build_tournament_field(events[:-4], 2026)

    def test_published_tournament_fields(self):
        for year in (2025, 2026):
            field = json.loads((ROOT / f"docs/data/tournaments/{year}.json").read_text(encoding="utf-8"))
            self.assertTrue(field["complete"])
            self.assertEqual(field["tournament_year"], year)
            self.assertEqual(len(field["team_ids"]), 68)
            self.assertEqual(len(set(field["team_ids"])), 68)
            self.assertEqual(len(set(field["event_ids"])), 67)

    def test_final_scores_survive_missing_boxscore(self):
        game = pipeline.normalize_game({"header": {"id": "123", "competitions": [{
            "date": "2026-01-10T01:00Z", "status": {"type": {"completed": True}},
            "competitors": [{"id": "a", "team": {"id": "a", "displayName": "A"}, "score": "80"},
                            {"id": "b", "team": {"id": "b", "displayName": "B"}, "score": "70"}]
        }]}}, 2026)
        self.assertEqual(len(game["team_games"]), 2)
        self.assertEqual(game["team_games"][0]["team_score"], 80)
        self.assertEqual(game["team_games"][0]["game_date"], "2026-01-09")
        self.assertFalse(game["team_games"][0]["boxscore_available"])
        self.assertIsNone(game["team_games"][0]["three_point_percentage"])

    def test_missing_is_not_zero(self):
        stats = pipeline.normalize_stats({})
        self.assertIsNone(stats["stocks"])
        self.assertIsNone(stats["three_point_percentage"])
        self.assertIsNone(stats["points_in_the_paint"])
        self.assertIsNone(pipeline.percentage(0, 0))
        self.assertEqual(pipeline.percentage(0, 3), 0)

    def test_shooting_and_turnovers(self):
        stats = pipeline.normalize_stats({"fieldGoalsMade-fieldGoalsAttempted": "30-60",
                                         "threePointFieldGoalsMade-threePointFieldGoalsAttempted": "10-25",
                                         "turnovers": "8", "totalTurnovers": "10", "steals": "3", "blocks": "2"})
        self.assertAlmostEqual(stats["two_point_percentage"], 57.143)
        self.assertEqual(stats["three_point_percentage"], 40)
        self.assertEqual(stats["turnovers"], 10)
        self.assertEqual(stats["stocks"], 5)

    def test_published_dataset_invariants(self):
        index = json.loads((ROOT / "docs/data/index.json").read_text(encoding="utf-8"))
        for season in index["seasons"]:
            data = json.loads((ROOT / f"docs/data/{season}/season.json").read_text(encoding="utf-8"))
            rows = data["team_games"]
            lookup = {(r["game_id"], r["team_id"]): r for r in rows}
            self.assertEqual(len(rows), len(lookup), "Duplicate team-game row")
            self.assertEqual(data["metadata"]["games"] * 2, len(rows))
            conferences = {c["id"] for c in data["conferences"]}
            for team in data["teams"]:
                self.assertIn(team["conference_id"], conferences)
            by_team = {}
            for row in rows:
                opp = lookup[(row["game_id"], row["opponent_id"])]
                self.assertEqual(row["team_score"], opp["opponent_score"])
                self.assertNotEqual(row["team_score"], opp["team_score"])
                self.assertGreaterEqual(row["team_score"], 0)
                for key in ["two_point_percentage", "three_point_percentage", "free_throw_percentage"]:
                    if row[key] is not None:
                        self.assertTrue(0 <= row[key] <= 100)
                self.assertTrue((ROOT / f"docs/data/{season}/games/{row['game_id']}.json").exists())
                by_team.setdefault(row["team_id"], []).append(row["game_number"])
            for sequence in by_team.values():
                self.assertEqual(sequence, list(range(1, len(sequence) + 1)))


if __name__ == "__main__":
    unittest.main()
