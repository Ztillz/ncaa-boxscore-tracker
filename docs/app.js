"use strict";
const STATS = {
  "Points From Turnovers": "points_from_turnovers", "Points In The Paint": "points_in_the_paint",
  "Second Chance Points": "second_chance_points", "Fast Break Points": "fast_break_points",
  "Bench Points": "bench_points", "Biggest Lead": "biggest_lead", "Points": "team_score",
  "2P%": "two_point_percentage", "3P%": "three_point_percentage", "FG%": "field_goal_percentage",
  "FT%": "free_throw_percentage", "3PA": "three_point_field_goals_attempted",
  "FTA": "free_throws_attempted", "TO": "turnovers", "OReb": "offensive_rebounds",
  "Total Rebounds": "rebounds", "Assists": "assists", "Steals": "steals", "Blocks": "blocks", "Stocks": "stocks",
  "FGM": "field_goals_made", "FGA": "field_goals_attempted", "3PM": "three_point_field_goals_made",
  "FTM": "free_throws_made", "DReb": "defensive_rebounds", "Personal Fouls": "personal_fouls"
};
const $ = id => document.getElementById(id);
const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const fmt = n => NCAA.numeric(n) === null ? "—" : Number(n).toFixed(Number.isInteger(Number(n)) ? 0 : 1);
let dataset, tiers, tournamentField, comparisonRows = [], scopedRows = [], visibleTeams = [], conditions = [], matchedRows = [], queryRan = false;
let loadSequence = 0;
const activeGroup = () => document.querySelector('input[name="teamGroup"]:checked').value;
const GROUP_NAMES = {ALL: "All Division I", low: "Low major", mid: "Mid major", power5: "Power 5", power6: "Power 6", tournament: "Last year's NCAA tournament teams"};

