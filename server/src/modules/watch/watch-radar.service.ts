import { Injectable, Optional } from "@nestjs/common";
import type {
  ActiveWatchChain,
  WatchRadarBuyer,
  WatchRadarSignal,
  WatchRadarSignalList,
} from "../../../../packages/contracts/src/watch";
import { imageUrl } from "../../common/image-url";
import { PrismaService } from "../../prisma/prisma.service";
import { WatchDemandTracker } from "./watch-demand";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";

const MAX_SCAN_EVENTS = 1000;
const MAX_SIGNALS = 50;

interface RawBuyEvent {
  id: string;
  walletId: string;
  chain: string;
  txHash: string;
  blockTime: Date;
  fetchedAt: Date;
  tokenAddress: string;
  tokenSymbol: string | null;
  tokenName: string | null;
  imageUrl: string | null;
  amountUi: string | null;
  valueUsd: string | null;
  quoteTokenSymbol: string | null;
  quoteAmountUi: string | null;
  wallet: {
    id: string;
    address: string;
    label: string | null;
    avatarUrl: string | null;
    twitterUsername: string | null;
    twitterName: string | null;
  };
}

function cleanImage(value: string | null | undefined): string | null {
  const safe = imageUrl(value);
  if (!safe) return null;
  const host = new URL(safe).hostname.toLowerCase().replace(/\.$/, "");
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : safe;
}

