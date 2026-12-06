// Regression tests for web display bugs: winner names on the result page,
// group headings, the Add/Edit Players label and My Bets for 0% tiers.
import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import axios from 'axios';
import MatchResult from './MatchResult';
import ManageMatches from './ManageMatches';
import MyBets from './MyBets';

jest.mock('axios');
jest.mock('../layouts/MemberLayout', () => ({ children }) => <div>{children}</div>);
jest.mock('../layouts/ManagerLayout', () => ({ children }) => <div>{children}</div>);

const routeGet = (routes) => (url) => {
  const key = Object.keys(routes).find((k) => url === k);
  if (!key) return Promise.reject(new Error(`unexpected GET ${url}`));
  return Promise.resolve({ data: routes[key] });
};

beforeEach(() => {
  localStorage.setItem('userInfo', JSON.stringify({ token: 't' }));
  axios.get.mockReset();
});

test('match result shows stored winner names and numbered group headings', async () => {
  const winner = (name, bet, amountWon) => ({
    user: 'u-' + name, bet, score: 10, combination: '123', amountWon,
    firstName: name, lastName: 'K',
  });
  axios.get.mockImplementation(routeGet({
    '/api/matches/m1': { _id: 'm1', team1: 'CSK', team2: 'MI' },
    // Endpoint lists newest first; headings must number oldest first.
    '/api/groups/match/m1': [
      { _id: 'g-new', betType: 'Multi Better', betAmount: 20, createdAt: '2026-01-02' },
      { _id: 'g-old', betType: 'First Better', betAmount: 10, createdAt: '2026-01-01' },
    ],
    '/api/winners/group/g-old': { firstWinners: [winner('Asha', 'b1', 50)], secondWinners: [], thirdWinners: [] },
    '/api/winners/group/g-new': { firstWinners: [winner('Ravi', 'b2', 30)], secondWinners: [], thirdWinners: [] },
  }));

  render(
    <MemoryRouter initialEntries={['/r/m1']}>
      <Routes><Route path="/r/:matchId" element={<MatchResult />} /></Routes>
    </MemoryRouter>
  );

  expect(await screen.findByText('Group 1 · First Better · RS10')).toBeInTheDocument();
  expect(screen.getByText('Group 2 · Multi Better · RS20')).toBeInTheDocument();
  expect(screen.queryByText(/g-old|g-new/)).not.toBeInTheDocument();
  expect(screen.getByText('Asha K')).toBeInTheDocument();
  expect(screen.getByText('Ravi K')).toBeInTheDocument();
});

test('Add Players shows for empty or placeholder players, Edit Players once filled', async () => {
  axios.get.mockImplementation(routeGet({
    '/api/matches': [
      { _id: 'a', team1: 'A1', team2: 'A2', status: 'Active', Team1Players: {}, Team2Players: {} },
      { _id: 'b', team1: 'B1', team2: 'B2', status: 'Active', Team1Players: { 0: '-', 1: '-' }, Team2Players: null },
      { _id: 'c', team1: 'C1', team2: 'C2', status: 'Active', Team1Players: { 0: 'Dhoni', 1: '-' }, Team2Players: {} },
    ],
    '/api/groups/match/a': [], '/api/groups/match/b': [], '/api/groups/match/c': [],
  }));

  render(<MemoryRouter><ManageMatches /></MemoryRouter>);

  const buttons = await screen.findAllByRole('button', { name: /(Add|Edit) Players/ });
  expect(buttons.map((b) => b.textContent)).toEqual(['Add Players', 'Add Players', 'Edit Players']);
});

test('My Bets labels a 0% tier placement "No prize" and shows real amounts', async () => {
  const bet = (id, result) => ({
    _id: id, createdAt: '2026-01-01T10:00:00Z', match: { team1: 'CSK', team2: 'MI' },
    group: { betType: 'First Better' }, betAmount: 10, combination: '123', result, score: 5,
  });
  axios.get.mockImplementation(routeGet({
    '/api/users/profile': { memberOf: null },
    '/api/bets/my-bets': [bet('won', 'Win'), bet('zero', 'Win'), bet('lost', 'Loss')],
    '/api/winners/my-winnings': [{
      firstWinners: [{ bet: 'won', amountWon: 42.5 }],
      secondWinners: [],
      thirdWinners: [{ bet: 'zero', amountWon: 0 }],
    }],
  }));

  render(<MyBets />);

  await screen.findByText('No prize');
  const rows = screen.getAllByRole('row').slice(1);
  const cells = rows.map((r) => within(r).getAllByRole('cell').map((c) => c.textContent));
  expect(cells.map((c) => [c[5], c[7]])).toEqual([
    ['Win', 'RS42.50'],
    ['No prize', 'RS0.00'],
    ['Loss', '-'],
  ]);
});
