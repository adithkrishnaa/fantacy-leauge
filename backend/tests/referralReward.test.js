const test = require('node:test');
const assert = require('node:assert/strict');
const {
  REFERRAL_REGISTRATION_REWARD,
  REFERRAL_REWARD_CAP,
  parseCap,
  applyRegistrationReferralReward,
  calculateReferralWinCommission,
} = require('../utils/referralReward');

// In-memory stand-in for prisma's user/transaction delegates.
const fakeDb = (start) => {
  const state = { credits: 20, referralCount: 0, referralEarnings: 0, transactions: [], ...start };
  const apply = (data) => {
    if (data.credits) state.credits += data.credits.increment;
    if (data.referralCount) state.referralCount += data.referralCount.increment;
    if (data.referralEarnings) state.referralEarnings += data.referralEarnings.increment;
  };
  const users = {
    updateMany: async ({ where, data }) => {
      if (state.referralCount >= where.referralCount.lt) return { count: 0 };
      apply(data);
      return { count: 1 };
    },
    update: async ({ data }) => apply(data),
  };
  const transactions = { create: async ({ data }) => state.transactions.push(data) };
  return { state, users, transactions };
};

const reward = (db, cap) => applyRegistrationReferralReward(db.users, db.transactions, {
  referrerId: 'referrer-1',
  newMemberName: 'New Member',
  transactionId: `txn-${db.state.transactions.length}`,
  cap,
});

test('credits a fixed 100 reward and increments the referral count', async () => {
  const db = fakeDb({ referralCount: 1 });
  assert.deepEqual(await reward(db, 10), { rewarded: true });
  assert.equal(REFERRAL_REGISTRATION_REWARD, 100);
  assert.equal(db.state.credits, 120);
  assert.equal(db.state.referralCount, 2);
  assert.equal(db.state.transactions.length, 1);
  assert.equal(db.state.transactions[0].amount, 100);
  assert.equal(db.state.transactions[0].type, 'Credit');
});

test('stops paying once the referrer reaches the cap, but keeps counting', async () => {
  const db = fakeDb();
  for (let i = 0; i < 5; i++) await reward(db, 3);
  assert.equal(db.state.referralCount, 5);
  assert.equal(db.state.credits, 20 + 3 * 100);
  assert.equal(db.state.referralEarnings, 300);
  assert.equal(db.state.transactions.length, 3);
  assert.deepEqual(await reward(db, 3), { rewarded: false });
});

test('the cap defaults to 10 and reads a non-negative integer override', () => {
  assert.equal(REFERRAL_REWARD_CAP, parseCap(process.env.REFERRAL_REWARD_CAP));
  assert.equal(parseCap(undefined), 10);
  assert.equal(parseCap('25'), 25);
  assert.equal(parseCap('0'), 0);
  assert.equal(parseCap('-1'), 10);
  assert.equal(parseCap('abc'), 10);
});

test('does not deduct a referral commission from later winnings', () => {
  assert.equal(calculateReferralWinCommission(1000), 0);
});

test('referralClubOf puts a referred sign-up in the referrer\'s club', () => {
  const { referralClubOf } = require('../utils/referralReward');
  assert.deepEqual(
    referralClubOf({ id: 'r1', Club_User_memberOfToClub: { id: 'c1', clubName: 'Tigers' } }),
    { id: 'c1', clubName: 'Tigers' },
  );
  assert.equal(referralClubOf({ id: 'r1', Club_User_memberOfToClub: null }), null);
  assert.equal(referralClubOf(null), null);
});
