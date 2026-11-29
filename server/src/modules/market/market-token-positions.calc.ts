import { imageUrl } from "../../common/image-url";

export type MarketChain = "bsc" | "solana";

export interface TrackedTokenPosition {
  walletId: string;
  address: string;
  label: string | null;
  avatarUrl: string | null;
  twitterUsername: string | null;
  status: "HOLDING" | "CLOSED";
  balanceSource: "ONCHAIN_RPC" | "LEDGER_ESTIMATE";
  holdingTokens: string;
  holdingUsd: number | null;
  buyCount: number;
  sellCount: number;
  boughtTokens: string;
  soldTokens: string;
  totalBuyUsd: number;
  totalSellUsd: number;
  avgBuyPriceUsd: number | null;
  pnlUsd: number | null;
  pnlPercent: number | null;
  lastTradeAt: string | null;
}

export interface MarketTokenPositions {
  chain: MarketChain;
  address: string;
  currentPriceUsd: number | null;
  trackedWalletCount: number;
  holdingWalletCount: number;
  tradedWalletCount: number;
  totalHoldingUsd: number | null;
  totalBuyUsd: number;
  totalSellUsd: number;
  totalPnlUsd: number | null;
  totalPnlPercent: number | null;
  fetchedAt: string;
  items: TrackedTokenPosition[];
}

export interface TradeRowLike {
  walletId: string;
  direction: string;
  amountUi: string | null;
  tradeAmountUi: string | null;
  valueUsd: string | null;
  blockTime: Date;
}

export interface WalletRowLike {
  id: string;
  address: string;
  label: string | null;
  avatarUrl: string | null;
  twitterUsername: string | null;
}

const DUST_TOKEN_THRESHOLD = 1e-6;
const DUST_USD_THRESHOLD = 0.01;

function safeAvatar(value: string | null | undefined): string | null {
  const safe = imageUrl(value);
  if (!safe) return null;
  const host = new URL(safe).hostname.toLowerCase().replace(/\.$/, "");
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : safe;
}

