import { fireEvent } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { renderWithProviders } from '@/test/render';
import { CHAIN_ICON_ASSETS } from './ChainIcon';
import {
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
  USDT_ICON_ASSET,
} from './UsdtIcon';
import { sanitizeHttpsImageUrl, TokenAvatar } from './TokenAvatar';

describe('sanitizeHttpsImageUrl', () => {
  it('accepts valid https URLs without credentials', () => {
    expect(sanitizeHttpsImageUrl('https://gmgn.ai/external-res/logo_v2.webp')).toBe(
      'https://gmgn.ai/external-res/logo_v2.webp',
    );
    expect(
      sanitizeHttpsImageUrl('  https://cdn.dexscreener.com/cms/images/token.png?width=800  '),
    ).toBe('https://cdn.dexscreener.com/cms/images/token.png?width=800');
  });

  it('rejects non-https, credentialed, executable, and oversized URLs', () => {
    expect(sanitizeHttpsImageUrl(null)).toBeNull();
    expect(sanitizeHttpsImageUrl(undefined)).toBeNull();
    expect(sanitizeHttpsImageUrl('')).toBeNull();
    expect(sanitizeHttpsImageUrl('http://example.com/logo.png')).toBeNull();
    expect(sanitizeHttpsImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBeNull();
    expect(sanitizeHttpsImageUrl('blob:https://example.com/1234')).toBeNull();
    expect(sanitizeHttpsImageUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeHttpsImageUrl('https://user:pass@example.com/logo.png')).toBeNull();
    expect(sanitizeHttpsImageUrl('https://user@example.com/logo.png')).toBeNull();
    expect(sanitizeHttpsImageUrl(`https://example.com/${'a'.repeat(2050)}.png`)).toBeNull();
  });
});

describe('TokenAvatar', () => {
  it('renders image for valid https imageUrl and falls back to initials on load error', async () => {
    const screen = await renderWithProviders(
      <TokenAvatar
        symbol="ACT"
        imageUrl="https://gmgn.ai/external-res/act.webp"
        size={38}
        initialsLength={1}
      />,
    );

    const img = screen.getByTestId('token-avatar-img');
    expect(img.props.source).toEqual({ uri: 'https://gmgn.ai/external-res/act.webp' });
    expect(screen.queryByTestId('token-avatar-fallback')).toBeNull();

    await fireEvent(img, 'error');

    expect(screen.queryByTestId('token-avatar-img')).toBeNull();
    expect(screen.getByTestId('token-avatar-fallback')).toBeTruthy();
    expect(screen.getByText('A')).toBeTruthy();
  });

  it('renders letter fallback directly when imageUrl is missing or non-https', async () => {
    const missing = await renderWithProviders(
      <TokenAvatar symbol="BNB" imageUrl={null} size={38} initialsLength={2} />,
    );
    expect(missing.queryByTestId('token-avatar-img')).toBeNull();
    expect(missing.getByText('BN')).toBeTruthy();

    const insecure = await renderWithProviders(
      <TokenAvatar
        symbol="PEPE"
        imageUrl="http://example.com/pepe.png"
        size={38}
        initialsLength={1}
      />,
    );
    expect(insecure.queryByTestId('token-avatar-img')).toBeNull();
    expect(insecure.getByText('P')).toBeTruthy();

    const dataUri = await renderWithProviders(
      <TokenAvatar
        symbol="DOGE"
        imageUrl="data:image/svg+xml,<svg/>"
        size={38}
        initialsLength={1}
      />,
    );
    expect(dataUri.queryByTestId('token-avatar-img')).toBeNull();
    expect(dataUri.getByText('D')).toBeTruthy();
  });

  it('renders official chain icon fallback for native BNB/SOL when imageUrl is missing or fails', async () => {
    const nativeBnb = await renderWithProviders(
      <TokenAvatar symbol="BNB" nativeChain="bsc" imageUrl={null} size={36} />,
    );
    expect(nativeBnb.queryByTestId('token-avatar-img')).toBeNull();
    expect(nativeBnb.getByTestId('token-avatar-native-chain-img').props.source).toBe(
      CHAIN_ICON_ASSETS.bsc,
    );
    expect(nativeBnb.queryByText('BNB')).toBeNull();

    const nativeSol = await renderWithProviders(
      <TokenAvatar
        symbol="SOL"
        nativeChain="solana"
        imageUrl="https://cdn.example.com/sol.png"
        size={36}
      />,
    );
    const remoteImg = nativeSol.getByTestId('token-avatar-img');
    await fireEvent(remoteImg, 'error');
    expect(nativeSol.getByTestId('token-avatar-native-chain-img').props.source).toBe(
      CHAIN_ICON_ASSETS.solana,
    );
  });

  it('uses an HTML img with no-referrer policy on web and falls back on error', async () => {
    const originalOS = Platform.OS;
    Object.defineProperty(Platform, 'OS', { value: 'web', configurable: true });
    try {
      const screen = await renderWithProviders(
        <TokenAvatar
          symbol="地球币"
          imageUrl="https://gmgn.ai/external-res/earth.webp"
          size={38}
          initialsLength={1}
        />,
      );

      const frame = screen.getByTestId('token-avatar');
      const img = frame.children[0];
      if (!img || typeof img === 'string') {
        throw new Error('Expected web img child element');
      }
      expect(img.type).toBe('img');
      expect(img.props.src).toBe('https://gmgn.ai/external-res/earth.webp');
      expect(img.props.referrerPolicy).toBe('no-referrer');
      expect(img.props.crossOrigin).toBeUndefined();

      await fireEvent(img, 'error');
      expect(screen.getByTestId('token-avatar-fallback')).toBeTruthy();
      expect(screen.getByText('地')).toBeTruthy();
    } finally {
      Object.defineProperty(Platform, 'OS', { value: originalOS, configurable: true });
    }
  });

  it('renders bundled local Tether icon for official BSC and Solana USDT addresses across case variants', async () => {
    const bscLower = await renderWithProviders(
      <TokenAvatar
        symbol="USDT"
        tokenAddress={OFFICIAL_BSC_USDT_ADDRESS.toLowerCase()}
        chain="bsc"
        imageUrl={null}
        size={24}
      />,
    );
    expect(bscLower.getByTestId('token-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );
    expect(bscLower.queryByTestId('token-avatar-fallback')).toBeNull();
    expect(bscLower.queryByTestId('token-avatar-native-chain-img')).toBeNull();

    const bscUpper = await renderWithProviders(
      <TokenAvatar
        symbol="USDT"
        tokenAddress={OFFICIAL_BSC_USDT_ADDRESS.toUpperCase()}
        chain="bsc"
        imageUrl={null}
        size={24}
      />,
    );
    expect(bscUpper.getByTestId('token-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );

    const solExact = await renderWithProviders(
      <TokenAvatar
        symbol="USDT"
        tokenAddress={OFFICIAL_SOLANA_USDT_MINT}
        chain="solana"
        imageUrl={null}
        size={24}
      />,
    );
    expect(solExact.getByTestId('token-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );

    const solLower = await renderWithProviders(
      <TokenAvatar
        symbol="USDT"
        tokenAddress={OFFICIAL_SOLANA_USDT_MINT.toLowerCase()}
        chain="solana"
        imageUrl={null}
        size={24}
      />,
    );
    expect(solLower.getByTestId('token-avatar-official-usdt-img').props.source).toBe(
      USDT_ICON_ASSET,
    );

    // Non-USDT token keeps regular letter fallback when imageUrl is missing
    const nonUsdt = await renderWithProviders(
      <TokenAvatar
        symbol="USDT"
        tokenAddress="0x1111111111111111111111111111111111111111"
        chain="bsc"
        imageUrl={null}
        size={24}
      />,
    );
    expect(nonUsdt.queryByTestId('token-avatar-official-usdt-img')).toBeNull();
    expect(nonUsdt.getByTestId('token-avatar-fallback')).toBeTruthy();
  });
});
