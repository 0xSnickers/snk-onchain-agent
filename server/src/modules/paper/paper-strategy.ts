import type {
  PaperEntrySource,
  PaperExitReason,
  PaperStrategyConfig,
  PaperStrategyMode,
} from "../../../../packages/contracts/src/paper";
import type { ScannerSignalItem } from "../../../../packages/contracts/src/scanner";
import type { WatchRadarSignal } from "../../../../packages/contracts/src/watch";
import { MIN_ORDER_USD, normalizePaperAddress } from "./paper.types";

export interface EntryCandidate {
  tokenAddress: string;
  tokenAddressNormalized: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  entrySource: PaperEntrySource;
  signalId: string | null;
  priceUsd: number;
  liquidityUsd: number | null;
  scannerMaxPositionUsd: number | null;
  sizeMultiplier: number;
  priorityScore: number;
  reason: string;
}

export interface ExitDecision {
  action: "NONE" | "PARTIAL_50" | "CLOSE_ALL";
  reason: PaperExitReason | null;
}

export interface PositionExitInput {
  entryPriceUsd: number;
  currentPriceUsd: number;
  peakPriceUsd: number;
  partialExitTaken: boolean;
  openedAt: Date;
  scannerState: string | null;
  smartWalletBuys1h: number;
  smartWalletSells1h: number;
  smartWalletNetUsd1h: number;
  config: PaperStrategyConfig;
  now: Date;
}

export function evaluatePositionExit(input: PositionExitInput): ExitDecision {
  const {
    entryPriceUsd,
    currentPriceUsd,
    peakPriceUsd,
    partialExitTaken,
    openedAt,
    scannerState,
    smartWalletBuys1h,
    smartWalletSells1h,
    smartWalletNetUsd1h,
    config,
    now,
  } = input;

  if (entryPriceUsd <= 0 || currentPriceUsd <= 0) {
    return { action: "NONE", reason: null };
  }

  const pnlPct = ((currentPriceUsd - entryPriceUsd) / entryPriceUsd) * 100;
  const peakGainPct = ((peakPriceUsd - entryPriceUsd) / entryPriceUsd) * 100;
  const drawdownFromPeakPct =
    peakPriceUsd > 0 ? ((peakPriceUsd - currentPriceUsd) / peakPriceUsd) * 100 : 0;

  // 1. Hard stop-loss
  if (pnlPct <= -config.stopLossPct) {
    return { action: "CLOSE_ALL", reason: "STOP_LOSS" };
  }

  // 2. Scanner hard invalidation
  if (scannerState === "INVALIDATED" || scannerState === "BLOCKED_GATE") {
    return { action: "CLOSE_ALL", reason: "SCANNER_INVALIDATED" };
  }

  // 3. Smart money net sell-off exit
  if (
    smartWalletSells1h > smartWalletBuys1h &&
    smartWalletNetUsd1h <= -300
  ) {
    return { action: "CLOSE_ALL", reason: "SMART_MONEY_EXIT" };
  }

  // 4. Take-profit partial exit (TP1: sell 50%)
  if (!partialExitTaken && pnlPct >= config.takeProfitPct) {
    return { action: "PARTIAL_50", reason: "TAKE_PROFIT_PARTIAL" };
  }

  // 5. Trailing stop after TP1 or >= 25% peak gain
  if (
    (partialExitTaken || peakGainPct >= 25) &&
    drawdownFromPeakPct >= config.trailingStopPct
  ) {
    return { action: "CLOSE_ALL", reason: "TRAILING_STOP" };
  }

  // 6. Time-stop (stale position failing to expand +10%)
  const holdMs = now.getTime() - openedAt.getTime();
  if (holdMs >= config.maxHoldHours * 3_600_000 && peakGainPct < 10) {
    return { action: "CLOSE_ALL", reason: "TIME_STOP" };
  }

  return { action: "NONE", reason: null };
}

