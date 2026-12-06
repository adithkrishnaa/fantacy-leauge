const reject = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  throw error;
};

// A credit amount from a request body: finite and > 0. `isNaN("Infinity")` is
// false, so the old `isNaN` check let Infinity through into users' balances.
const parsePositiveAmount = (value, message = 'Please enter a valid credit amount') => {
  const amount = typeof value === 'number' ? value : parseFloat(value);
  if (!Number.isFinite(amount) || amount <= 0) reject(message);
  return amount;
};

// Winner shares are percentages of a group's pot. Each must be >= 0 and they
// may total at most 100, otherwise payouts exceed the pot (or a negative share
// inflates the house remainder), creating credits from nothing.
const assertWinnerShares = (...shares) => {
  const values = shares.map((s) => Number(s));
  if (values.some((v) => !Number.isFinite(v) || v < 0)) {
    reject('Winner shares must be numbers of 0 or more');
  }
  if (values.reduce((a, b) => a + b, 0) > 100) {
    reject('Winner shares must total at most 100%');
  }
};

// Club house shares are weights for splitting the remainder; each >= 0 and
// at least one > 0 (calculateHouseShares divides by their sum).
const parseHouseShares = (managerShare, adminShare) => {
  const manager = Number(managerShare);
  const admin = Number(adminShare);
  if (managerShare === undefined || managerShare === null || managerShare === ''
    || adminShare === undefined || adminShare === null || adminShare === '') {
    reject('Manager and admin shares are required');
  }
  if (!Number.isFinite(manager) || !Number.isFinite(admin) || manager < 0 || admin < 0) {
    reject('Shares must be numbers of 0 or more');
  }
  if (manager + admin <= 0) reject('Manager and admin shares cannot both be 0');
  return { managerShare: manager, adminShare: admin };
};

module.exports = { parsePositiveAmount, assertWinnerShares, parseHouseShares };
