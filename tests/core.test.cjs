const test = require('node:test');
const assert = require('node:assert/strict');
const {numeric, compare, groupTeams, groupScope, comparisons} = require('../docs/core.js');
test('missing statistics never match a numerical condition', () => {
  for (const value of [null, undefined, '', NaN, false]) {
    assert.equal(numeric(value), null);
    assert.equal(compare(value, '<', 10), false);
    assert.equal(compare(value, '==', 0), false);
  }
  assert.equal(compare(0, '==', 0), true);
  assert.equal(compare('12.5', '>=', 12.5), true);
});
test('Power 5 is contained in Power 6; mid and low do not include power teams', () => {
  const config = require('../config/tiers.json');
  const data = require('../docs/data/2027/season.json');
  const ids = group => new Set(groupTeams(data.teams, config, group).map(t => t.id));
  const p5 = ids('power5'), p6 = ids('power6'), mid = ids('mid'), low = ids('low');
  assert.ok(p5.size > 0 && p6.size > p5.size);
  assert.ok([...p5].every(id => p6.has(id)));
  assert.ok([...mid].every(id => !p6.has(id) && !low.has(id)));
  assert.ok([...low].every(id => !p6.has(id)));
  assert.equal(new Set([...p6, ...mid, ...low]).size, data.teams.length);
  assert.ok(groupTeams(data.teams, config, 'power6').some(t => t.conference_id === '21'));
  assert.ok(!groupTeams(data.teams, config, 'mid').some(t => t.conference_id === '21'));
});
test('conference selection narrows the tournament field without admitting other conference teams', () => {
  const config = require('../config/tiers.json');
  const data = require('../docs/data/2027/season.json');
  const field = require('../docs/data/tournaments/2026.json');
  const all = groupScope(data.teams, data.conferences, config, 'tournament', field.team_ids);
  assert.equal(all.teams.length, 68);
  const sec = groupScope(data.teams, data.conferences, config, 'tournament', field.team_ids, '23');
  assert.ok(sec.teams.length > 0 && sec.teams.length < data.teams.filter(t => t.conference_id === '23').length);
  assert.ok(sec.teams.every(t => field.team_ids.includes(t.id) && t.conference_id === '23'));
  assert.equal(sec.conference, '23');
  const invalid = groupScope(data.teams, data.conferences, config, 'low', [], '23');
  assert.equal(invalid.conference, 'ALL');
  assert.ok(!invalid.conferences.some(c => c.id === '23'));
  assert.equal(groupTeams(data.teams, config, 'tournament', []).length, 0);
});
test('the previous-year cohort changes with the viewed season', () => {
  const config = require('../config/tiers.json');
  for (const season of [2026, 2027]) {
    const data = require(`../docs/data/${season}/season.json`);
    const field = require(`../docs/data/tournaments/${season - 1}.json`);
    assert.equal(field.tournament_year, season - 1);
    assert.equal(groupTeams(data.teams, config, 'tournament', field.team_ids).length, 68);
  }
});
test('opponent joins use game and team identifiers, including non-D-I opponents', () => {
  const result = comparisons([
    {game_id:'1', team_id:'a', opponent_id:'b', team_score:80, rebounds:33},
    {game_id:'1', team_id:'b', opponent_id:'a', team_score:60, rebounds:null},
    {game_id:'2', team_id:'a', opponent_id:'c', team_score:70, rebounds:21},
    {game_id:'2', team_id:'c', opponent_id:'a', team_score:90, rebounds:30}
  ]);
  assert.equal(result[0].opp_team_score, 60);
  assert.equal(result[0].opp_rebounds, null);
  assert.equal(result[2].opp_team_score, 90);
  assert.equal(result[3].self_team_score, 90);
});
