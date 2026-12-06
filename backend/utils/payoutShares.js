const calculateHouseShares = (remainingAmount, adminWeight, managerWeight) => {
  if (remainingAmount <= 0) return { adminShare: 0, managerShare: 0 };
  const admin = Number(adminWeight);
  const manager = Number(managerWeight);
  if (!Number.isFinite(admin) || !Number.isFinite(manager) || admin < 0 || manager < 0 || admin + manager <= 0) {
    const error = new Error('Admin and Manager share weights must be configured');
    error.statusCode = 400;
    throw error;
  }
  const adminShare = remainingAmount * admin / (admin + manager);
  return { adminShare, managerShare: remainingAmount - adminShare };
};

// What is left of a group's pot for the house once prizes are paid. A tier
// with no winners (fewer distinct scores than prize places) pays nothing, so
// its share stays in the remainder instead of disappearing.
const houseRemainder = (totalBetAmount, tiers) => {
  const paid = tiers.reduce((sum, { prize, winners }) => sum + (winners > 0 && prize > 0 ? prize : 0), 0);
  return totalBetAmount - paid;
};

// A bet that placed in a tier only counts as a win if that tier paid out.
// A 0% share (or an empty pot) means the placement earned nothing: 'Loss'.
const placedBetResult = (tierPrize) => (tierPrize > 0 ? 'Win' : 'Loss');

module.exports = { calculateHouseShares, houseRemainder, placedBetResult };
