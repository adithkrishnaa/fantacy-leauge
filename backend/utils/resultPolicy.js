const badRequest = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  throw error;
};

const normalizeResultScores = (team1Scores, team2Scores) => {
  const valid = (scores) => Array.isArray(scores) && scores.length === 7 && scores.every((score) => {
    const value = Number(score);
    return Number.isInteger(value) && value >= 0;
  });
  if (!valid(team1Scores) || !valid(team2Scores)) {
    badRequest('Each team must have exactly seven non-negative integer scores');
  }
  return { team1Scores: team1Scores.map(Number), team2Scores: team2Scores.map(Number) };
};

const assertResultExistsForPayout = (match) => {
  if (!match.result) badRequest('A saved result is required before approving prize credits');
};

module.exports = { normalizeResultScores, assertResultExistsForPayout };

// Once a result is saved, betting must not reopen; once prizes are paid, the
// match is final.
const assertMatchStatusChange = (match, nextStatus) => {
  if (nextStatus === undefined || nextStatus === match.status) return;
  if (match.prizeShareStatus) badRequest('Prizes have been distributed; this match can no longer change status');
  if (match.result && (nextStatus === 'Inactive' || nextStatus === 'Active')) {
    badRequest('This match has a result; it cannot be reopened for betting');
  }
};

const assertResultEditable = (match) => {
  if (match.prizeShareStatus) badRequest('Prizes have been distributed; the result can no longer change');
};

module.exports.assertMatchStatusChange = assertMatchStatusChange;
module.exports.assertResultEditable = assertResultEditable;
