/* Shared pure data logic. Missing values must never be coerced to zero. */
(function (root) {
  const numeric = value => value === null || value === undefined || value === "" || typeof value === "boolean" ? null : Number.isFinite(Number(value)) ? Number(value) : null;
  const compare = (actual, operator, target) => {
    const n = numeric(actual);
    if (n === null) return false;
    return ({"<": () => n < target, "<=": () => n <= target, ">": () => n > target, ">=": () => n >= target, "==": () => n === target})[operator]?.() ?? false;
  };
  const tier = (id, config, power) => config[power].includes(String(id)) ? "power" : config.mid_major.includes(String(id)) ? "mid" : "low";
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
  const api = {numeric, compare, tier, comparisons};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.NCAA = api;
})(typeof window !== "undefined" ? window : this);
