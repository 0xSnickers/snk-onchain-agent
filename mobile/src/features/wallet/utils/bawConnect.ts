import type { WalletStatus } from '@snk/contracts';

const APP_UNI_QR_PATH = /^\/uni-qr\/[a-zA-Z0-9_-]{1,160}$/;
const SENSITIVE_QUERY_KEY = /session|token|client|secret|key/i;
const UNIX_MS_DECIMAL = /^\d{10,16}$/;

export type EffectiveConnectState =
  | 'CONNECTED'
  | 'WAITING'
  | 'VERIFIED'
  | 'EXPIRED'
  | 'FAILED'
  | 'CREATING'
  | 'UNCONNECTED';

/**
 * Only allow HTTPS official Binance Agentic Wallet QR URLs without credentials,
 * non-default ports, fragments, or sensitive query keys. Returns true while
 * keeping the caller's original raw string completely untouched.
 */
export function isOfficialBinanceLoginUrl(raw: string | null | undefined): raw is string {
  if (!raw || typeof raw !== 'string' || raw !== raw.trim()) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password || url.port || url.hash) return false;
  for (const key of url.searchParams.keys()) {
    if (SENSITIVE_QUERY_KEY.test(key)) return false;
  }
  const isAppUniQr = url.hostname === 'app.binance.com' && APP_UNI_QR_PATH.test(url.pathname);
  const isWeb3AgentLogin =
    url.hostname === 'web3.binance.com' && url.pathname === '/en/agent-login';
  return isAppUniQr || isWeb3AgentLogin;
}

export function parseExpireAtMs(expireAt: string | null | undefined): number | null {
  if (!expireAt || typeof expireAt !== 'string' || !UNIX_MS_DECIMAL.test(expireAt.trim())) {
    return null;
  }
  const ms = Number(expireAt.trim());
  return Number.isSafeInteger(ms) && ms > 0 ? ms : null;
}

export function formatCountdown(expireAtMs: number | null, now = Date.now()): string | null {
  if (expireAtMs === null) return null;
  const remainingSec = Math.max(0, Math.ceil((expireAtMs - now) / 1000));
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function shouldPollWalletStatus(data?: WalletStatus | null, now = Date.now()): boolean {
  if (!data) return false;
  if (data.status === 'CONNECTED') return false;
  const loginState = data.login?.state;
  if (loginState === 'EXPIRED' || loginState === 'FAILED') return false;
  if (data.status === 'AUTHORIZING' || loginState === 'WAITING' || data.status === 'CREATING') {
    const exp = parseExpireAtMs(data.login?.expireAt);
    if (exp !== null && exp <= now) return false;
    return true;
  }
  return false;
}

export function resolveEffectiveConnectState(
  data?: WalletStatus | null,
  now = Date.now(),
): EffectiveConnectState {
  if (!data) return 'UNCONNECTED';
  if (data.status === 'CONNECTED') return 'CONNECTED';
  const login = data.login;
  if (login?.state === 'EXPIRED') return 'EXPIRED';
  if (login?.state === 'FAILED') return 'FAILED';
  if (login?.state === 'WAITING') {
    const exp = parseExpireAtMs(login.expireAt);
    if (exp !== null && exp <= now) return 'EXPIRED';
    return 'WAITING';
  }
  if (login?.state === 'VERIFIED') return 'VERIFIED';
  if (data.status === 'AUTHORIZING') return 'WAITING';
  if (data.status === 'CREATING') return 'CREATING';
  return 'UNCONNECTED';
}

export function chainBadgeForId(binanceChainId: string): 'bsc' | 'solana' | null {
  if (binanceChainId === '56') return 'bsc';
  if (binanceChainId === 'CT_501') return 'solana';
  return null;
}
