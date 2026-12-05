import { Injectable, Optional } from "@nestjs/common";
import { Interface, formatUnits } from "ethers";
import { AppError } from "../../common/http";
import { PrismaService } from "../../prisma/prisma.service";
import { GmgnProvider } from "./gmgn.provider";
import { validMarketAddress } from "./market.dto";
import { MarketRpcProvider } from "./market-rpc.provider";
import {
  buildTrackedPositions,
  type MarketChain,
  type MarketTokenPositions,
  type TrackedTokenPosition,
  type TradeRowLike,
  type WalletRowLike,
} from "./market-token-positions.calc";

export {
  buildTrackedPositions,
  type MarketTokenPositions,
  type TrackedTokenPosition,
  type TradeRowLike,
  type WalletRowLike,
};

const ERC20_BAL = new Interface([
  "function decimals() view returns (uint8)",
  "function balanceOf(address owner) view returns (uint256)",
]);

const MAX_RPC_WALLETS = 25;
const DECIMALS_CACHE_TTL_MS = 10 * 60_000;

@Injectable()
export class MarketTokenPositionsService {
  private decimalsCache = new Map<string, { value: number; expires: number }>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly rpc: MarketRpcProvider,
    @Optional() private readonly gmgn?: GmgnProvider,
  ) {}

  async getPositions(
    chain: MarketChain,
    address: string,
    priceHint?: string,
  ): Promise<MarketTokenPositions> {
    if (!validMarketAddress(chain, address)) {
      throw new AppError(
        "INVALID_MARKET_ADDRESS",
        "Token address does not match the selected chain",
        400,
      );
    }

    const tokenFilter =
      chain === "bsc"
        ? { tokenAddress: { equals: address, mode: "insensitive" as const } }
        : { tokenAddress: address };

    const [wallets, trades] = await Promise.all([
      this.prisma.watchedWallet.findMany({
        where: { chain },
        select: {
          id: true,
          address: true,
          label: true,
          avatarUrl: true,
          twitterUsername: true,
        },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.watchedWalletEvent.findMany({
        where: {
          chain,
          ...tokenFilter,
          direction: { in: ["BUY", "SELL"] },
          NOT: {
            tokenAddress: "native",
            tradeId: { not: null },
            quoteTokenAddress: { not: null },
          },
        },
        select: {
          walletId: true,
          direction: true,
          amountUi: true,
          tradeAmountUi: true,
          valueUsd: true,
          blockTime: true,
        },
        orderBy: { blockTime: "desc" },
        take: 1000,
      }),
    ]);

    const hintNum = priceHint ? Number(priceHint) : NaN;
    let currentPriceUsd =
      Number.isFinite(hintNum) && hintNum > 0 ? hintNum : null;

    const [onchainBalances, overviewPrice] = await Promise.all([
      this.fetchOnchainBalances(chain, address, wallets.slice(0, MAX_RPC_WALLETS)),
      currentPriceUsd === null && this.gmgn
        ? this.gmgn
            .tokenMigration(chain, address)
            .then((m) => {
              const p = Number(m?.overview?.priceUsd);
              return Number.isFinite(p) && p > 0 ? p : null;
            })
            .catch(() => null)
        : Promise.resolve(null),
    ]);
    if (currentPriceUsd === null && overviewPrice !== null) {
      currentPriceUsd = overviewPrice;
    }

    const built = buildTrackedPositions(
      wallets,
      trades,
      onchainBalances,
      currentPriceUsd,
    );

    return {
      chain,
      address,
      fetchedAt: new Date().toISOString(),
      ...built,
    };
  }

  private async fetchOnchainBalances(
    chain: MarketChain,
    tokenAddress: string,
    wallets: WalletRowLike[],
  ): Promise<Map<string, number>> {
    const out = new Map<string, number>();
    if (wallets.length === 0) return out;
    if (chain === "bsc") {
      const decimals = await this.getBscDecimals(tokenAddress);
      if (decimals === null) return out;
      await Promise.all(
        wallets.map(async (w) => {
          try {
            const raw = await this.rpc.read<string>("bsc", "eth_call", [
              {
                to: tokenAddress,
                data: ERC20_BAL.encodeFunctionData("balanceOf", [w.address]),
              },
              "latest",
            ]);
            const decoded = ERC20_BAL.decodeFunctionResult("balanceOf", raw)[0] as bigint;
            const ui = Number(formatUnits(decoded, decimals));
            if (Number.isFinite(ui) && ui >= 0) out.set(w.id, ui);
          } catch {
            // Fall back to ledger estimate for this wallet if RPC call fails.
          }
        }),
      );
      return out;
    }

    await Promise.all(
      wallets.map(async (w) => {
        try {
          const res = await this.rpc.read<{
            value?: {
              account?: {
                data?: {
                  parsed?: { info?: { tokenAmount?: { uiAmountString?: string; uiAmount?: number } } };
                };
              };
            }[];
          }>("solana", "getTokenAccountsByOwner", [
            w.address,
            { mint: tokenAddress },
            { encoding: "jsonParsed", commitment: "confirmed" },
          ]);
          const accounts = Array.isArray(res?.value) ? res.value : [];
          let sum = 0;
          for (const acc of accounts) {
            const ta = acc.account?.data?.parsed?.info?.tokenAmount;
            const n = Number(ta?.uiAmountString ?? ta?.uiAmount ?? 0);
            if (Number.isFinite(n) && n > 0) sum += n;
          }
          out.set(w.id, sum);
        } catch {
          // Fall back to ledger estimate for this wallet if RPC call fails.
        }
      }),
    );
    return out;
  }

  private async getBscDecimals(tokenAddress: string): Promise<number | null> {
    const key = tokenAddress.toLowerCase();
    const cached = this.decimalsCache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value;
    try {
      const raw = await this.rpc.read<string>("bsc", "eth_call", [
        { to: tokenAddress, data: ERC20_BAL.encodeFunctionData("decimals") },
        "latest",
      ]);
      const decimals = Number(ERC20_BAL.decodeFunctionResult("decimals", raw)[0]);
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
      this.decimalsCache.set(key, {
        value: decimals,
        expires: Date.now() + DECIMALS_CACHE_TTL_MS,
      });
      return decimals;
    } catch {
      return null;
    }
  }
}
