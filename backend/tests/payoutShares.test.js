const test = require('node:test');
const assert = require('node:assert/strict');
const { calculateHouseShares, houseRemainder, placedBetResult } = require('../utils/payoutShares');

test('splits the remainder using both configured Admin and Manager weights', () => {
  assert.deepEqual(calculateHouseShares(450, 5, 10), {
    adminShare: 150,
    managerShare: 300,
  });
});

test('allocates the entire remainder without rounding loss', () => {
  const shares = calculateHouseShares(250, 5, 15);
  assert.equal(shares.adminShare, 62.5);
  assert.equal(shares.managerShare, 187.5);
  assert.equal(shares.adminShare + shares.managerShare, 250);
});

test('rejects missing share weights when money remains', () => {
  assert.throws(() => calculateHouseShares(100, 0, 0), /configured/i);
});

test('returns zero shares when no money remains', () => {
  assert.deepEqual(calculateHouseShares(0, 0, 0), { adminShare: 0, managerShare: 0 });
});

test('houseRemainder keeps the share of a prize tier nobody won', () => {
  // 100 pot, 50/30/20 split, only two distinct scores: the unclaimed 20 goes to the house.
  const tiers = [{ prize: 50, winners: 1 }, { prize: 30, winners: 1 }, { prize: 20, winners: 0 }];
  assert.equal(houseRemainder(100, tiers), 20);
});

test('houseRemainder is the unallocated percentage when every tier has winners', () => {
  const tiers = [{ prize: 300, winners: 1 }, { prize: 150, winners: 2 }, { prize: 0, winners: 1 }];
  assert.equal(houseRemainder(500, tiers), 50);
});

test('houseRemainder is 0 for a group nobody bet in', () => {
  assert.equal(houseRemainder(0, [{ prize: 0, winners: 0 }, { prize: 0, winners: 0 }, { prize: 0, winners: 0 }]), 0);
});

test('placedBetResult marks a placement in a 0% tier as a loss', () => {
  assert.equal(placedBetResult(20), 'Win');
  assert.equal(placedBetResult(0), 'Loss');
});
