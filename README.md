# NCAA Boxscore Tracker

NCAA Division I men's basketball version of [Ztillz's CEBL Analytics Dashboard](https://ztillz.github.io/cebl-boxscore-tracker/), preserving its dark dashboard, white Plotly chart, totals/differentials, and simple team query tool. No payroll module.

**Live dashboard:** https://ztillz.github.io/ncaa-boxscore-tracker/

## Features

- Choose one team-group button: All Division I, Low major, Mid major, Power 5, Power 6, or last year’s NCAA tournament teams. Then narrow that group to one conference or All in this group.
- Plot game-by-game totals or opponent differentials, with team colors and averages.
- Filter to conference games or Division I opponents; isolate one team or use the chart legend.
- Combine basic numerical conditions on team and opponent statistics. Expand matching teams for dates, scores, selected condition values, and game detail charts.
- Download query matches as CSV. Full team, comparison, and player scoring exports are in `data/processed/`.
- Static GitHub Pages frontend, no server, API key, npm install, or browser API/CORS dependency. Plotly 2.35.2 is bundled locally, with its license header preserved.

## Data and definitions

The checked-in datasets include the full **2025–26** season (ending year **2026**) and the current **2026–27** season (ending year **2027**). Only final games with a complete matchup and final scores are included. Games with incomplete boxscore statistics retain their scores and available values; missing statistics remain null and a coverage notice identifies the gap. ESPN scoreboards are discovered one day at a time to avoid season-range response truncation. Both teams are retained for every game, including lower-division opponents, while chart/query team selections are limited to the season's Division I conference membership. Membership and names are read from ESPN's **season-specific standings**, rather than a hard-coded team list.

Source endpoints used by `run_update.py`:

- `https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/scoreboard?dates=YYYYMMDD&groups=50&limit=1000`
- `https://site.api.espn.com/apis/site/v2/sports/basketball/mens-college-basketball/summary?event=GAME_ID`
- `https://site.api.espn.com/apis/v2/sports/basketball/mens-college-basketball/standings?season=YEAR&group=50`

These are public ESPN endpoints without a guaranteed API contract. ESPN retains rights to its data. This project is unofficial and is not affiliated with ESPN or the NCAA. No KenPom, NCAA NET, or screenshot conference-strength ratings are claimed or substituted for boxscore data.

### What the conference tiers mean

All three tiers contain **Division I** teams. They are informal ways to group conferences by their general basketball profile and resources. They are not separate NCAA divisions, individual team rankings, or a prediction of who will win a game. A strong team from a smaller conference can be better than teams in a power conference.

This dashboard uses the following editable definitions:

| Tier | Conferences included |
| --- | --- |
| Power 5 | ACC, Big 12, Big East, Big Ten, SEC |
| Power 6 | The same five, plus Pac-12 |
| Mid major | A-10, American, Big West, C-USA, Ivy, MAC, Missouri Valley, Mountain West, Sun Belt, WCC |
| Low major | All remaining Division I conferences outside Power 6 and Mid major |

Exactly one group button is active. **Power 5 is a subset of Power 6**, while **Mid major and Low major exclude all Power 6 conferences**. These buttons are presets, not a ladder of increasingly inclusive tiers. An All Division I button includes every group.

Selecting a group resets Conference to **All in this group** and resets the chart/query team selectors to all matching teams. The conference dropdown only lists conferences represented in that group. Choosing one conference narrows the selected group; it never adds other teams from that conference. Both the graph and query tool use the same scope.

The specific mid/low boundary was chosen for this dashboard; it was not calculated from the reference image's strength ratings. Other analysts may classify conferences differently. These labels have no single official NCAA definition, and the dashboard's Power 5 label is basketball-specific.

### Last year's NCAA tournament teams

This preset includes every school in the **previous season's NCAA men's tournament field**, including First Four/opening-round participants, and displays their games from the season currently selected. It does not restrict the game list to tournament games. For **2026–27**, it uses the 68 participants from the **2026** tournament; for **2025–26**, it uses the 68 participants from **2025**. It tracks school programs, not returning individual players. Conference choices use the viewed season's membership, preserving realignment. For example, Gonzaga appears in Pac-12 when viewing 2026–27 even though its 2026 tournament appearance was as a WCC member.

Verified fields are stored in `docs/data/tournaments/<year>.json`, with team IDs and source event IDs. The updater discovers missing previous-year fields from completed ESPN events explicitly labeled Men's Basketball Championship, excluding NIT/CBI and other postseason events. It requires a completed national championship and a consistent single-elimination field before saving. It validates the actual field size rather than assuming all future tournaments will have 68 teams. Existing verified fields are reused, so the daily workflow does not repeatedly fetch historical tournaments. If a field is unavailable, its button is disabled instead of displaying a fabricated list.

Definitions are stored in `config/tiers.json`; configuration changes take effect on the next data update. Team-to-conference membership comes from each selected season's ESPN standings, so realignment is preserved separately from these tier choices.

Differential means the team value minus the opponent value in the same game. Chart legend averages use only games with available values.

Missing stats remain `null`, are excluded from chart averages, and fail numerical query conditions. Percentages use made/attempted ratios on a 0–100 scale; zero attempts yield an unavailable percentage. Differential percentages are percentage points. Bench points are derived only if player scoring totals reconcile with the team score. Unsupported or universally missing metrics are omitted from selectors. Per-team game numbers run across the loaded season and remain stable when game filters change. Game dates use America/New_York; update timestamps are stored in UTC and displayed in the viewer's local timezone. The page shows loaded versus discovered final games and warns about missing boxscores.

## Run locally

Requires Python 3.10+ and Node 18+ for checks. The pipeline has no third-party Python dependencies; Windows Python installations may need `pip install tzdata` if their system lacks IANA time zone data.

```sh
python -m http.server 8000 --directory docs
```

Open http://localhost:8000 (loading `index.html` directly from disk blocks JSON fetches).

Refresh or backfill a season:

```sh
python run_update.py --season 2027 --through 2026-11-30
python -m unittest discover -s tests -v
node --test tests/core.test.cjs
```

`--season` uses the ending year. Without arguments, the current season and US Eastern calendar date are used. The default season rolls forward in November, keeping offseason daily runs on the most recently played season. Each season is discovered from November 1 through April 30 or the requested date, whichever comes first. Raw scoreboards are cached locally; boxscores older than three days are reused from the published per-game files. Recent games are fetched again for corrections. Delete the relevant local per-game JSON file to force a historical correction fetch. HTTP retries and a bounded four-request pool are used. Unavailable final boxscores are reported by game ID in the dataset metadata and retried next update; a run with no valid final games fails without replacing the last season dataset.

## GitHub Pages and updates

The repository publishes `docs/` via `.github/workflows/pages.yml`. Set Settings → Pages → Source to **GitHub Actions**. Every push runs data and query logic checks, then deploys. The workflow also refreshes data daily at **11:00 UTC** (6 a.m. Eastern standard time / 7 a.m. Eastern daylight time), and provides a manual **Run workflow** action with an optional season ending year. Dataset changes are committed by the Actions bot; the same workflow deploys the updated files, avoiding reliance on a bot push triggering another workflow.

The initial update covers completed games available at fetch time, not games still in progress. Additional seasons can be added through the manual workflow; they appear automatically in the season selector. No paid API credentials or repository secrets are required.

## Source attribution

Interface styling and game chart code adapted from the user's [CEBL tracker](https://github.com/Ztillz/cebl-boxscore-tracker). The NCAA ingestion pipeline, conference/tier filters, shared data logic, and tests are specific to this project. Plotly.js is MIT licensed; see `docs/vendor/plotly.min.js` and `THIRD_PARTY_NOTICES.md`.

## Source links

- [ESPN scoreboards](https://www.espn.com/mens-college-basketball/scoreboard)
- [Original CEBL interface source](https://github.com/Ztillz/cebl-boxscore-tracker)
- [Exported CSV datasets](https://github.com/Ztillz/ncaa-boxscore-tracker/tree/main/data/processed)
