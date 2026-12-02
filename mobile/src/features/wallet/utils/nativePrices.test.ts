import { AppApiError } from '@/core/http/apiError';
import { classifyNativePricesError, resolveOfficialNativePrices } from './nativePrices';

describe('resolveOfficialNativePrices', () => {
  it('uses public native prices when wallet is unconnected (no holdings)', () => {
    const result = resolveOfficialNativePrices(undefined, {
      bnbPriceUsd: '612.3456',
      solPriceUsd: '145.67',
    });

    expect(result).toEqual({
      bnbPriceUsd: '$612.3456',
      solPriceUsd: '$145.67',
      hasHoldingsBnbPrice: false,
      hasHoldingsSolPrice: false,
      needsPublicFallback: true,
    });
  });

  it('keeps em-dash for null, zero, negative, or non-finite public prices', () => {
    expect(
      resolveOfficialNativePrices(undefined, { bnbPriceUsd: '612.34', solPriceUsd: null }),
    ).toMatchObject({
      bnbPriceUsd: '$612.34',
      solPriceUsd: '—',
    });

    expect(
      resolveOfficialNativePrices(undefined, { bnbPriceUsd: '0', solPriceUsd: '-12' }),
    ).toMatchObject({
      bnbPriceUsd: '—',
      solPriceUsd: '—',
    });

    expect(
      resolveOfficialNativePrices(undefined, { bnbPriceUsd: 'NaN', solPriceUsd: '' }),
    ).toMatchObject({
      bnbPriceUsd: '—',
      solPriceUsd: '—',
    });

    expect(resolveOfficialNativePrices(undefined, undefined)).toMatchObject({
      bnbPriceUsd: '—',
      solPriceUsd: '—',
      needsPublicFallback: true,
    });
  });

  it('prioritizes non-null holdings prices when connected and skips public fallback when both exist', () => {
    const result = resolveOfficialNativePrices(
      { bnbPriceUsd: '554.86', solPriceUsd: '71.66' },
      { bnbPriceUsd: '600.00', solPriceUsd: '140.00' },
    );

    expect(result).toEqual({
      bnbPriceUsd: '$554.86',
      solPriceUsd: '$71.66',
      hasHoldingsBnbPrice: true,
      hasHoldingsSolPrice: true,
      needsPublicFallback: false,
    });
  });

  it('falls back per-asset to public native prices when holdings has null or invalid price', () => {
    const partialNull = resolveOfficialNativePrices(
      { bnbPriceUsd: '554.86', solPriceUsd: null },
      { bnbPriceUsd: '560.00', solPriceUsd: '142.50' },
    );
    expect(partialNull).toEqual({
      bnbPriceUsd: '$554.86',
      solPriceUsd: '$142.5',
      hasHoldingsBnbPrice: true,
      hasHoldingsSolPrice: false,
      needsPublicFallback: true,
    });

    const invalidHoldings = resolveOfficialNativePrices(
      { bnbPriceUsd: 'NaN', solPriceUsd: '0' },
      { bnbPriceUsd: '605.25', solPriceUsd: null },
    );
    expect(invalidHoldings).toEqual({
      bnbPriceUsd: '$605.25',
      solPriceUsd: '—',
      hasHoldingsBnbPrice: false,
      hasHoldingsSolPrice: false,
      needsPublicFallback: true,
    });
  });
});

describe('classifyNativePricesError', () => {
  it('distinguishes TOKEN_RPC_UNSET from NATIVE_PRICES_UNAVAILABLE and generic failures', () => {
    expect(classifyNativePricesError(null)).toBeNull();
    expect(classifyNativePricesError(undefined)).toBeNull();
    expect(
      classifyNativePricesError(
        new AppApiError('Configure this chain RPC on the local server', {
          code: 'TOKEN_RPC_UNSET',
          status: 409,
        }),
      ),
    ).toBe('rpc_unset');
    expect(
      classifyNativePricesError(
        new AppApiError('Official native USD prices are unavailable', {
          code: 'NATIVE_PRICES_UNAVAILABLE',
          status: 502,
        }),
      ),
    ).toBe('unavailable');
    expect(classifyNativePricesError(new Error('Network Error'))).toBe('unavailable');
  });
});
