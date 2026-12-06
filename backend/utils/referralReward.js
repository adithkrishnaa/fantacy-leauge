const REFERRAL_REGISTRATION_REWARD = 100;

// Maximum number of referrals that earn the registration reward, per referrer.
// Without a cap, one person could register throwaway accounts with their own
// code and mint 100 credits each time. Referrals past the cap still register
// and still count; they just don't pay. Keep in step with the Dart backend
// (mobile/lib/backend/handlers/users.dart).
const parseCap = (value) => {
  const cap = Number.parseInt(value, 10);
  return Number.isInteger(cap) && cap >= 0 ? cap : 10;
};
const REFERRAL_REWARD_CAP = parseCap(process.env.REFERRAL_REWARD_CAP);

// Returns { rewarded } — whether the referrer was paid for this referral.
const applyRegistrationReferralReward = async (users, transactions, options) => {
  const { referrerId, newMemberName, transactionId, cap = REFERRAL_REWARD_CAP } = options;

  // One conditional UPDATE: the cap check and the payout happen atomically,
  // so concurrent registrations can't both slip under the cap.
  const paid = await users.updateMany({
    where: { id: referrerId, referralCount: { lt: cap } },
    data: {
      credits: { increment: REFERRAL_REGISTRATION_REWARD },
      referralCount: { increment: 1 },
      referralEarnings: { increment: REFERRAL_REGISTRATION_REWARD },
    },
  });

  if (paid.count !== 1) {
    await users.update({
      where: { id: referrerId },
      data: { referralCount: { increment: 1 } },
    });
    return { rewarded: false };
  }

  await transactions.create({
    data: {
      id: transactionId,
      transactionId: `REFERRAL-${transactionId}`,
      user: referrerId,
      amount: REFERRAL_REGISTRATION_REWARD,
      type: 'Credit',
      description: `Referral registration reward for ${newMemberName}`,
    },
  });
  return { rewarded: true };
};

const calculateReferralWinCommission = () => 0;

// The club a referred sign-up should join: the referrer's own club, or null
// if the referrer isn't in one (the admin then places the new member).
const referralClubOf = (referrer) => {
  const club = referrer && referrer.Club_User_memberOfToClub;
  return club && club.id ? { id: club.id, clubName: club.clubName } : null;
};

module.exports = {
  REFERRAL_REGISTRATION_REWARD,
  referralClubOf,
  REFERRAL_REWARD_CAP,
  parseCap,
  applyRegistrationReferralReward,
  calculateReferralWinCommission,
};