function parsePositive(value: string | null | undefined): number {
  if (!value) return 0;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

function formatSum(value: number): string | null {
  if (!Number.isFinite(value) || value <= 0) return null;
  return Number(value.toFixed(6)).toString();
}

function normalizeTokenKey(chain: ActiveWatchChain, tokenAddress: string): string {
  return chain === "bsc" ? tokenAddress.toLowerCase() : tokenAddress;
}

function explorerTxUrl(chain: ActiveWatchChain, txHash: string): string {
  return chain === "solana"
    ? `https://solscan.io/tx/${txHash}`
    : `https://bscscan.com/tx/${txHash}`;
}

export function aggregateConvergenceBuys(
  chain: ActiveWatchChain,
  events: RawBuyEvent[],
  minWallets: number,
): WatchRadarSignal[] {
  const byToken = new Map<string, RawBuyEvent[]>();
  for (const ev of events) {
    const key = normalizeTokenKey(chain, ev.tokenAddress);
    const list = byToken.get(key);
    if (list) list.push(ev);
    else byToken.set(key, [ev]);
  }

  const signals: WatchRadarSignal[] = [];

  for (const [tokenKey, list] of byToken.entries()) {
    // Events are already ordered newest-first by blockTime.
    const byWallet = new Map<string, RawBuyEvent[]>();
    for (const ev of list) {
      const wList = byWallet.get(ev.walletId);
      if (wList) wList.push(ev);
      else byWallet.set(ev.walletId, [ev]);
    }
    if (byWallet.size < minWallets) continue;

    let tokenSymbol: string | null = null;
    let tokenName: string | null = null;
    let tokenImage: string | null = null;
    let quoteSymbol: string | null = null;
    let totalBuyUsd = 0;
    let totalQuote = 0;
    let firstMs = Infinity;
    let lastMs = 0;
    let latestFetchedMs = 0;

    for (const ev of list) {
      if (!tokenSymbol && ev.tokenSymbol) tokenSymbol = ev.tokenSymbol;
      if (!tokenName && ev.tokenName) tokenName = ev.tokenName;
      if (!tokenImage) tokenImage = cleanImage(ev.imageUrl);
      if (!quoteSymbol && ev.quoteTokenSymbol) quoteSymbol = ev.quoteTokenSymbol;
      totalBuyUsd += parsePositive(ev.valueUsd);
      if (!quoteSymbol || ev.quoteTokenSymbol === quoteSymbol) {
        totalQuote += parsePositive(ev.quoteAmountUi);
      }
      const bMs = ev.blockTime.getTime();
      if (bMs < firstMs) firstMs = bMs;
      if (bMs > lastMs) lastMs = bMs;
      const fMs = ev.fetchedAt.getTime();
      if (fMs > latestFetchedMs) latestFetchedMs = fMs;
    }

    const buyers: WatchRadarBuyer[] = [];
    for (const wEvents of byWallet.values()) {
      const latest = wEvents[0]!;
      let wUsd = 0;
      let wQuote = 0;
      let wAmount = 0;
      const wQuoteSym = wEvents.find((e) => e.quoteTokenSymbol)?.quoteTokenSymbol ?? null;
      for (const ev of wEvents) {
        wUsd += parsePositive(ev.valueUsd);
        if (!wQuoteSym || ev.quoteTokenSymbol === wQuoteSym) {
          wQuote += parsePositive(ev.quoteAmountUi);
        }
        wAmount += parsePositive(ev.amountUi);
      }
      buyers.push({
        walletId: latest.wallet.id,
        address: latest.wallet.address,
        label: latest.wallet.label,
        avatarUrl: cleanImage(latest.wallet.avatarUrl),
        twitterUsername: latest.wallet.twitterUsername ?? null,
        twitterName: latest.wallet.twitterName ?? null,
        buyCount: wEvents.length,
        totalUsd: formatSum(wUsd),
        totalQuoteAmountUi: formatSum(wQuote),
        quoteTokenSymbol: wQuoteSym,
        amountUi: formatSum(wAmount),
        lastBuyAt: latest.blockTime.toISOString(),
        txHash: latest.txHash,
        explorerUrl: explorerTxUrl(chain, latest.txHash),
      });
    }

    buyers.sort((a, b) => new Date(b.lastBuyAt).getTime() - new Date(a.lastBuyAt).getTime());

    signals.push({
      id: `${chain}:${tokenKey}`,
      chain,
      tokenAddress: list[0]!.tokenAddress,
      tokenSymbol,
      tokenName,
      imageUrl: tokenImage,
      buyerCount: buyers.length,
      buyTxCount: list.length,
      totalBuyUsd: formatSum(totalBuyUsd),
      totalQuoteAmountUi: formatSum(totalQuote),
      quoteTokenSymbol: quoteSymbol,
      firstBuyAt: new Date(firstMs).toISOString(),
      lastBuyAt: new Date(lastMs).toISOString(),
      latestFetchedAt: new Date(latestFetchedMs).toISOString(),
      spanSeconds: Math.max(0, Math.round((lastMs - firstMs) / 1000)),
      buyers,
    });
  }

  signals.sort((a, b) => {
    const timeDiff = new Date(b.lastBuyAt).getTime() - new Date(a.lastBuyAt).getTime();
    if (timeDiff !== 0) return timeDiff;
    return b.buyerCount - a.buyerCount;
  });

  return signals.slice(0, MAX_SIGNALS);
}

@Injectable()
export class WatchRadarService {
  constructor(
    private readonly db: PrismaService,
    private readonly rpc: WatchRpcProvider,
    @Optional() private readonly demand?: WatchDemandTracker,
  ) {}

  async listConvergenceBuys(
    chain: ActiveWatchChain,
    windowMinutes = 60,
    minWallets = 2,
  ): Promise<WatchRadarSignalList> {
    const configuration = this.rpc.configuration(chain);
    if (configuration) throw watchFailure(configuration);
    this.demand?.touch(chain);

    const trackedWalletCount = await this.db.watchedWallet.count({
      where: { chain },
    });
    const nowIso = new Date().toISOString();
    if (trackedWalletCount === 0) {
      return {
        chain,
        windowMinutes,
        minWallets,
        trackedWalletCount: 0,
        state: "NO_WALLETS",
        fetchedAt: nowIso,
        items: [],
      };
    }

    const since = new Date(Date.now() - windowMinutes * 60_000);
    const rows = await this.db.watchedWalletEvent.findMany({
      where: {
        chain,
        direction: "BUY",
        blockTime: { gte: since },
        NOT: [
          { tokenAddress: "native" },
          {
            tokenAddress: "native",
            tradeId: { not: null },
            quoteTokenAddress: { not: null },
          },
        ],
      },
      orderBy: [{ blockTime: "desc" }, { id: "desc" }],
      take: MAX_SCAN_EVENTS,
      include: {
        wallet: {
          select: {
            id: true,
            address: true,
            label: true,
            avatarUrl: true,
            twitterUsername: true,
            twitterName: true,
          },
        },
      },
    });

    const items = aggregateConvergenceBuys(chain, rows, minWallets);
    return {
      chain,
      windowMinutes,
      minWallets,
      trackedWalletCount,
      state: items.length > 0 ? "READY" : "EMPTY",
      fetchedAt: nowIso,
      items,
    };
  }
}
