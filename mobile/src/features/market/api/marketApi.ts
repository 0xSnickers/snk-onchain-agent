import type {
  AgentLaunchMarket,
  CandleResolution,
  KlineSource,
  MarketChain,
  MarketKline,
  MarketKlineMarks,
  MarketQuote,
  MarketQuoteRequest,
  MarketResult,
  MarketSwapRequest,
  MarketSwapResult,
  MarketToken,
  MarketTokenPositions,
  MemeMarket,
} from '@snk/contracts';
import { env } from '@/config/env';
import { http } from '@/services/http';

export function buildKlineAvatarProxyUrl(rawUrl: string | null | undefined): string | undefined {
  if (!rawUrl || !/^https:\/\//i.test(rawUrl)) return undefined;
  const base = env.apiBaseUrl.replace(/\/+$/, '');
  return `${base}/market/kline/avatar?url=${encodeURIComponent(rawUrl)}`;
}

const inflightKline = new Map<string, Promise<MarketKline>>();

export const marketApi = {
  trendingTokens: (chain: MarketChain) =>
    http.get<MemeMarket>('/market/tokens', { params: { chain } }),
  searchPairs: (q: string, chain: MarketChain) =>
    http.get<MarketResult>('/market/pairs', { params: { q, chain } }),
  agentLaunches: () =>
    http.get<AgentLaunchMarket>('/market/agent-launches', { params: { chain: 'bsc' } }),
  kline: (
    chain: MarketChain,
    address: string,
    resolution: CandleResolution = '15m',
    range?: { from?: number; to?: number; source?: KlineSource },
  ) => {
    const params: Record<string, string | number> = { chain, address, resolution };
    if (range?.from !== undefined) params.from = Math.floor(range.from);
    if (range?.to !== undefined) params.to = Math.floor(range.to);
    if (range?.source) params.source = range.source;
    const dedupKey = `${chain}:${address}:${resolution}:${params.from ?? ''}:${params.to ?? ''}:${params.source ?? ''}`;
    const existing = inflightKline.get(dedupKey);
    if (existing) return existing;
    const req = http.get<MarketKline>('/market/kline', { params }).finally(() => {
      if (inflightKline.get(dedupKey) === req) inflightKline.delete(dedupKey);
    });
    inflightKline.set(dedupKey, req);
    return req;
  },
  klineMarks: (
    chain: MarketChain,
    address: string,
    range?: { from?: number; to?: number },
  ) => {
    const params: Record<string, string | number> = { chain, address };
    if (range?.from !== undefined) params.from = Math.floor(range.from);
    if (range?.to !== undefined) params.to = Math.floor(range.to);
    return http.get<MarketKlineMarks>('/market/kline/marks', { params });
  },
  klinePositions: (chain: MarketChain, address: string, priceUsd?: string | null) => {
    const params: Record<string, string> = { chain, address };
    const n = priceUsd ? Number(priceUsd) : NaN;
    if (Number.isFinite(n) && n > 0) params.priceUsd = String(n);
    return http.get<MarketTokenPositions>('/market/kline/positions', { params });
  },
  resolveToken: (chain: MarketChain, address: string) =>
    http.get<MarketToken>('/market/token', { params: { chain, address } }),
  quoteSwap: (payload: MarketQuoteRequest) =>
    http.post<MarketQuote>('/market/quote', payload),
  submitSwap: (payload: MarketSwapRequest) =>
    http.post<MarketSwapResult>('/market/swap', payload),
};
