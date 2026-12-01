import type {
  AgentLaunchMarket,
  LaunchStage,
  MarketChain,
  MarketResult,
  MemeMarket,
  SniperBoard,
} from '@snk/contracts';
import type { UnifiedTokenItem } from '../components/MarketTokenCard';

export function mapSearchPairs(data: MarketResult | undefined, chain: MarketChain): UnifiedTokenItem[] {
  return (data?.pairs ?? []).map((pair) => ({
    key: `${pair.chainId}-${pair.pairAddress}`,
    symbol: pair.symbol,
    imageUrl: pair.imageUrl,
    name: pair.name,
    address: pair.tokenAddress,
    chain,
    platform: pair.dex,
    priceUsd: pair.priceUsd,
    changePercent: pair.change24h,
    volumeUsd: pair.volume24h,
    volumeWindow: '24h',
    liquidityUsd: pair.liquidityUsd,
    marketCapUsd: null,
    holders: null,
    progress: null,
    badgeText: '24H DEX',
    deployed: true,
    url: pair.url,
  }));
}

export function mapAgentLaunches(
  data: AgentLaunchMarket | undefined,
  stageFilter: 'ALL' | LaunchStage,
): UnifiedTokenItem[] {
  return (data?.tokens ?? [])
    .filter((tok) => stageFilter === 'ALL' || tok.stage === stageFilter)
    .map((tok) => ({
      key: `${tok.source}-${tok.address}`,
      symbol: tok.symbol,
      imageUrl: tok.imageUrl,
      name: tok.name,
      address: tok.address,
      chain: 'bsc',
      platform: tok.source,
      priceUsd: tok.priceUsd,
      changePercent: tok.changePercent,
      volumeUsd: tok.volumeUsd,
      volumeWindow: '24h',
      liquidityUsd: tok.liquidityUsd,
      marketCapUsd: tok.marketCapUsd,
      holders: tok.holders,
      progress: tok.progress,
      badgeText: tok.progress != null ? `${tok.stage} · ${Math.round(tok.progress)}%` : tok.stage,
      deployed: tok.tokenDeployed,
      url: tok.url,
    }));
}

export function mapSniperTargets(data: SniperBoard | undefined): UnifiedTokenItem[] {
  return (data?.targets ?? []).map((target) => ({
    key: target.id,
    symbol: target.symbol,
    imageUrl: target.imageUrl,
    name: target.name,
    address: target.contractAddress,
    chain: 'bsc',
    platform: target.platform ?? target.source,
    priceUsd: null,
    changePercent: null,
    volumeUsd: null,
    volumeWindow: '1h',
    liquidityUsd: null,
    marketCapUsd: null,
    holders: target.holders,
    progress: target.progress,
    badgeText: `${target.status}${target.progress != null ? ` · ${target.progress}%` : ''}`,
    deployed: target.stage === 'MIGRATED',
    url: target.url,
  }));
}

export function mapTrendingTokens(data: MemeMarket | undefined): UnifiedTokenItem[] {
  return (data?.tokens ?? []).map((tok) => ({
    key: `${tok.chain}-${tok.address}`,
    symbol: tok.symbol,
    imageUrl: tok.imageUrl,
    name: tok.name,
    address: tok.address,
    chain: tok.chain,
    platform: tok.platform,
    priceUsd: tok.priceUsd,
    changePercent: tok.changePercent,
    volumeUsd: tok.volumeUsd,
    volumeWindow: '1h',
    liquidityUsd: tok.liquidityUsd,
    marketCapUsd: tok.marketCapUsd,
    holders: tok.holders,
    progress: null,
    badgeText: null,
    deployed: true,
    url: tok.url,
  }));
}
