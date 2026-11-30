const test = require('node:test');
const assert = require('node:assert/strict');
const {numeric, compare, tier, comparisons} = require('../docs/core.js');
test('missing statistics never match a numerical condition', () => {
  for (const value of [null, undefined, '', NaN, false]) {
    assert.equal(numeric(value), null);
    assert.equal(compare(value, '<', 10), false);
    assert.equal(compare(value, '==', 0), false);
  }
  assert.equal(compare(0, '==', 0), true);
  assert.equal(compare('12.5', '>=', 12.5), true);
});
test('Power grouping changes Pac-12 without changing conference membership', () => {
  const config = require('../config/tiers.json');
  assert.equal(tier('21', config, 'power6'), 'power');
  assert.equal(tier('21', config, 'power5'), 'mid');
  assert.equal(tier('23', config, 'power5'), 'power');
  assert.equal(tier('1', config, 'power6'), 'low');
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
