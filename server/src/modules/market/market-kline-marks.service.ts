import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { PrismaService } from "../../prisma/prisma.service";
import { GmgnProvider } from "./gmgn.provider";
import { validMarketAddress } from "./market.dto";

type MarketChain = "bsc" | "solana";
type KlineMarkKind = "KOL_BUY" | "KOL_SELL" | "MIGRATED";

export interface KlineMark {
  id: string;
  time: number;
  kind: KlineMarkKind;
  source: "WATCH_LEDGER" | "GMGN_TOKEN_INFO";
  wallet?: {
    id: string;
    address: string;
    label: string | null;
    avatarUrl: string | null;
    twitterUsername: string | null;
  };
  amountUi?: string | null;
  valueUsd?: string | null;
  quoteAmountUi?: string | null;
  quoteTokenSymbol?: string | null;
  txHash?: string | null;
  explorerUrl?: string | null;
  migratedPool?: string | null;
  launchpadPlatform?: string | null;
  migrationMarketCapUsd?: number | null;
}

export interface MarketTokenOverview {
  symbol: string | null;
  name: string | null;
  imageUrl: string | null;
  platform: string | null;
  priceUsd: string | null;
  change1hPercent: number | null;
  volume1hUsd: number | null;
  liquidityUsd: number | null;
  marketCapUsd: number | null;
  holders: number | null;
  url: string;
}

export interface MarketKlineMarks {
  chain: MarketChain;
  address: string;
  fetchedAt: string;
  marks: KlineMark[];
  tokenOverview?: MarketTokenOverview | null;
}

const ALLOWED_AVATAR_HOSTS = new Set([
  "unavatar.io",
  "unavatar.vercel.app",
  "pbs.twimg.com",
  "abs.twimg.com",
]);
const AVATAR_MAX_BYTES = 512 * 1024;
const AVATAR_CACHE_TTL_MS = 30 * 60 * 1000;
const MIGRATION_CACHE_TTL_MS = 5 * 60 * 1000;

interface CachedAvatar {
  contentType: string;
  body: Buffer;
  expires: number;
}

interface CachedMigration {
  value: Awaited<ReturnType<GmgnProvider["tokenMigration"]>>;
  expires: number;
}

export function isAllowedAvatarProxyUrl(raw: string): URL | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    if (!ALLOWED_AVATAR_HOSTS.has(host)) return null;
    return parsed;
  } catch {
    return null;
  }
}

