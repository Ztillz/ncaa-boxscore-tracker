function getParam(name) { return new URLSearchParams(location.search).get(name); }
function numberOrZero(value) {
  const num = Number(value);
  return value === null || value === undefined || value === "" ? null : Number.isFinite(num) ? num : null;
}

async function initGamePage() {
  const gameId = getParam("game_id");

  if (!gameId) {
    document.getElementById("gameTitle").textContent = "No game selected";
    return;
  }

  const season = getParam("season");
  document.querySelector(".dashboard-nav-link").href = `./?season=${encodeURIComponent(season || "")}`;
  if (!/^\d{4}$/.test(season || "") || !/^\d+$/.test(gameId)) throw new Error("Invalid game or season");
  const response = await fetch(`./data/${season}/games/${gameId}.json`);
  if (!response.ok) throw new Error("Game boxscore not found");
  const {team_games: teamGames, player_games: playerGames} = await response.json();

  const gameTeams = teamGames.filter(row => String(row.game_id) === String(gameId));
  const gamePlayers = playerGames.filter(row => String(row.game_id) === String(gameId));

  if (gameTeams.length === 0) {
    document.getElementById("gameTitle").textContent = "Game not found";
    return;
  }

  const gameDate = gameTeams[0].game_date;
  const matchup = gameTeams.map(row => row.team_name).join(" vs ");

  document.getElementById("gameTitle").textContent = matchup;
  document.getElementById("gameSubtitle").textContent = `${gameDate} | Game ID: ${gameId}`;
  if (gameTeams.some(team => team.boxscore_available === false)) document.getElementById("gameSubtitle").textContent += " | Incomplete boxscore: missing statistics are blank.";

  renderTeamComparison(gameTeams);
  renderPlayerScoring(gamePlayers);
}

function renderTeamComparison(gameTeams) {
  const stats = [
    { label: "Points", col: "team_score" },
    { label: "Rebounds", col: "rebounds" },
    { label: "Assists", col: "assists" },
    { label: "Turnovers", col: "turnovers" },
    { label: "Steals", col: "steals" },
    { label: "Blocks", col: "blocks" },
    { label: "3PA", col: "three_point_field_goals_attempted" },
    { label: "FTA", col: "free_throws_attempted" },
  ];

  const traces = gameTeams.map(team => ({
    x: stats.map(stat => stat.label),
    y: stats.map(stat => numberOrZero(team[stat.col])),
    type: "bar",
    name: team.team_name,
  }));

  Plotly.newPlot("gameTeamChart", traces, {
    barmode: "group",
    height: 500,
    template: "plotly_white",
    yaxis: { title: "Total" },
  }, {
    responsive: true,
  });
}

function renderPlayerScoring(gamePlayers) {
    
  const chartContainer = document.getElementById("gamePlayerChart");

  const uniqueTeams = [...new Set(gamePlayers.map(p => p.team_name))];
  const teamColors = [
  "#1e6bd6",
  "#d64b1e",
    ];

  if (uniqueTeams.length === 0) { chartContainer.textContent = "Player scoring unavailable for this game."; return; }

  let currentTeamIndex = 0;

  chartContainer.innerHTML = `
    <div class="game-player-controls">
      <button id="togglePlayerTeamBtn">
        Showing ${uniqueTeams[0]} · switch team
      </button>
    </div>

    <div id="playerScoringPlot"></div>
  `;

  const button = document.getElementById("togglePlayerTeamBtn");

  function renderTeamChart(teamName) {
    const filteredPlayers = gamePlayers
      .filter(player => player.team_name === teamName)
      .filter(player => numberOrZero(player.points) !== null)
      .sort((a, b) => numberOrZero(b.points) - numberOrZero(a.points));

    const trace = {
        x: filteredPlayers.map(player => player.player_name),
        y: filteredPlayers.map(player => numberOrZero(player.points)),
        type: "bar",
        marker: {
        color: teamColors[currentTeamIndex % teamColors.length],
     },
      hovertemplate:
        "<b>%{x}</b><br>" +
        "Points: %{y}<extra></extra>",
    };

    Plotly.newPlot(
      "playerScoringPlot",
      [trace],
      {
        title: `${teamName} Player Scoring`,
        height: 600,
        template: "plotly_white",
        xaxis: {
          title: "Player",
          tickangle: -45,
        },
        yaxis: {
          title: "Points",
        },
        margin: {
          b: 150,
        },
      },
      {
        responsive: true,
      }
    );
  }

  renderTeamChart(uniqueTeams[currentTeamIndex]);

  function updateButtonStyle(teamIndex) {
  button.style.backgroundColor =
    teamColors[teamIndex % teamColors.length];
}

updateButtonStyle(currentTeamIndex);

button.addEventListener("click", () => {
  currentTeamIndex =
    (currentTeamIndex + 1) % uniqueTeams.length;

  const currentTeam = uniqueTeams[currentTeamIndex];

  button.textContent = `Showing ${currentTeam} · switch team`;

  updateButtonStyle(currentTeamIndex);

  renderTeamChart(currentTeam);
});
}

initGamePage().catch(error => { document.getElementById("gameTitle").textContent = "Game unavailable"; document.getElementById("gameSubtitle").textContent = error.message; });
