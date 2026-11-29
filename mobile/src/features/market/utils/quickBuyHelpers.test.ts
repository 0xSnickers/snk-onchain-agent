import type { WalletHoldings } from '@snk/contracts';
import { OFFICIAL_BSC_USDT_ADDRESS } from './officialTokens';
import {
  formatDexLabel,
  formatVendorLabel,
  formatVenueLabel,
  getChainAggregators,
  resolveLedgerPayBalance,
  sanitizeSwapImageUrl,
} from './quickBuyHelpers';

describe('quickBuyHelpers vendor, aggregator, and image formatting', () => {
  it('maps known dex identifiers to honest display labels', () => {
    expect(formatDexLabel('PANCAKESWAP_V2')).toBe('Pancake V2');
    expect(formatDexLabel('JUPITER')).toBe('Jupiter V2');
    expect(formatDexLabel('LIFI')).toBe('Li.Fi');
  });

  it('formats official venues with fixed rules for fly/sushiswap and preserves other tools verbatim', () => {
    expect(formatVenueLabel('fly')).toBe('Fly');
    expect(formatVenueLabel('FLY')).toBe('Fly');
    expect(formatVenueLabel('sushiswap')).toBe('SushiSwap');
    expect(formatVenueLabel('  SushiSwap  ')).toBe('SushiSwap');
    expect(formatVenueLabel('openocean')).toBe('openocean');
    expect(formatVenueLabel('0x')).toBe('0x');
    expect(formatVenueLabel(null)).toBeNull();
    expect(formatVenueLabel(undefined)).toBeNull();
    expect(formatVenueLabel('   ')).toBeNull();
  });

  it('combines dex and venue in formatVendorLabel', () => {
    expect(formatVendorLabel({ dex: 'LIFI', venue: 'fly' })).toBe('Li.Fi · Fly');
    expect(formatVendorLabel({ dex: 'LIFI', venue: 'sushiswap' })).toBe('Li.Fi · SushiSwap');
    expect(formatVendorLabel({ dex: 'LIFI', venue: 'openocean' })).toBe('Li.Fi · openocean');
    expect(formatVendorLabel({ dex: 'LIFI', venue: null })).toBe('Li.Fi');
    expect(formatVendorLabel({ dex: 'PANCAKESWAP_V2' })).toBe('Pancake V2');
    expect(formatVendorLabel({ dex: 'JUPITER', venue: null })).toBe('Jupiter V2');
  });

  it('exposes only connected aggregators per chain and highlights active quote route honestly', () => {
    expect(getChainAggregators('solana', null)).toEqual([
      { id: 'jupiter', label: 'Jupiter V2', active: true, quoted: false },
    ]);
    expect(getChainAggregators('solana', { dex: 'JUPITER', venue: null })).toEqual([
      { id: 'jupiter', label: 'Jupiter V2', active: true, quoted: true },
    ]);

    expect(getChainAggregators('bsc', null)).toEqual([
      { id: 'lifi', label: 'Li.Fi', active: false, quoted: false },
      { id: 'pancake', label: 'Pancake V2', active: false, quoted: false },
    ]);
    expect(getChainAggregators('bsc', { dex: 'LIFI', venue: 'fly' })).toEqual([
      { id: 'lifi', label: 'Li.Fi · Fly', active: true, quoted: true },
      { id: 'pancake', label: 'Pancake V2', active: false, quoted: false },
    ]);
    expect(getChainAggregators('bsc', { dex: 'LIFI', venue: 'sushiswap' })).toEqual([
      { id: 'lifi', label: 'Li.Fi · SushiSwap', active: true, quoted: true },
      { id: 'pancake', label: 'Pancake V2', active: false, quoted: false },
    ]);
    expect(getChainAggregators('bsc', { dex: 'PANCAKESWAP_V2', venue: null })).toEqual([
      { id: 'lifi', label: 'Li.Fi', active: false, quoted: false },
      { id: 'pancake', label: 'Pancake V2', active: true, quoted: true },
    ]);
  });

  it('accepts HTTPS token image URLs and rejects gmgn.ai, http, data, or credentialed URLs', () => {
    expect(sanitizeSwapImageUrl('https://cdn.dexscreener.com/cms/images/cake.png')).toBe(
      'https://cdn.dexscreener.com/cms/images/cake.png',
    );
    expect(sanitizeSwapImageUrl('https://gmgn.ai/external-res/logo.webp')).toBeNull();
    expect(sanitizeSwapImageUrl('https://cdn.gmgn.ai/logo.webp')).toBeNull();
    expect(sanitizeSwapImageUrl('http://cdn.dexscreener.com/cake.png')).toBeNull();
    expect(sanitizeSwapImageUrl('data:image/png;base64,abc')).toBeNull();
    expect(sanitizeSwapImageUrl('https://user:pass@cdn.dexscreener.com/cake.png')).toBeNull();
  });

  it('treats missing BSC USDT as unknown under NATIVE_ONLY coverage instead of fabricating 0 balance', () => {
    const baseHoldings: WalletHoldings = {
      address: '0x1111111111111111111111111111111111111111',
      scope: 'EVM:0x1111111111111111111111111111111111111111',
      chainId: '56',
      source: 'BSC_RPC',
      addressSource: 'WALLET_STATUS_ADDRESSES',
      coverage: 'NATIVE_ONLY',
      fetchedAt: '2026-11-28T10:00:00Z',
      bnbPriceUsd: '600',
      solPriceUsd: null,
      holdersSnapshot: null,
      failures: [],
      assets: [
        {
          kind: 'NATIVE',
          symbol: 'BNB',
          name: 'BNB',
          contractAddress: null,
          balance: '0.25',
          decimals: 18,
          valueUsd: '150',
          holders: null,
          holdersConfidence: null,
        },
      ],
    };

    expect(resolveLedgerPayBalance('bsc', 'USDT', baseHoldings, true)).toEqual({
      balance: undefined,
      symbol: 'USDT',
      canMax: false,
    });
    expect(resolveLedgerPayBalance('bsc', 'BNB', baseHoldings, true)).toEqual({
      balance: '0.25',
      symbol: 'BNB',
      canMax: true,
    });

    const fullCoverageHoldings: WalletHoldings = { ...baseHoldings, coverage: undefined };
    expect(resolveLedgerPayBalance('bsc', 'USDT', fullCoverageHoldings, true)).toEqual({
      balance: '0',
      symbol: 'USDT',
      canMax: false,
    });

    const withOfficialUsdt: WalletHoldings = {
      ...baseHoldings,
      assets: [
        ...baseHoldings.assets,
        {
          kind: 'TOKEN',
          symbol: 'USDT',
          name: 'Tether USD',
          contractAddress: OFFICIAL_BSC_USDT_ADDRESS,
          balance: '42.5',
          decimals: 18,
          valueUsd: '42.5',
          holders: null,
          holdersConfidence: null,
        },
      ],
    };
    expect(resolveLedgerPayBalance('bsc', 'USDT', withOfficialUsdt, true)).toEqual({
      balance: '42.5',
      symbol: 'USDT',
      canMax: true,
    });
  });
});
