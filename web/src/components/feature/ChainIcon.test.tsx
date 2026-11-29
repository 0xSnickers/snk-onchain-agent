import { render, cleanup } from '@testing-library/react';
import { chainFromId } from '@/utils/chain';
import { ChainIcon } from './ChainIcon';

afterEach(cleanup);

it('renders official binance.png and solana.png assets for bsc and solana', () => {
  const { container: bscContainer } = render(<ChainIcon chain="bsc" size={18} />);
  const bscImg = bscContainer.querySelector('img');
  expect(bscImg).toHaveAttribute('src', '/binance.png');
  expect(bscImg).toHaveAttribute('width', '18');

  const { container: solContainer } = render(<ChainIcon chain="solana" size={20} />);
  const solImg = solContainer.querySelector('img');
  expect(solImg).toHaveAttribute('src', '/solana.png');
  expect(solImg).toHaveAttribute('width', '20');
});

it('maps supported chain identifiers to bsc or solana only', () => {
  expect(chainFromId('56')).toBe('bsc');
  expect(chainFromId('bsc')).toBe('bsc');
  expect(chainFromId('CT_501')).toBe('solana');
  expect(chainFromId('solana')).toBe('solana');
  expect(chainFromId('1')).toBeNull();
  expect(chainFromId(null)).toBeNull();
});
