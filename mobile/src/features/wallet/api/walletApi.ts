import type {
  AgentConfig,
  MarketChain,
  MarketNativePrices,
  WalletHoldings,
  WalletIdentity,
  WalletStatus,
} from '@snk/contracts';
import { http, WALLET_READ_TIMEOUT_MS } from '@/services/http';

export interface HealthResult {
  status: string;
  database: string;
  mode?: string;
}

export const walletApi = {
  health: () => http.get<HealthResult>('/health'),
  status: () => http.get<WalletStatus>('/wallet/status', { timeout: WALLET_READ_TIMEOUT_MS }),
  signin: () => http.post<WalletStatus>('/wallet/signin', {}, { timeout: WALLET_READ_TIMEOUT_MS }),
  signout: () => http.post<WalletStatus>('/wallet/signout', {}, { timeout: WALLET_READ_TIMEOUT_MS }),
  identity: (walletScope?: string) =>
    http.get<WalletIdentity>('/wallet/identity', {
      params: walletScope ? { walletScope } : undefined,
      timeout: WALLET_READ_TIMEOUT_MS,
    }),
  holdings: (chain?: MarketChain) =>
    http.get<WalletHoldings>('/wallet/holdings', {
      ...(chain ? { params: { chain } } : {}),
      timeout: WALLET_READ_TIMEOUT_MS,
    }),
  nativePrices: () =>
    http.get<MarketNativePrices>('/market/native-prices', { timeout: WALLET_READ_TIMEOUT_MS }),
  agentConfig: () => http.get<AgentConfig>('/agent/config', { timeout: WALLET_READ_TIMEOUT_MS }),
};