async function getJSON(url) {
  const response = await fetch(`${url}?updated=${Date.now()}`, {cache: "no-store"});
  if (!response.ok) throw new Error(`Could not load ${url} (HTTP ${response.status})`);
  return response.json();
}
function options(select, values, selected) {
  select.replaceChildren(...values.map(([value, label]) => new Option(label, value)));
  if (values.some(([value]) => String(value) === String(selected))) select.value = selected;
}
function setBusy(busy) {
  $("groupControls").disabled = busy;
  for (const id of ["seasonSelect", "conferenceSelect", "gameScopeSelect", "statSelect", "chartTeamSelect", "queryTeamSelect", "queryStatSelect", "addConditionBtn", "runQueryBtn"]) $(id).disabled = busy;
}
async function loadSeason() {
  const sequence = ++loadSequence;
  setBusy(true);
  $("statusMessage").textContent = "Loading NCAA boxscores…";
  $("statusMessage").classList.remove("error");
  try {
    const season = Number($("seasonSelect").value);
    const [result, field] = await Promise.all([
      getJSON(`./data/${season}/season.json`),
      getJSON(`./data/tournaments/${season - 1}.json`).catch(() => null)
    ]);
    if (sequence !== loadSequence) return;
    dataset = result;
    tournamentField = field?.complete && field.tournament_year === season - 1 ? field : null;
    $("tournamentGroup").disabled = !tournamentField;
    $("tournamentGroupLabel").textContent = `Last year's NCAA tournament teams${tournamentField ? ` (${tournamentField.team_ids.length})` : ""}`;
    if (activeGroup() === "tournament" && !tournamentField) document.querySelector('input[name="teamGroup"][value="ALL"]').checked = true;
    history.replaceState(null, "", `?season=${result.metadata.season}`);
    comparisonRows = NCAA.comparisons(dataset.team_games);
    conditions = []; queryRan = false; matchedRows = [];
    $("downloadBtn").disabled = true;
    $("queryResults").replaceChildren(); $("queryFeedback").textContent = "";
    const available = Object.entries(STATS).filter(([, key]) => dataset.team_games.some(row => NCAA.numeric(row[key]) !== null));
    options($("statSelect"), available.map(([label, key]) => [key, label]), $("statSelect").value);
    renderConditions(); updateQueryStats(); updateScope(true);
    const m = dataset.metadata;
    const unavailable = m.discovered_games - m.games;
    const partial = m.incomplete_boxscores?.length || 0;
    $("coverageMessage").textContent = `${m.season_label} · ${m.games.toLocaleString()} loaded games of ${m.discovered_games.toLocaleString()} final games found · ${m.teams_with_games} D-I teams · ${m.first_game} to ${m.last_game} (Eastern). Updated ${new Date(m.updated_at).toLocaleString()}.${unavailable ? ` ${unavailable} games unavailable; coverage is incomplete.` : ""}${partial ? ` ${partial} ${partial === 1 ? "game has" : "games have"} incomplete boxscore statistics; available scores are retained and missing stats stay blank.` : ""}`;
    setBusy(false);
  } catch (error) {
    if (sequence !== loadSequence) return;
    $("statusMessage").textContent = `${error.message}. Reload the page to try again.`;
    $("statusMessage").classList.add("error");
    $("seasonSelect").disabled = false;
    $("teamTrendChart").textContent = "Season data could not be loaded.";
    $("queryResults").replaceChildren();
    dataset = null;
    console.error(error);
  }
}
function updateScope(resetConference = false, resetTeams = false) {
  if (!dataset) return;
  const group = activeGroup();
  const scope = NCAA.groupScope(dataset.teams, dataset.conferences, tiers, group, tournamentField?.team_ids || [], resetConference ? "ALL" : $("conferenceSelect").value);
  options($("conferenceSelect"), [["ALL", "All in this group"], ...scope.conferences.map(c => [c.id, c.name])], scope.conference);
  const conference = scope.conference;
  visibleTeams = scope.teams;
  const ids = new Set(visibleTeams.map(t => t.id));
  const allD1Ids = new Set(dataset.teams.map(t => t.id));
  scopedRows = comparisonRows.filter(r => ids.has(r.team_id) && ($("gameScopeSelect").value !== "conference" || r.conference_game) && ($("gameScopeSelect").value !== "d1" || allD1Ids.has(r.opponent_id)));
  const teamsWithGames = new Set(scopedRows.map(r => r.team_id));
  const teamOptions = visibleTeams.filter(t => teamsWithGames.has(t.id)).map(t => [t.id, t.name]);
  options($("chartTeamSelect"), [["ALL", "All teams in scope"], ...teamOptions], resetConference || resetTeams ? "ALL" : $("chartTeamSelect").value);
  options($("queryTeamSelect"), [["ALL", "All Teams"], ...teamOptions], resetConference || resetTeams ? "ALL" : $("queryTeamSelect").value);
  const groupLabel = group === "tournament" ? `${tournamentField?.tournament_year} NCAA tournament teams` : GROUP_NAMES[group];
  $("statusMessage").textContent = `${groupLabel} · ${conference === "ALL" ? "All in this group" : $("conferenceSelect").selectedOptions[0].textContent} · ${teamsWithGames.size} teams · ${new Set(scopedRows.map(r => r.game_id)).size} games in scope`;
  renderChart();
  if (queryRan) runQuery();
}
function renderChart() {
  if (!dataset) return;
  const stat = $("statSelect").value;
  const statLabel = $("statSelect").selectedOptions[0]?.textContent || "Stat";
  const mode = $("modeSelect").value;
  const rows = scopedRows.filter(r => $("chartTeamSelect").value === "ALL" || r.team_id === $("chartTeamSelect").value);
  const rowIds = new Set(rows.map(r => r.team_id));
  const ids = visibleTeams.filter(t => rowIds.has(t.id)).map(t => t.id);
  const grouped = new Map(ids.map(id => [id, []]));
  for (const row of rows) grouped.get(row.team_id).push(row);
  const traces = ids.map(id => {
    const team = dataset.teams.find(t => t.id === id);
    const games = grouped.get(id).sort((a, b) => a.game_number - b.game_number);
    const values = games.map(r => {
      const a = NCAA.numeric(r[`self_${stat}`]), b = NCAA.numeric(r[`opp_${stat}`]);
      return mode === "Total" ? a : a === null || b === null ? null : a - b;
    });
    const valid = values.filter(v => v !== null);
    const avg = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
    return {x: games.map(g => g.game_number), y: values, type: "scatter", mode: "lines+markers", connectgaps: false,
      name: `${escapeHTML(team.name)} (${avg === null ? "N/A" : (mode === "Differential" && avg >= 0 ? "+" : "") + avg.toFixed(1)})`,
      line: {color: team.color, width: 3}, marker: {size: 7, color: team.color},
      customdata: games.map(g => [g.game_date, escapeHTML(g.opponent_name), g[`self_${stat}`], g[`opp_${stat}`]]),
      hovertemplate: `<b>${escapeHTML(team.name)}</b><br>Game: %{x}<br>Date: %{customdata[0]}<br>Opponent: %{customdata[1]}<br>${mode}: %{y:.1f}<br>Team: %{customdata[2]:.1f}<br>Opponent: %{customdata[3]:.1f}<extra></extra>`};
  });
  const compact = window.innerWidth < 800;
  const noValues = !traces.some(t => t.y.some(v => v !== null));
  const title = `${statLabel} ${mode} by Game`;
  const layout = {title: {text: compact ? `${statLabel}<br>${mode} by Game` : title, x: 0.5, font: {size: compact ? 16 : 24}}, height: compact ? 480 : 725,
    template: "plotly_white", hovermode: "closest",
    showlegend: !compact,
    xaxis: {title: "Team Game Number", dtick: 1, showgrid: true},
    yaxis: {title: `${statLabel} ${mode}${statLabel.includes("%") ? mode === "Differential" ? " (percentage points)" : " (%)" : ""}`, showgrid: true},
    legend: {title: {text: "Team (average)"}, orientation: "v", y: compact ? -0.2 : 1, x: compact ? 0 : 1.02},
    margin: {l: compact ? 55 : 70, r: compact ? 15 : 280, t: 70, b: 70},
    shapes: mode === "Differential" ? [{type: "line", xref: "paper", x0: 0, x1: 1, y0: 0, y1: 0, line: {color: "gray", dash: "dash", width: 1}}] : [],
    annotations: noValues ? [{text: "No available values for these filters", xref: "paper", yref: "paper", x: 0.5, y: 0.5, showarrow: false}] : []};
  if (!window.Plotly) {
    $("teamTrendChart").textContent = "Chart library could not load. Reload the page; the query tool below remains available.";
    return;
  }
  Plotly.react("teamTrendChart", traces, layout, {responsive: true, displaylogo: false});
  $("mobileLegend").hidden = !compact;
  $("mobileLegend").replaceChildren();
  if (compact) traces.forEach((trace, index) => {
    const button = document.createElement("button");
    button.innerHTML = trace.name;
    button.style.borderLeftColor = trace.line.color;
    button.setAttribute("aria-pressed", "true");
    button.onclick = () => {
      const visible = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(visible));
      Plotly.restyle("teamTrendChart", {visible: visible ? true : "legendonly"}, [index]);
    };
    $("mobileLegend").append(button);
  });
  $("teamTrendChart").setAttribute("aria-label", `${title}; ${ids.length} teams. Numerical values are available in query results.`);
  $("chartMessage").textContent = `${ids.length > 30 ? "Many teams selected; choose a conference or a team for a clearer chart. " : ""}${compact ? "Tap a team below the chart to toggle its line." : "Click a legend entry to hide a team; double-click to isolate it."} Missing values appear as gaps.`;
}
function updateQueryStats() {
  if (!dataset) return;
  const previous = $("queryStatSelect").value.replace(/^(self|opp)_/, "");
  const side = $("queryStatTypeSelect").value;
  const available = Object.entries(STATS).filter(([, key]) => dataset.team_games.some(r => NCAA.numeric(r[key]) !== null));
  options($("queryStatSelect"), available.map(([label, key]) => [`${side}_${key}`, label]), `${side}_${previous || "team_score"}`);
}
function renderConditions() {
  $("activeConditions").replaceChildren();
  if (!conditions.length) { $("activeConditions").textContent = "No active conditions. Run Query to see all games in scope."; return; }
  conditions.forEach((c, index) => {
    const button = document.createElement("button");
    button.className = "condition-chip";
    button.textContent = `${c.side === "opp" ? "Opponent" : "Team"} ${c.label} ${c.operator} ${c.value} ×`;
    button.setAttribute("aria-label", `Remove condition: ${button.textContent.slice(0, -2)}`);
    button.onclick = () => {conditions.splice(index, 1); renderConditions(); if (queryRan) runQuery();};
    $("activeConditions").append(button);
  });
}
function addCondition() {
  const value = NCAA.numeric($("queryValueInput").value);
  if (value === null) { $("queryFeedback").textContent = "Enter a valid number before adding a condition."; $("queryValueInput").focus(); return; }
  conditions.push({side: $("queryStatTypeSelect").value, col: $("queryStatSelect").value,
    label: $("queryStatSelect").selectedOptions[0].textContent, operator: $("queryOperatorSelect").value, value});
  $("queryValueInput").value = ""; $("queryFeedback").textContent = "";
  renderConditions(); if (queryRan) runQuery();
}
function runQuery() {
  if (!dataset) return;
  queryRan = true;
  matchedRows = scopedRows.filter(row => ($("queryTeamSelect").value === "ALL" || row.team_id === $("queryTeamSelect").value) && conditions.every(c => NCAA.compare(row[c.col], c.operator, c.value)));
  $("downloadBtn").disabled = !matchedRows.length;
  if (!matchedRows.length) { $("queryResults").textContent = "No games matched this query."; return; }
  const grouped = new Map();
  for (const row of matchedRows) { if (!grouped.has(row.team_id)) grouped.set(row.team_id, []); grouped.get(row.team_id).push(row); }
  const summaries = [...grouped.values()].map(games => ({games, name: games[0].team_name, wins: games.filter(g => g.self_team_score > g.opp_team_score).length})).sort((a, b) => b.wins / b.games.length - a.wins / a.games.length || a.name.localeCompare(b.name));
  $("queryResults").innerHTML = `<p>${matchedRows.length} matching team-game rows across ${grouped.size} teams. A game can match for both teams.</p><div class="query-results-card"><table class="query-results-table"><thead><tr><th>Team</th><th>Games</th><th>Wins</th><th>Losses</th><th>Win %</th></tr></thead><tbody>${summaries.map((s, index) => `<tr><td><button class="team-expand" aria-expanded="false" aria-controls="games-${index}" data-index="${index}">${escapeHTML(s.name)} <span aria-hidden="true">+</span></button></td><td>${s.games.length}</td><td>${s.wins}</td><td>${s.games.length - s.wins}</td><td>${(100 * s.wins / s.games.length).toFixed(1)}%</td></tr><tr id="games-${index}" hidden class="query-games-row"><td colspan="5"><div class="table-scroll"><table class="query-games-inner"><thead><tr><th>Date</th><th>Game #</th><th>Opponent</th><th>Result</th><th>Score</th><th>Opponent Score</th>${conditions.map(c => `<th>${escapeHTML((c.side === "opp" ? "Opponent " : "Team ") + c.label)}</th>`).join("")}</tr></thead><tbody>${s.games.sort((a,b) => a.game_number - b.game_number).map(g => `<tr><td><a class="game-detail-link" href="./game.html?season=${dataset.metadata.season}&amp;game_id=${encodeURIComponent(g.game_id)}">${escapeHTML(g.game_date)}</a></td><td>${g.game_number}</td><td>${escapeHTML(g.opponent_name)}</td><td>${g.self_team_score > g.opp_team_score ? "W" : "L"}</td><td>${fmt(g.self_team_score)}</td><td>${fmt(g.opp_team_score)}</td>${conditions.map(c => `<td>${fmt(g[c.col])}</td>`).join("")}</tr>`).join("")}</tbody></table></div></td></tr>`).join("")}</tbody></table></div>`;
  for (const button of $("queryResults").querySelectorAll(".team-expand")) button.onclick = () => {
    const row = $(`games-${button.dataset.index}`);
    row.hidden = !row.hidden;
    button.setAttribute("aria-expanded", String(!row.hidden));
    button.querySelector("span").textContent = row.hidden ? "+" : "−";
  };
}
function downloadMatches() {
  if (!matchedRows.length) return;
  const keys = ["team_name", "conference", "game_date", "game_number", "opponent_name", "self_team_score", "opp_team_score", ...new Set(conditions.map(c => c.col))];
  const csvCell = v => '"' + String(v ?? "").replaceAll('"', '""') + '"';
  const csv = [keys, ...matchedRows.map(r => keys.map(k => r[k]))].map(row => row.map(csvCell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], {type: "text/csv;charset=utf-8"}));
  const link = document.createElement("a"); link.href = url; link.download = `ncaa-query-${dataset.metadata.season}.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function init() {
  try {
    const [index, config] = await Promise.all([getJSON("./data/index.json"), getJSON("./data/tiers.json")]); tiers = config;
    options($("seasonSelect"), index.seasons.map(s => [String(s), `${s - 1}-${String(s).slice(-2)}`]), new URLSearchParams(location.search).get("season"));
    $("seasonSelect").onchange = loadSeason;
    for (const radio of document.querySelectorAll('input[name="teamGroup"]')) radio.onchange = () => updateScope(true, true);
    $("conferenceSelect").onchange = () => updateScope(false, true);
    $("gameScopeSelect").onchange = () => updateScope();
    for (const id of ["statSelect", "chartTeamSelect", "modeSelect"]) $(id).onchange = renderChart;
    $("queryStatTypeSelect").onchange = updateQueryStats;
    $("addConditionBtn").onclick = addCondition; $("runQueryBtn").onclick = runQuery;
    $("queryValueInput").onkeydown = event => {if (event.key === "Enter") addCondition();};
    $("queryTeamSelect").onchange = () => {if (queryRan) runQuery();};
    $("clearQueryBtn").onclick = () => {conditions = []; queryRan = false; matchedRows = []; renderConditions(); $("queryResults").replaceChildren(); $("queryFeedback").textContent = ""; $("queryValueInput").value = ""; $("downloadBtn").disabled = true;};
    $("downloadBtn").onclick = downloadMatches;
    let resizeTimer;
    window.addEventListener("resize", () => {clearTimeout(resizeTimer); resizeTimer = setTimeout(renderChart, 200);});
    await loadSeason();
  } catch (error) { $("statusMessage").textContent = `Dashboard failed to load: ${error.message}. Reload to retry.`; $("statusMessage").classList.add("error"); console.error(error); }
}
init();
