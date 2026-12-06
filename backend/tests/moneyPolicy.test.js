const test = require('node:test');
const assert = require('node:assert/strict');
const { parsePositiveAmount, assertWinnerShares, parseHouseShares } = require('../utils/moneyPolicy');
const { planBets } = require('../utils/betPolicy');
const { assertMatchStatusChange, assertResultEditable } = require('../utils/resultPolicy');

test('parsePositiveAmount accepts finite positive numbers and numeric strings', () => {
  assert.equal(parsePositiveAmount('250'), 250);
  assert.equal(parsePositiveAmount(12.5), 12.5);
});

for (const bad of ['Infinity', Infinity, '-5', 0, '', undefined, 'abc', NaN]) {
  test(`parsePositiveAmount rejects ${String(bad)}`, () => {
    assert.throws(() => parsePositiveAmount(bad), /valid credit amount/);
  });
}

test('winner shares may total up to 100, including zeros', () => {
  assert.doesNotThrow(() => assertWinnerShares(50, 30, 20));
  assert.doesNotThrow(() => assertWinnerShares(100, 0, 0));
  assert.doesNotThrow(() => assertWinnerShares('40', '30', '10'));
});

test('winner shares over 100 or negative are rejected', () => {
  assert.throws(() => assertWinnerShares(60, 30, 20), /at most 100/);
  assert.throws(() => assertWinnerShares(-10, 50, 20), /0 or more/);
  assert.throws(() => assertWinnerShares('x', 50, 20), /0 or more/);
});

test('house shares allow a 0 but not both 0', () => {
  assert.deepEqual(parseHouseShares('0', '100'), { managerShare: 0, adminShare: 100 });
  assert.throws(() => parseHouseShares(0, 0), /both be 0/);
  assert.throws(() => parseHouseShares(undefined, 10), /required/);
  assert.throws(() => parseHouseShares(-1, 10), /0 or more/);
});

const firstBetter = { betType: 'First Better', CombinationsMaster: ['123', 'ABC'], SelectedCombinations: [] };

test('planBets moves a First Better combination from master to selected, order-insensitively', () => {
  const plan = planBets({ group: firstBetter, existingBets: [], userId: 'u1', combinations: ['321'] });
  assert.deepEqual(plan.updatedMaster, ['ABC']);
  assert.deepEqual(plan.updatedSelected, ['123']);
});

test('planBets rejects a taken First Better combination', () => {
  assert.throws(
    () => planBets({ group: firstBetter, existingBets: [{ combination: '213', better: 'u2' }], userId: 'u1', combinations: ['123'] }),
    /already taken/,
  );
});

test('planBets lets different members share a Multi Better combination but not the same member twice', () => {
  const group = { betType: 'Multi Better' };
  const existingBets = [{ combination: '123', better: 'u2' }];
  assert.doesNotThrow(() => planBets({ group, existingBets, userId: 'u1', combinations: ['123'] }));
  assert.throws(() => planBets({ group, existingBets, userId: 'u2', combinations: ['312'] }), /already placed/);
});

test('planBets rejects invalid and duplicate combinations', () => {
  assert.throws(() => planBets({ group: firstBetter, existingBets: [], userId: 'u1', combinations: ['12H'] }), /Invalid/);
  for (const repeated of ['11A', 'AAA', 'G7G']) {
    assert.throws(() => planBets({ group: firstBetter, existingBets: [], userId: 'u1', combinations: [repeated] }), /Invalid/);
  }
  assert.throws(() => planBets({ group: firstBetter, existingBets: [], userId: 'u1', combinations: ['123', '231'] }), /Duplicate/);
});

test('a match with a result cannot be reopened for betting', () => {
  const match = { status: 'Ongoing', result: 'r1', prizeShareStatus: false };
  assert.throws(() => assertMatchStatusChange(match, 'Active'), /reopened/);
  assert.doesNotThrow(() => assertMatchStatusChange(match, 'Completed'));
  assert.doesNotThrow(() => assertMatchStatusChange({ status: 'Inactive', result: null }, 'Active'));
});

test('an announced match is final', () => {
  const match = { status: 'Announced', result: 'r1', prizeShareStatus: true };
  assert.throws(() => assertMatchStatusChange(match, 'Ongoing'), /distributed/);
  assert.doesNotThrow(() => assertMatchStatusChange(match, 'Announced'));
  assert.throws(() => assertResultEditable(match), /distributed/);
});
