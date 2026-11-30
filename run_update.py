"""Fetch final NCAA D-I men's boxscores and build a self-contained Pages dataset.

Python standard library only. Seasons are end years: 2027 = 2026-27.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
from datetime import date, datetime, timedelta, timezone
import json
import os
from pathlib import Path
import time
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ROOT = Path(__file__).resolve().parent
BASE = "https://site.api.espn.com/apis"
SPORT = "sports/basketball/mens-college-basketball"


def fetch(url):
    for attempt in range(4):
        try:
            with urlopen(Request(url, headers={"User-Agent": "NCAABoxscoreTracker/1.0"}), timeout=45) as response:
                return json.load(response)
        except Exception:
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_suffix(path.suffix + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(temp, path)


def number(value):
    try:
        return float(str(value).replace("%", ""))
    except (ValueError, TypeError):
        return None


def pair(value):
    parts = str(value or "").split("-")
    return tuple(map(number, parts)) if len(parts) == 2 else (None, None)


def percentage(made, attempted):
    return round(100 * made / attempted, 3) if made is not None and attempted else None


def normalize_stats(stats):
    result = {}
    for source, prefix in [("fieldGoalsMade-fieldGoalsAttempted", "field_goals"),
                           ("threePointFieldGoalsMade-threePointFieldGoalsAttempted", "three_point_field_goals"),
                           ("freeThrowsMade-freeThrowsAttempted", "free_throws")]:
        made, attempted = pair(stats.get(source))
        result[prefix + "_made"] = made
        result[prefix + "_attempted"] = attempted
    mapping = {"totalRebounds": "rebounds", "offensiveRebounds": "offensive_rebounds",
               "defensiveRebounds": "defensive_rebounds", "assists": "assists", "steals": "steals",
               "blocks": "blocks", "turnovers": "turnovers", "fouls": "personal_fouls",
               "turnoverPoints": "points_from_turnovers", "fastBreakPoints": "fast_break_points",
               "pointsInPaint": "points_in_the_paint", "largestLead": "biggest_lead",
               "secondChancePoints": "second_chance_points"}
    for source, target in mapping.items():
        result[target] = number(stats.get(source))
    if stats.get("totalTurnovers") is not None:
        result["turnovers"] = number(stats["totalTurnovers"])
    fg, fga = result["field_goals_made"], result["field_goals_attempted"]
    th, tha = result["three_point_field_goals_made"], result["three_point_field_goals_attempted"]
    result["two_point_field_goals_made"] = fg - th if fg is not None and th is not None else None
    result["two_point_field_goals_attempted"] = fga - tha if fga is not None and tha is not None else None
    for prefix, label in [("field_goals", "field_goal_percentage"),
                          ("three_point_field_goals", "three_point_percentage"),
                          ("two_point_field_goals", "two_point_percentage"), ("free_throws", "free_throw_percentage")]:
        result[label] = percentage(result[prefix + "_made"], result[prefix + "_attempted"])
    result["stocks"] = result["steals"] + result["blocks"] if result["steals"] is not None and result["blocks"] is not None else None
    return result


def normalize_game(summary, season):
    header = summary.get("header", {})
    comp = (header.get("competitions") or [{}])[0]
    if not comp.get("status", {}).get("type", {}).get("completed"):
        raise ValueError("Game is not final")
    competitors = {str(c["id"]): c for c in comp.get("competitors", [])}
    boxes = summary.get("boxscore", {}).get("teams", [])
    if len(competitors) != 2:
        raise ValueError("Final game has no complete matchup")
    by_team = {str(box["team"]["id"]): box for box in boxes}
    boxes = [by_team.get(tid, {"team": c["team"], "statistics": []}) for tid, c in competitors.items()]
    rows, players = [], []
    game_id = str(header["id"])
    game_date = datetime.fromisoformat(comp["date"].replace("Z", "+00:00")).astimezone(ZoneInfo("America/New_York")).date().isoformat()
    player_groups = summary.get("boxscore", {}).get("players", [])
    for group in player_groups:
        team = group["team"]
        for table in group.get("statistics", []):
            labels = table.get("labels", [])
            for athlete in table.get("athletes", []):
                if athlete.get("didNotPlay"):
                    continue
                values = dict(zip(labels, athlete.get("stats", [])))
                players.append({"game_id": game_id, "season": season, "game_date": game_date,
                                "team_id": str(team["id"]), "team_name": team["displayName"],
                                "player_id": str(athlete["athlete"]["id"]),
                                "player_name": athlete["athlete"]["displayName"],
                                "starter": bool(athlete.get("starter")), "minutes": values.get("MIN"),
                                "points": number(values.get("PTS"))})
    for box in boxes:
        team = box["team"]
        team_id = str(team["id"])
        competitor = competitors[team_id]
        opponent = next(c for tid, c in competitors.items() if tid != team_id)
        raw = {s["name"]: s.get("displayValue") for s in box.get("statistics", [])}
        stats = normalize_stats(raw)
        bench = [p for p in players if p["team_id"] == team_id and not p["starter"]]
        team_players = [p for p in players if p["team_id"] == team_id]
        player_total = sum(p["points"] or 0 for p in team_players)
        score = number(competitor.get("score"))
        if score is None or number(opponent.get("score")) is None:
            raise ValueError("Final game has no final scores")
        stats["bench_points"] = sum(p["points"] or 0 for p in bench) if team_players and player_total == score else None
        rows.append({"game_id": game_id, "season": season, "game_date": game_date,
                     "team_id": team_id, "team_name": team["displayName"],
                     "short_name": team.get("shortDisplayName", team["displayName"]),
                     "team_color": "#" + team.get("color", "2563eb").lstrip("#"),
                     "opponent_id": str(opponent["id"]), "opponent_name": opponent["team"]["displayName"],
                     "home_away": competitor.get("homeAway"), "team_score": score,
                     "boxscore_available": stats["field_goals_attempted"] is not None,
                     "opponent_score": number(opponent.get("score")),
                     "conference_game": bool(comp.get("conferenceCompetition")), **stats})
    return {"team_games": rows, "player_games": players}


def get_membership(season):
    standings = fetch(f"{BASE}/v2/{SPORT}/standings?season={season}&group=50")
    teams, conferences = {}, []
    def visit(group):
        if group.get("isConference"):
            conferences.append({"id": str(group["id"]), "name": group["name"]})
            for entry in group.get("standings", {}).get("entries", []):
                t = entry["team"]
                teams[str(t["id"])] = {"id": str(t["id"]), "name": t["displayName"],
                                       "conference_id": str(group["id"]), "conference": group["name"],
                                       "color": "#" + t.get("color", "2563eb").lstrip("#")}
        for child in group.get("children", []):
            visit(child)
    visit(standings)
    if len(teams) < 300 or len(conferences) < 25:
        raise ValueError(f"Incomplete conference membership: {len(teams)} teams / {len(conferences)} conferences")
    return teams, conferences


def write_csv(path, rows):
    if not rows:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    fields = list(dict.fromkeys(key for row in rows for key in row))
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def build_tournament_field(events, year):
    """Identify the actual NCAA field, including opening-round participants, not NIT/CBI teams."""
    games = {}
    championship = False
    for event in events:
        if event.get("season", {}).get("year") != year:
            continue
        if not event.get("status", {}).get("type", {}).get("completed"):
            continue
        comp = (event.get("competitions") or [{}])[0]
        headlines = [n.get("headline", "").lower() for n in comp.get("notes", [])]
        if not any(h.startswith(("ncaa men's basketball championship -", "men's basketball championship -")) for h in headlines):
            continue
        games[str(event["id"])] = event
        championship |= any(h.endswith(" - national championship") for h in headlines)
    teams = {}
    for event in games.values():
        for side in event["competitions"][0].get("competitors", []):
            teams[str(side["id"])] = side["team"]["displayName"]
    # Validate a completed single-elimination field, without assuming future fields stay at 68.
    if not championship or len(teams) < 64 or len(games) != len(teams) - 1:
        raise ValueError(f"Incomplete {year} NCAA tournament field: {len(teams)} teams / {len(games)} games")
    return {"tournament_year": year, "team_ids": sorted(teams),
            "teams": [{"id": tid, "name": teams[tid]} for tid in sorted(teams)],
            "games": len(games), "event_ids": sorted(games), "complete": True,
            "source": "ESPN completed NCAA Men's Basketball Championship events, including opening rounds"}


def ensure_tournament_field(year):
    path = ROOT / "docs" / "data" / "tournaments" / f"{year}.json"
    if path.exists():
        existing = json.loads(path.read_text(encoding="utf-8"))
        if existing.get("complete") and existing.get("tournament_year") == year:
            return existing
    start, end = date(year, 3, 1), date(year, 4, 15)
    cache = ROOT / ".cache" / str(year)
    cache.mkdir(parents=True, exist_ok=True)
    days = [start + timedelta(days=i) for i in range((end - start).days + 1)]
    def load_day(day):
        cached = cache / f"scoreboard-{day.isoformat()}.json"
        if cached.exists():
            return json.loads(cached.read_text(encoding="utf-8"))
        payload = fetch(f"{BASE}/site/v2/{SPORT}/scoreboard?dates={day:%Y%m%d}&groups=50&limit=1000")
        events = payload.get("events", [])
        if len(events) >= 1000:
            raise ValueError("Tournament discovery reached scoreboard limit")
        write_json(cached, events)
        return events
    with ThreadPoolExecutor(max_workers=4) as executor:
        events = [event for daily in executor.map(load_day, days) for event in daily]
    field = build_tournament_field(events, year)
    write_json(path, field)
    print(f"Verified {year} NCAA tournament field: {len(field['team_ids'])} teams", flush=True)
    return field


def update(season, through, workers=4):
    ensure_tournament_field(season - 1)
    teams, conferences = get_membership(season)
    start = date(season - 1, 11, 1)
    end = min(through, date(season, 4, 30))
    if end < start:
        raise ValueError("No season dates available yet")
    season_dir = ROOT / "docs" / "data" / str(season)
    cache = ROOT / ".cache" / str(season)
    cache.mkdir(parents=True, exist_ok=True)
    events = {}
    # Daily discovery avoids ESPN range limits silently truncating a season.
    for offset in range((end - start).days + 1):
        day = start + timedelta(days=offset)
        cache_file = cache / f"scoreboard-{day.isoformat()}.json"
        if cache_file.exists() and day < through - timedelta(days=3):
            daily = json.loads(cache_file.read_text(encoding="utf-8"))
        else:
            payload = fetch(f"{BASE}/site/v2/{SPORT}/scoreboard?dates={day:%Y%m%d}&groups=50&limit=1000")
            daily = payload.get("events", [])
            if len(daily) >= 1000:
                raise ValueError("Scoreboard limit reached")
            write_json(cache_file, daily)
        for event in daily:
            if event.get("season", {}).get("year") == season and event.get("status", {}).get("type", {}).get("completed"):
                # Exclude games between two teams outside the D-I membership list.
                sides = event.get("competitions", [{}])[0].get("competitors", [])
                if any(str(c.get("id")) in teams for c in sides):
                    events[str(event["id"])] = event
    print(f"Discovered {len(events)} final games for {season - 1}-{str(season)[-2:]}", flush=True)
    todo = []
    for game_id, event in events.items():
        existing = season_dir / "games" / f"{game_id}.json"
        event_day = event["date"][:10]
        if not existing.exists() or event_day >= (through - timedelta(days=3)).isoformat():
            todo.append(game_id)
    failures = []
    def load_game(game_id):
        summary = fetch(f"{BASE}/site/v2/{SPORT}/summary?event={game_id}")
        game = normalize_game(summary, season)
        write_json(season_dir / "games" / f"{game_id}.json", game)
    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = {executor.submit(load_game, gid): gid for gid in todo}
        for count, future in enumerate(as_completed(futures), 1):
            try:
                future.result()
            except Exception as error:
                failures.append({"game_id": futures[future], "error": str(error)})
            if count % 100 == 0 or count == len(todo):
                print(f"Boxscores {count}/{len(todo)}; unavailable: {len(failures)}", flush=True)
    all_rows, all_players = [], []
    for game_id in events:
        path = season_dir / "games" / f"{game_id}.json"
        if path.exists():
            game = json.loads(path.read_text(encoding="utf-8"))
            all_rows.extend(game["team_games"])
            all_players.extend(game["player_games"])
    if not all_rows:
        raise ValueError("No valid final boxscores; retaining previous dataset")
    counts = {}
    all_rows.sort(key=lambda r: (r["game_date"], r["game_id"], r["team_id"]))
    for row in all_rows:
        tid = row["team_id"]
        counts[tid] = counts.get(tid, 0) + 1
        row["game_number"] = counts[tid]
        membership = teams.get(tid, {})
        if tid in teams and row.get("team_color"):
            teams[tid]["color"] = row["team_color"]
        row["conference_id"] = membership.get("conference_id", "non-d1")
        row["conference"] = membership.get("conference", "Non-Division I opponent")
    # Only D-I teams become chart/query teams, but keep both sides of every matchup.
    incomplete_boxes = sorted({r["game_id"] for r in all_rows if not r.get("boxscore_available", True)})
    metadata = {"season": season, "season_label": f"{season - 1}-{str(season)[-2:]}",
                "updated_at": datetime.now(timezone.utc).isoformat(), "through": end.isoformat(),
                "first_game": min(r["game_date"] for r in all_rows), "last_game": max(r["game_date"] for r in all_rows),
                "games": len({r["game_id"] for r in all_rows}), "discovered_games": len(events),
                "unavailable_games": failures, "incomplete_boxscores": incomplete_boxes,
                "teams_with_games": len(set(counts) & set(teams)),
                "source": "ESPN public scoreboards and final boxscores", "timezone": "America/New_York"}
    write_json(season_dir / "season.json", {"metadata": metadata, "teams": list(teams.values()),
                                               "conferences": conferences, "team_games": all_rows})
    lookup = {(r["game_id"], r["team_id"]): r for r in all_rows}
    comparison = []
    metadata_keys = ["game_id", "season", "game_date", "game_number", "team_id", "team_name", "short_name", "conference_id", "conference", "opponent_id", "opponent_name"]
    stat_keys = list(normalize_stats({})) + ["bench_points", "team_score"]
    for row in all_rows:
        opp = lookup[(row["game_id"], row["opponent_id"])]
        result = {key: row.get(key) for key in metadata_keys}
        for key in stat_keys:
            result["self_" + key], result["opp_" + key] = row.get(key), opp.get(key)
            a, b = row.get(key), opp.get(key)
            result["diff_" + key] = a - b if a is not None and b is not None else None
        comparison.append(result)
    processed = ROOT / "data" / "processed"
    write_csv(processed / f"team_games_{season}.csv", all_rows)
    write_csv(processed / f"team_comparison_{season}.csv", comparison)
    write_csv(processed / f"player_games_{season}.csv", all_players)
    tiers = json.loads((ROOT / "config" / "tiers.json").read_text())
    write_json(ROOT / "docs" / "data" / "tiers.json", tiers)
    index_path = ROOT / "docs" / "data" / "index.json"
    index = json.loads(index_path.read_text()) if index_path.exists() else {"seasons": []}
    index["seasons"] = sorted(set(index["seasons"] + [season]), reverse=True)
    write_json(index_path, index)
    print(json.dumps(metadata, indent=2), flush=True)
    return metadata


if __name__ == "__main__":
    today = datetime.now(ZoneInfo("America/New_York")).date()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--season", type=int, default=today.year + (today.month >= 11))
    parser.add_argument("--through", type=date.fromisoformat, default=today)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    update(args.season, args.through, max(1, min(args.workers, 8)))