@Injectable()
export class MarketKlineMarksService {
  private migrationCache = new Map<string, CachedMigration>();
  private avatarCache = new Map<string, CachedAvatar>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly gmgn: GmgnProvider,
  ) {}

  async getMarks(
    chain: MarketChain,
    address: string,
    fromRaw?: string,
    toRaw?: string,
  ): Promise<MarketKlineMarks> {
    if (!validMarketAddress(chain, address)) {
      throw new AppError(
        "INVALID_MARKET_ADDRESS",
        "Token address does not match the selected chain",
        400,
      );
    }
    const from = fromRaw ? Number(fromRaw) : undefined;
    const to = toRaw ? Number(toRaw) : undefined;
    if (
      (from !== undefined && !Number.isSafeInteger(from)) ||
      (to !== undefined && !Number.isSafeInteger(to)) ||
      (from !== undefined && to !== undefined && from >= to)
    ) {
      throw new AppError(
        "INVALID_KLINE_RANGE",
        "from timestamp must be earlier than to timestamp",
        400,
      );
    }

    const [events, migration] = await Promise.all([
      this.queryWatchedKolTrades(chain, address, from, to),
      this.getCachedMigration(chain, address),
    ]);

    const marks: KlineMark[] = events.map((ev) => ({
      id: ev.id,
      time: Math.floor(ev.blockTime.getTime() / 1000),
      kind: ev.direction === "SELL" ? "KOL_SELL" : "KOL_BUY",
      source: "WATCH_LEDGER",
      wallet: {
        id: ev.wallet.id,
        address: ev.wallet.address,
        label: ev.wallet.label,
        avatarUrl: ev.wallet.avatarUrl,
        twitterUsername: ev.wallet.twitterUsername,
      },
      amountUi: ev.tradeAmountUi ?? ev.amountUi,
      valueUsd: ev.valueUsd,
      quoteAmountUi: ev.quoteAmountUi,
      quoteTokenSymbol: ev.quoteTokenSymbol,
      txHash: ev.txHash,
      explorerUrl:
        chain === "solana"
          ? `https://solscan.io/tx/${ev.txHash}`
          : `https://bscscan.com/tx/${ev.txHash}`,
    }));

    if (
      migration?.migratedAt &&
      (from === undefined || migration.migratedAt >= from) &&
      (to === undefined || migration.migratedAt <= to)
    ) {
      marks.push({
        id: `migrated:${chain}:${address}:${migration.migratedAt}`,
        time: migration.migratedAt,
        kind: "MIGRATED",
        source: "GMGN_TOKEN_INFO",
        migratedPool: migration.migratedPool,
        launchpadPlatform: migration.launchpadPlatform,
        migrationMarketCapUsd: migration.migrationMarketCapUsd,
      });
    }

    marks.sort((a, b) => a.time - b.time);

    return {
      chain,
      address,
      fetchedAt: new Date().toISOString(),
      marks,
      tokenOverview: migration?.overview ?? null,
    };
  }

  async proxyAvatar(rawUrl: string): Promise<{ contentType: string; body: Buffer }> {
    const parsed = isAllowedAvatarProxyUrl(rawUrl);
    if (!parsed) {
      throw new AppError(
        "INVALID_AVATAR_URL",
        "Avatar URL is not in the allowlist",
        400,
      );
    }
    const key = parsed.toString();
    const cached = this.avatarCache.get(key);
    if (cached && cached.expires > Date.now()) {
      return { contentType: cached.contentType, body: cached.body };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(key, {
        signal: controller.signal,
        headers: { Accept: "image/*" },
      });
      if (!response.ok) {
        throw new AppError("AVATAR_UNAVAILABLE", "Avatar fetch failed", 502);
      }
      const contentType = response.headers.get("content-type") || "";
      if (!contentType.toLowerCase().startsWith("image/")) {
        throw new AppError("AVATAR_INVALID", "Upstream did not return an image", 502);
      }
      const buf = Buffer.from(await response.arrayBuffer());
      if (buf.length === 0 || buf.length > AVATAR_MAX_BYTES) {
        throw new AppError("AVATAR_TOO_LARGE", "Avatar exceeds size limit", 502);
      }
      if (this.avatarCache.size >= 80) {
        this.avatarCache.delete(this.avatarCache.keys().next().value!);
      }
      this.avatarCache.set(key, {
        contentType,
        body: buf,
        expires: Date.now() + AVATAR_CACHE_TTL_MS,
      });
      return { contentType, body: buf };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("AVATAR_UNAVAILABLE", "Avatar fetch timed out", 502);
    } finally {
      clearTimeout(timer);
    }
  }

  private queryWatchedKolTrades(
    chain: MarketChain,
    address: string,
    from?: number,
    to?: number,
  ) {
    const timeFilter =
      from !== undefined || to !== undefined
        ? {
            blockTime: {
              ...(from !== undefined ? { gte: new Date(from * 1000) } : {}),
              ...(to !== undefined ? { lte: new Date(to * 1000) } : {}),
            },
          }
        : {};
    const tokenFilter =
      chain === "bsc"
        ? { tokenAddress: { equals: address, mode: "insensitive" as const } }
        : { tokenAddress: address };

    return this.prisma.watchedWalletEvent.findMany({
      where: {
        chain,
        ...tokenFilter,
        direction: { in: ["BUY", "SELL"] },
        NOT: {
          tokenAddress: "native",
          tradeId: { not: null },
          quoteTokenAddress: { not: null },
        },
        ...timeFilter,
      },
      include: {
        wallet: {
          select: {
            id: true,
            address: true,
            label: true,
            avatarUrl: true,
            twitterUsername: true,
          },
        },
      },
      orderBy: { blockTime: "desc" },
      take: 300,
    });
  }

  private async getCachedMigration(chain: MarketChain, address: string) {
    const key = `${chain}:${chain === "bsc" ? address.toLowerCase() : address}`;
    const cached = this.migrationCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    const value = await this.gmgn.tokenMigration(chain, address);
    if (this.migrationCache.size >= 200) {
      this.migrationCache.delete(this.migrationCache.keys().next().value!);
    }
    this.migrationCache.set(key, {
      value,
      expires: Date.now() + MIGRATION_CACHE_TTL_MS,
    });
    return value;
  }
}
