import { Platform } from 'react-native';
import { renderWithProviders } from '@/test/render';
import { CHAIN_ICON_ASSETS, ChainIcon, resolveChainIconKey } from './ChainIcon';

describe('resolveChainIconKey', () => {
  it('resolves BSC and Solana identifiers and ignores other chains', () => {
    expect(resolveChainIconKey('bsc')).toBe('bsc');
    expect(resolveChainIconKey('BNB')).toBe('bsc');
    expect(resolveChainIconKey('56')).toBe('bsc');
    expect(resolveChainIconKey('solana')).toBe('solana');
    expect(resolveChainIconKey('SOL')).toBe('solana');
    expect(resolveChainIconKey('CT_501')).toBe('solana');
    expect(resolveChainIconKey('1')).toBeNull();
    expect(resolveChainIconKey('')).toBeNull();
    expect(resolveChainIconKey(null)).toBeNull();
  });
});

describe('ChainIcon', () => {
  it('renders binance.png for bsc and solana.png for solana', async () => {
    const bscScreen = await renderWithProviders(<ChainIcon chain="bsc" size={18} />);
    const bscImg = bscScreen.getByTestId('chain-icon-bsc-img');
    expect(bscImg.props.source).toBe(CHAIN_ICON_ASSETS.bsc);

    const solScreen = await renderWithProviders(<ChainIcon chain="solana" size={18} rounded />);
    const solImg = solScreen.getByTestId('chain-icon-solana-img');
    expect(solImg.props.source).toBe(CHAIN_ICON_ASSETS.solana);
    expect(solImg.props.style).toEqual({ width: 18, height: 18, borderRadius: 9 });
  });

  it('renders cleanly on web platform without throwing', async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const screen = await renderWithProviders(<ChainIcon chain="solana" size={20} rounded />);
      expect(screen.getByTestId('chain-icon-solana')).toBeTruthy();
      expect(screen.getByTestId('chain-icon-solana-img')).toBeTruthy();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    }
  });
});
