/* Shared pure data logic. Missing values must never be coerced to zero. */
(function (root) {
  const numeric = value => value === null || value === undefined || value === "" || typeof value === "boolean" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
  const compare = (actual, operator, target) => {
    const n = numeric(actual);
    if (n === null) return false;
    return ({"<": () => n < target, "<=": () => n <= target, ">": () => n > target, ">=": () => n >= target, "==": () => n === target})[operator]?.() ?? false;
  };
  const groupTeams = (teams, config, group, tournamentIds = []) => {
    const tournament = new Set(tournamentIds.map(String));
    return teams.filter(team => {
      const id = String(team.conference_id);
      if (group === "ALL") return true;
      if (group === "tournament") return tournament.has(String(team.id));
      if (group === "power5" || group === "power6") return config[group].includes(id);
      if (group === "mid") return !config.power6.includes(id) && config.mid_major.includes(id);
      if (group === "low") return !config.power6.includes(id) && !config.mid_major.includes(id);
      return false;
    });
  };
  const groupScope = (teams, conferences, config, group, tournamentIds = [], conference = "ALL") => {
    const eligible = groupTeams(teams, config, group, tournamentIds);
    const ids = new Set(eligible.map(team => String(team.conference_id)));
    const choices = conferences.filter(c => ids.has(String(c.id))).sort((a, b) => a.name.localeCompare(b.name));
    const selected = choices.some(c => String(c.id) === String(conference)) ? String(conference) : "ALL";
    return {conferences: choices, conference: selected,
      teams: eligible.filter(team => selected === "ALL" || String(team.conference_id) === selected).sort((a, b) => a.name.localeCompare(b.name))};
  };
  const comparisons = rows => {
    const lookup = new Map(rows.map(r => [`${r.game_id}:${r.team_id}`, r]));
    return rows.map(row => {
      const opponent = lookup.get(`${row.game_id}:${row.opponent_id}`);
      const result = {...row};
      for (const key of Object.keys(row)) {
        result[`self_${key}`] = row[key];
        result[`opp_${key}`] = opponent?.[key] ?? null;
      }
      return result;
    });
  };
  const api = {numeric, compare, groupTeams, groupScope, comparisons};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.NCAA = api;
})(typeof window !== "undefined" ? window : this);
