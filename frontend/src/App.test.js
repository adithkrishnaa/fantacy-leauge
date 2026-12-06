import { render, screen } from '@testing-library/react';
import App from './App';

test('renders the Fantasy Cricket League homepage heading', () => {
  render(<App />);
  const heading = screen.getByRole('heading', {
    name: /welcome to fantasy cricket league/i,
    level: 1,
  });
  expect(heading).toBeInTheDocument();
});
