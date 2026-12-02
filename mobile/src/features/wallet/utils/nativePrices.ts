import type { MarketNativePrices, WalletHoldings } from '@snk/contracts';
import type { AppApiError } from '@/core/http/apiError';
import { officialPriceUsd } from '@/utils/format';

export interface ResolvedNativePrices {
  bnbPriceUsd: string;
  solPriceUsd: string;
  hasHoldingsBnbPrice: boolean;
  hasHoldingsSolPrice: boolean;
  needsPublicFallback: boolean;
}

/**
 * 解析首页官方 BNB/USD 与 SOL/USD 单价：
 * - 已连接且 holdings 带回有效正数官方价时优先使用 holdings（同源 Chainlink）；
 * - 否则回退到公开接口 GET /market/native-prices；
 * - 字段为 null、无效值或接口失败时保持「—」，绝不编造价格或显示为 $0。
 */
export function resolveOfficialNativePrices(
  verifiedHoldings: Pick<WalletHoldings, 'bnbPriceUsd' | 'solPriceUsd'> | undefined,
  publicPrices: Pick<MarketNativePrices, 'bnbPriceUsd' | 'solPriceUsd'> | undefined,
): ResolvedNativePrices {
  const holdingsBnb = officialPriceUsd(verifiedHoldings?.bnbPriceUsd);
  const holdingsSol = officialPriceUsd(verifiedHoldings?.solPriceUsd);
  const hasHoldingsBnbPrice = holdingsBnb !== '—';
  const hasHoldingsSolPrice = holdingsSol !== '—';

  const bnbPriceUsd = hasHoldingsBnbPrice
    ? holdingsBnb
    : officialPriceUsd(publicPrices?.bnbPriceUsd);
  const solPriceUsd = hasHoldingsSolPrice
    ? holdingsSol
    : officialPriceUsd(publicPrices?.solPriceUsd);

  return {
    bnbPriceUsd,
    solPriceUsd,
    hasHoldingsBnbPrice,
    hasHoldingsSolPrice,
    needsPublicFallback: !(hasHoldingsBnbPrice && hasHoldingsSolPrice),
  };
}

export type NativePricesErrorKind = 'rpc_unset' | 'unavailable';

/**
 * 分类公开官方单价请求失败原因，不将 holdings 的 WALLET_NOT_CONNECTED 混作价格失败解释。
 */
export function classifyNativePricesError(error: unknown): NativePricesErrorKind | null {
  if (!error) return null;
  const code = (error as AppApiError | undefined)?.code;
  if (code === 'TOKEN_RPC_UNSET') return 'rpc_unset';
  return 'unavailable';
}
