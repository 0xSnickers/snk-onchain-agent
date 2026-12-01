import type { ImageSourcePropType } from 'react-native';
import type { MarketChain } from '@snk/contracts';
import {
  isOfficialUsdtAddress,
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
  USDT_ICON_ASSET,
} from '@/components/ui/UsdtIcon';
import type { QuickBuyTarget } from '@/features/wallet/store/walletUiStore';

export {
  isOfficialUsdtAddress,
  OFFICIAL_BSC_USDT_ADDRESS,
  OFFICIAL_SOLANA_USDT_MINT,
  USDT_ICON_ASSET,
};

export const OFFICIAL_USDT_ADDRESS: Record<MarketChain, string> = {
  bsc: OFFICIAL_BSC_USDT_ADDRESS,
  solana: OFFICIAL_SOLANA_USDT_MINT,
};

export function defaultPayAssetForChain(chain: MarketChain): 'BNB' | 'SOL' {
  return chain === 'solana' ? 'SOL' : 'BNB';
}

export function createOfficialUsdtTarget(chain: MarketChain): QuickBuyTarget {
  return {
    symbol: 'USDT',
    name: 'Tether USD',
    address: OFFICIAL_USDT_ADDRESS[chain],
    chain,
    priceUsd: null,
    changePercent: null,
    volumeUsd: null,
    imageUrl: null,
  };
}

export function resolveOfficialTokenIcon(
  address?: string | null,
  chain?: MarketChain,
): ImageSourcePropType | null {
  return isOfficialUsdtAddress(address, chain) ? USDT_ICON_ASSET : null;
}