export function selectEntryCandidates(input: {
  chain: "bsc" | "solana";
  mode: PaperStrategyMode;
  config: PaperStrategyConfig;
  scannerSignals: ScannerSignalItem[];
  radarSignals: WatchRadarSignal[];
  openTokenSet: Set<string>;
  cooldownTokenSet: Set<string>;
  radarPriceLookup?: Map<string, { priceUsd: number; liquidityUsd: number | null }>;
}): EntryCandidate[] {
  const {
    chain,
    mode,
    config,
    scannerSignals,
    radarSignals,
    openTokenSet,
    cooldownTokenSet,
    radarPriceLookup,
  } = input;

  const scannerByNorm = new Map<string, ScannerSignalItem>();
  for (const sig of scannerSignals) {
    scannerByNorm.set(normalizePaperAddress(chain, sig.tokenAddress), sig);
  }

  const radarByNorm = new Map<string, WatchRadarSignal>();
  for (const rs of radarSignals) {
    if (rs.buyerCount < config.minRadarWallets) continue;
    radarByNorm.set(normalizePaperAddress(chain, rs.tokenAddress), rs);
  }

  const allKeys = new Set<string>([
    ...scannerByNorm.keys(),
    ...radarByNorm.keys(),
  ]);
  const candidates: EntryCandidate[] = [];

  for (const norm of allKeys) {
    if (openTokenSet.has(norm) || cooldownTokenSet.has(norm)) continue;

    const sig = scannerByNorm.get(norm);
    const rad = radarByNorm.get(norm);

    const isScannerRecommended =
      sig?.state === "ACTIVE_PLATINUM" || sig?.state === "ACTIVE_SILVER";
    const isScannerSafeCandidate =
      sig !== undefined &&
      sig.state !== "BLOCKED_GATE" &&
      sig.state !== "INVALIDATED" &&
      (isScannerRecommended ||
        (sig.state === "CANDIDATE" && sig.compositeScore >= 70));
    const isScannerBlocked =
      sig?.state === "BLOCKED_GATE" || sig?.state === "INVALIDATED";

    const quoteFallback = radarPriceLookup?.get(norm);
    const priceUsd = sig?.priceUsd ?? quoteFallback?.priceUsd ?? null;
    const liquidityUsd = sig?.liquidityUsd ?? quoteFallback?.liquidityUsd ?? null;

    if (priceUsd === null || priceUsd <= 0) continue;
    if (liquidityUsd !== null && liquidityUsd < 10_000) continue;

    if (mode === "FUSION") {
      if (!isScannerSafeCandidate || !rad) continue;
      candidates.push({
        tokenAddress: sig.tokenAddress,
        tokenAddressNormalized: norm,
        symbol: sig.symbol || rad.tokenSymbol || norm.slice(0, 8),
        name: sig.name || rad.tokenName || "",
        imageUrl: sig.imageUrl ?? rad.imageUrl ?? null,
        entrySource: "FUSION",
        signalId: sig.id,
        priceUsd,
        liquidityUsd,
        scannerMaxPositionUsd: sig.maxPositionUsd,
        sizeMultiplier: 1,
        priorityScore: sig.compositeScore + rad.buyerCount * 10,
        reason: `双引擎共振：扫链(${sig.compositeScore}分) + 雷达(${rad.buyerCount}聪明钱买入)`,
      });
    } else if (mode === "SCANNER_ONLY") {
      if (!isScannerRecommended || !sig) continue;
      const isFusion = Boolean(rad);
      candidates.push({
        tokenAddress: sig.tokenAddress,
        tokenAddressNormalized: norm,
        symbol: sig.symbol || norm.slice(0, 8),
        name: sig.name || "",
        imageUrl: sig.imageUrl,
        entrySource: isFusion ? "FUSION" : "SCANNER",
        signalId: sig.id,
        priceUsd,
        liquidityUsd,
        scannerMaxPositionUsd: sig.maxPositionUsd,
        sizeMultiplier: isFusion ? config.fusionBoostMultiplier : 1,
        priorityScore: sig.compositeScore + (rad ? rad.buyerCount * 8 : 0),
        reason: isFusion
          ? `扫链推荐 + 雷达加权(${rad!.buyerCount}聪明钱)`
          : `扫链推荐命中(${sig.compositeScore}分 / P${sig.crossSectionalPercentile})`,
      });
    } else if (mode === "RADAR_FIRST") {
      if (!rad || isScannerBlocked) continue;
      const isFusion = Boolean(isScannerRecommended && sig);
      candidates.push({
        tokenAddress: sig?.tokenAddress ?? rad.tokenAddress,
        tokenAddressNormalized: norm,
        symbol: sig?.symbol || rad.tokenSymbol || norm.slice(0, 8),
        name: sig?.name || rad.tokenName || "",
        imageUrl: sig?.imageUrl ?? rad.imageUrl ?? null,
        entrySource: isFusion ? "FUSION" : "RADAR",
        signalId: sig?.id ?? null,
        priceUsd,
        liquidityUsd,
        scannerMaxPositionUsd: sig?.maxPositionUsd ?? null,
        sizeMultiplier: isFusion ? 1.2 : 0.8,
        priorityScore: rad.buyerCount * 20 + (sig?.compositeScore ?? 50),
        reason: isFusion
          ? `雷达先行(${rad.buyerCount}聪明钱) + 扫链推荐确认`
          : `雷达聪明钱共振(${rad.buyerCount}钱包买入) + 安全安检通过`,
      });
    }
  }

  return candidates.sort((a, b) => b.priorityScore - a.priorityScore);
}

export function computeOrderBudgetUsd(input: {
  cashUsd: number;
  config: PaperStrategyConfig;
  scannerMaxPositionUsd: number | null;
  sizeMultiplier: number;
}): number {
  const { cashUsd, config, scannerMaxPositionUsd, sizeMultiplier } = input;
  if (cashUsd < MIN_ORDER_USD) return 0;
  const pctBudget = cashUsd * config.maxPositionPct * sizeMultiplier;
  const capCandidates = [config.maxPositionUsd, pctBudget, cashUsd - 1];
  if (scannerMaxPositionUsd !== null && scannerMaxPositionUsd > 0) {
    capCandidates.push(scannerMaxPositionUsd);
  }
  const budget = Math.floor(Math.min(...capCandidates) * 100) / 100;
  return budget >= MIN_ORDER_USD ? budget : 0;
}

export function isDailyLossBreached(input: {
  initialBalanceUsd: number;
  dailyRealizedPnlUsd: number;
  unrealizedPnlUsd: number;
  dailyLossLimitPct: number;
}): boolean {
  if (input.initialBalanceUsd <= 0) return false;
  const dailyNet = input.dailyRealizedPnlUsd + Math.min(0, input.unrealizedPnlUsd);
  const lossPct = (-dailyNet / input.initialBalanceUsd) * 100;
  return lossPct >= input.dailyLossLimitPct;
}
