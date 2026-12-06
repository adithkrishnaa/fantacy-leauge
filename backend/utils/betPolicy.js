const reject = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

const validateBetContext = ({ amount, user, match, group }) => {
  if (!Number.isFinite(amount) || amount <= 0) reject('Bet amount must be a positive number');
  if (amount !== group.betAmount) reject('Bet amount must equal the configured group amount');
  if (group.match !== match.id) reject('Betting group does not belong to the selected match');
  if (group.status !== 'Active') reject('Betting group is not active');
  if (match.status !== 'Active') reject('Match is not active for betting');
  if (user.userType !== 'Member' || !user.memberOf || user.memberOf !== match.club) {
    reject('Member does not belong to this matchs club', 403);
  }
};

module.exports = { validateBetContext };

const canonical = (combination) => combination.split('').sort().join('');

// Checks the requested combinations against the group's existing bets and
// returns the group's updated combination arrays. Must run on data read
// AFTER the group row is locked (see lockGroups), or two concurrent requests
// can both pass the checks.
const planBets = ({ group, existingBets, userId, combinations }) => {
  const combinationRegex = /^[1-7A-G]{3}$/;
  let updatedMaster = [...(group.CombinationsMaster || [])];
  const updatedSelected = [...(group.SelectedCombinations || [])];
  const seen = new Set();

  for (const comb of combinations) {
    if (typeof comb !== 'string' || !combinationRegex.test(comb) || new Set(comb).size !== 3) {
      reject(`Invalid combination: ${comb}`);
    }
    const key = canonical(comb);
    if (seen.has(key)) reject(`Duplicate combination detected: ${comb}`);
    seen.add(key);

    if (group.betType === 'First Better') {
      if (existingBets.some((bet) => canonical(bet.combination) === key)) {
        reject(`Combination ${comb} already taken. Please try another combination.`);
      }
      if (updatedMaster.includes(key)) {
        updatedMaster = updatedMaster.filter((c) => c !== key);
        updatedSelected.push(key);
      }
    } else if (group.betType === 'Multi Better') {
      if (existingBets.some((bet) => bet.better === userId && canonical(bet.combination) === key)) {
        reject(`You have already placed a bet on combination ${comb}`);
      }
    }
  }
  return { updatedMaster, updatedSelected };
};

// Row-locks the given groups for the rest of the transaction. Bet placement,
// group/match deletion and prize approval all take this lock, so they run one
// at a time per group instead of interleaving.
const lockGroups = async (tx, { groupId, matchId }) => {
  if (groupId) {
    await tx.$queryRaw`SELECT id FROM "Group" WHERE id = ${groupId} FOR UPDATE`;
  } else {
    await tx.$queryRaw`SELECT id FROM "Group" WHERE "match" = ${matchId} ORDER BY id FOR UPDATE`;
  }
};

module.exports.planBets = planBets;
module.exports.lockGroups = lockGroups;
