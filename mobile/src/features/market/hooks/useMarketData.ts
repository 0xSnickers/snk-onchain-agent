import { useMutation, useQuery } from '@tanstack/react-query';
import type { MarketChain, MarketQuoteRequest, MarketSwapRequest } from '@snk/contracts';
import { marketApi } from '../api/marketApi';

export const marketKeys = {
  all: ['market'] as const,
  tokens: (chain: MarketChain) => [...marketKeys.all, 'tokens', chain] as const,
  pairs: (q: string, chain: MarketChain) => [...marketKeys.all, 'pairs', chain, q] as const,
  launches: () => [...marketKeys.all, 'agent-launches', 'bsc'] as const,
  token: (chain: MarketChain, address: string) =>
    [...marketKeys.all, 'token', chain, address] as const,
  positions: (chain: MarketChain, address: string) =>
    [...marketKeys.all, 'positions', chain, address] as const,
  quote: (req: MarketQuoteRequest) =>
    [
      ...marketKeys.all,
      'quote',
      req.chain,
      req.tokenAddress,
      req.payAsset,
      req.amount,
      req.slippage ?? '',
    ] as const,
};

export function useTrendingTokensQuery(chain: MarketChain, enabled = true) {
  return useQuery({
    queryKey: marketKeys.tokens(chain),
    queryFn: () => marketApi.trendingTokens(chain),
    enabled,
    staleTime: 30_000,
    retry: false,
  });
}

export function useMarketSearchQuery(query: string, chain: MarketChain) {
  const trimmed = query.trim();
  return useQuery({
    queryKey: marketKeys.pairs(trimmed, chain),
    queryFn: () => marketApi.searchPairs(trimmed, chain),
    enabled: trimmed.length >= 1,
    staleTime: 30_000,
    retry: false,
  });
}

export function useAgentLaunchesQuery(enabled = true) {
  return useQuery({
    queryKey: marketKeys.launches(),
    queryFn: () => marketApi.agentLaunches(),
    enabled,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  });
}

export function useMarketTokenQuery(chain: MarketChain, address: string, enabled = true) {
  const trimmed = address.trim();
  return useQuery({
    queryKey: marketKeys.token(chain, trimmed),
    queryFn: () => marketApi.resolveToken(chain, trimmed),
    enabled: enabled && trimmed.length > 0,
    staleTime: 60_000,
    retry: false,
  });
}

export function useMarketQuoteQuery(request: MarketQuoteRequest | null, enabled = true) {
  return useQuery({
    queryKey: request ? marketKeys.quote(request) : ([...marketKeys.all, 'quote', 'idle'] as const),
    queryFn: () => marketApi.quoteSwap(request!),
    enabled: enabled && request != null,
    staleTime: 10_000,
    gcTime: 15_000,
    retry: false,
  });
}

export function useMarketTokenPositionsQuery(
  chain: MarketChain,
  address: string,
  enabled = true,
) {
  const trimmed = address.trim();
  return useQuery({
    queryKey: marketKeys.positions(chain, trimmed),
    queryFn: () => marketApi.klinePositions(chain, trimmed),
    enabled: enabled && trimmed.length > 0,
    staleTime: 15_000,
    retry: false,
  });
}

export function useMarketSwapMutation() {
  return useMutation({
    mutationFn: (payload: MarketSwapRequest) => marketApi.submitSwap(payload),
  });
}
