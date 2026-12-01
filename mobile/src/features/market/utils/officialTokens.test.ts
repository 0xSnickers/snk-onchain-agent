import {
  createOfficialUsdtTarget,
  defaultPayAssetForChain,
  isOfficialUsdtAddress,
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
  OFFICIAL_USDT_ADDRESS,
  resolveOfficialTokenIcon,
  USDT_ICON_ASSET,
} from './officialTokens';

describe('officialTokens', () => {
  it('exposes exact verified BSC and Solana official USDT contracts', () => {
    expect(OFFICIAL_BSC_USDT_ADDRESS).toBe('0x55d398326f99059fF775485246999027B3197955');
    expect(OFFICIAL_SOLANA_USDT_MINT).toBe('Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB');
    expect(OFFICIAL_USDT_ADDRESS).toEqual({
      bsc: '0x55d398326f99059fF775485246999027B3197955',
      solana: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
    });
  });

  it('matches official USDT addresses case-insensitively and rejects other tokens', () => {
    expect(isOfficialUsdtAddress(OFFICIAL_BSC_USDT_ADDRESS)).toBe(true);
    expect(isOfficialUsdtAddress(OFFICIAL_BSC_USDT_ADDRESS.toLowerCase(), 'bsc')).toBe(true);
    expect(isOfficialUsdtAddress(OFFICIAL_BSC_USDT_ADDRESS.toUpperCase(), 'bsc')).toBe(true);
    expect(isOfficialUsdtAddress(`  ${OFFICIAL_BSC_USDT_ADDRESS}  `, 'bsc')).toBe(true);
    expect(isOfficialUsdtAddress(OFFICIAL_BSC_USDT_ADDRESS, 'solana')).toBe(false);

    expect(isOfficialUsdtAddress(OFFICIAL_SOLANA_USDT_MINT)).toBe(true);
    expect(isOfficialUsdtAddress(OFFICIAL_SOLANA_USDT_MINT.toLowerCase(), 'solana')).toBe(true);
    expect(isOfficialUsdtAddress(OFFICIAL_SOLANA_USDT_MINT.toUpperCase(), 'solana')).toBe(true);
    expect(isOfficialUsdtAddress(OFFICIAL_SOLANA_USDT_MINT, 'bsc')).toBe(false);

    expect(isOfficialUsdtAddress('native')).toBe(false);
    expect(isOfficialUsdtAddress('0x0e09fabb73bd3ade0a17ecc321fd13a19e81ce82')).toBe(false);
    expect(isOfficialUsdtAddress('EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')).toBe(false);
    expect(isOfficialUsdtAddress(null)).toBe(false);
    expect(isOfficialUsdtAddress('')).toBe(false);
  });

  it('builds honest default official USDT targets without fabricated prices and resolves local icon', () => {
    expect(defaultPayAssetForChain('bsc')).toBe('BNB');
    expect(defaultPayAssetForChain('solana')).toBe('SOL');

    expect(createOfficialUsdtTarget('bsc')).toEqual({
      symbol: 'USDT',
      name: 'Tether USD',
      address: OFFICIAL_BSC_USDT_ADDRESS,
      chain: 'bsc',
      priceUsd: null,
      changePercent: null,
      volumeUsd: null,
      imageUrl: null,
    });

    expect(createOfficialUsdtTarget('solana')).toEqual({
      symbol: 'USDT',
      name: 'Tether USD',
      address: OFFICIAL_SOLANA_USDT_MINT,
      chain: 'solana',
      priceUsd: null,
      changePercent: null,
      volumeUsd: null,
      imageUrl: null,
    });

    expect(resolveOfficialTokenIcon(OFFICIAL_BSC_USDT_ADDRESS.toLowerCase(), 'bsc')).toBe(
      USDT_ICON_ASSET,
    );
    expect(resolveOfficialTokenIcon(OFFICIAL_SOLANA_USDT_MINT, 'solana')).toBe(USDT_ICON_ASSET);
    expect(resolveOfficialTokenIcon('0x1111111111111111111111111111111111111111', 'bsc')).toBeNull();
  });
});
