import { create } from 'zustand';
import type { MarketChain } from '@snk/contracts';
import type { UnifiedTokenItem } from '../components/MarketTokenCard';

/** 列表进入详情时的展示快照（仅内存，不持久化）；深链进入时为空，详情页回退链上解析。 */
export type TokenSnapshot = Pick<
  UnifiedTokenItem,
  | 'symbol'
  | 'name'
  | 'imageUrl'
  | 'platform'
  | 'priceUsd'
  | 'changePercent'
  | 'volumeUsd'
  | 'volumeWindow'
  | 'liquidityUsd'
  | 'marketCapUsd'
  | 'holders'
  | 'url'
>;

const MAX_SNAPSHOTS = 50;

export function tokenSnapshotKey(chain: MarketChain, address: string): string {
  return `${chain}:${chain === 'bsc' ? address.toLowerCase() : address}`;
}

interface TokenSnapshotState {
  snapshots: Record<string, TokenSnapshot>;
  remember: (item: TokenSnapshot & { chain: MarketChain; address: string }) => void;
}

export const useTokenSnapshotStore = create<TokenSnapshotState>((set) => ({
  snapshots: {},
  remember: (item) =>
    set((state) => {
      const key = tokenSnapshotKey(item.chain, item.address);
      const entries = Object.entries(state.snapshots).filter(([k]) => k !== key);
      const trimmed = entries.slice(Math.max(0, entries.length - (MAX_SNAPSHOTS - 1)));
      return {
        snapshots: {
          ...Object.fromEntries(trimmed),
          [key]: {
            symbol: item.symbol,
            name: item.name,
            imageUrl: item.imageUrl ?? null,
            platform: item.platform,
            priceUsd: item.priceUsd,
            changePercent: item.changePercent,
            volumeUsd: item.volumeUsd,
            volumeWindow: item.volumeWindow,
            liquidityUsd: item.liquidityUsd,
            marketCapUsd: item.marketCapUsd,
            holders: item.holders,
            url: item.url,
          },
        },
      };
    }),
}));