function posNum(raw: string | null | undefined): number {
  if (!raw) return 0;
  const n = Math.abs(Number(raw));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function fmtTokenNum(val: number): string {
  if (!Number.isFinite(val) || val <= DUST_TOKEN_THRESHOLD) return "0";
  if (val >= 1) return Number(val.toFixed(4)).toString();
  return Number(val.toFixed(8)).toString();
}

export function buildTrackedPositions(
  wallets: WalletRowLike[],
  trades: TradeRowLike[],
  onchainBalances: Map<string, number>,
  currentPriceUsd: number | null,
): Omit<MarketTokenPositions, "chain" | "address" | "fetchedAt"> {
  const tradesByWallet = new Map<string, TradeRowLike[]>();
  for (const t of trades) {
    const list = tradesByWallet.get(t.walletId);
    if (list) list.push(t);
    else tradesByWallet.set(t.walletId, [t]);
  }

  const items: TrackedTokenPosition[] = [];
  let totalHoldingUsdSum = 0;
  let hasAnyHoldingUsd = false;
  let totalBuyUsdSum = 0;
  let totalSellUsdSum = 0;
  let pnlHoldingUsdSum = 0;
  let pnlSellUsdSum = 0;
  let pnlBuyUsdSum = 0;

  for (const wallet of wallets) {
    const wTrades = tradesByWallet.get(wallet.id) ?? [];
    let buyCount = 0;
    let sellCount = 0;
    let boughtTokens = 0;
    let soldTokens = 0;
    let totalBuyUsd = 0;
    let totalSellUsd = 0;
    let lastTradeMs = 0;

    for (const ev of wTrades) {
      const qty = posNum(ev.tradeAmountUi ?? ev.amountUi);
      const usdVal = posNum(ev.valueUsd);
      if (ev.direction === "BUY") {
        buyCount += 1;
        boughtTokens += qty;
        totalBuyUsd += usdVal;
      } else if (ev.direction === "SELL") {
        sellCount += 1;
        soldTokens += qty;
        totalSellUsd += usdVal;
      }
      const ms = ev.blockTime.getTime();
      if (ms > lastTradeMs) lastTradeMs = ms;
    }

    const hasOnchain = onchainBalances.has(wallet.id);
    const rawHolding = hasOnchain
      ? onchainBalances.get(wallet.id)!
      : Math.max(0, boughtTokens - soldTokens);
    const isDust =
      rawHolding <= DUST_TOKEN_THRESHOLD ||
      (currentPriceUsd !== null && rawHolding * currentPriceUsd < DUST_USD_THRESHOLD);
    const holdingTokensNum = isDust ? 0 : rawHolding;

    if (holdingTokensNum === 0 && buyCount === 0 && sellCount === 0) continue;

    const holdingUsd =
      currentPriceUsd !== null ? holdingTokensNum * currentPriceUsd : null;
    const avgBuyPriceUsd =
      boughtTokens > 0 && totalBuyUsd > 0 ? totalBuyUsd / boughtTokens : null;

    let pnlUsd: number | null = null;
    let pnlPercent: number | null = null;
    if (totalBuyUsd > 0 && (holdingTokensNum === 0 || holdingUsd !== null)) {
      const currentVal = holdingTokensNum === 0 ? 0 : (holdingUsd ?? 0);
      pnlUsd = totalSellUsd + currentVal - totalBuyUsd;
      pnlPercent = (pnlUsd / totalBuyUsd) * 100;
      pnlHoldingUsdSum += currentVal;
      pnlSellUsdSum += totalSellUsd;
      pnlBuyUsdSum += totalBuyUsd;
    }

    if (holdingUsd !== null) {
      totalHoldingUsdSum += holdingUsd;
      hasAnyHoldingUsd = true;
    }
    totalBuyUsdSum += totalBuyUsd;
    totalSellUsdSum += totalSellUsd;

    items.push({
      walletId: wallet.id,
      address: wallet.address,
      label: wallet.label,
      avatarUrl: safeAvatar(wallet.avatarUrl),
      twitterUsername: wallet.twitterUsername,
      status: holdingTokensNum > 0 ? "HOLDING" : "CLOSED",
      balanceSource: hasOnchain ? "ONCHAIN_RPC" : "LEDGER_ESTIMATE",
      holdingTokens: fmtTokenNum(holdingTokensNum),
      holdingUsd,
      buyCount,
      sellCount,
      boughtTokens: fmtTokenNum(boughtTokens),
      soldTokens: fmtTokenNum(soldTokens),
      totalBuyUsd,
      totalSellUsd,
      avgBuyPriceUsd,
      pnlUsd,
      pnlPercent,
      lastTradeAt: lastTradeMs > 0 ? new Date(lastTradeMs).toISOString() : null,
    });
  }

  items.sort((a, b) => {
    if (a.status !== b.status) return a.status === "HOLDING" ? -1 : 1;
    if (a.status === "HOLDING") {
      const diff = (b.holdingUsd ?? 0) - (a.holdingUsd ?? 0);
      if (diff !== 0) return diff;
    }
    const ta = a.lastTradeAt ? Date.parse(a.lastTradeAt) : 0;
    const tb = b.lastTradeAt ? Date.parse(b.lastTradeAt) : 0;
    return tb - ta;
  });

  const holdingWalletCount = items.filter((i) => i.status === "HOLDING").length;
  const totalPnlUsd =
    pnlBuyUsdSum > 0 ? pnlSellUsdSum + pnlHoldingUsdSum - pnlBuyUsdSum : null;
  const totalPnlPercent =
    totalPnlUsd !== null && pnlBuyUsdSum > 0
      ? (totalPnlUsd / pnlBuyUsdSum) * 100
      : null;

  return {
    currentPriceUsd,
    trackedWalletCount: wallets.length,
    holdingWalletCount,
    tradedWalletCount: items.length,
    totalHoldingUsd: hasAnyHoldingUsd ? totalHoldingUsdSum : null,
    totalBuyUsd: totalBuyUsdSum,
    totalSellUsd: totalSellUsdSum,
    totalPnlUsd,
    totalPnlPercent,
    items,
  };
}
