import { render, screen } from '@testing-library/react';
import App from './App';

test('renders house price predictor heading', () => {
  render(<App />);
  expect(screen.getByRole('heading', { name: /house price predictor/i })).toBeInTheDocument();
});
