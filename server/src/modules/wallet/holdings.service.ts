import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import {
  ConnectedWalletService,
  ConnectedChain,
} from "./connected-wallet.service";
import { ConnectedHoldingsProvider } from "./connected-holdings.provider";
import {
  ChainlinkPriceProvider,
  NativePriceQuote,
  nativeValueUsd,
} from "./chainlink-price.provider";
import type { WalletHoldings } from "../../../../packages/contracts/src/wallet";

const BALANCE_TTL = 180_000;
// After this age a balance is historical only, even while refreshes back off.
const MAX_AGE_MS = 180_000;
const REFRESH_BACKOFF = 15_000;
interface Snapshot {
  until: number;
  retryAt: number;
  version: number;
  value: WalletHoldings;
}

@Injectable()
export class HoldingsService {
  private readonly cache = new Map<string, Snapshot>();
  private readonly pending = new Map<
    string,
    {
      balance: boolean;
      value: Promise<WalletHoldings>;
    }
  >();

  constructor(
    private readonly wallet: ConnectedWalletService,
    private readonly provider: ConnectedHoldingsProvider,
    private readonly prices: ChainlinkPriceProvider,
  ) {}

  async current(
    fresh = false,
    chain: ConnectedChain = "bsc",
  ): Promise<WalletHoldings> {
    const identity = await this.identity(chain);
    const version = this.wallet.connectionVersion;
    const key = `${chain}:${identity.scope}`;
    for (const [cachedKey, snapshot] of this.cache)
      if (
        snapshot.version !== version ||
        (cachedKey.startsWith(`${chain}:`) && cachedKey !== key)
      )
        this.cache.delete(cachedKey);
    const cached = this.cache.get(key);
    // A failed refresh never grants another full balance TTL, even for fresh.
    if (cached && cached.retryAt > Date.now())
      return this.snapshotValue(cached.value);
    const pendingKey = `${version}:${key}`;
    const existing = this.pending.get(pendingKey);
    if (existing) {
      // A manual refresh must not be satisfied by a price-only refresh.
      if (fresh && !existing.balance) {
        await existing.value;
        return this.current(true, chain);
      }
      return existing.value;
    }
    const task = this.refresh(chain, identity, version, key, cached, fresh);
    this.pending.set(pendingKey, {
      balance: fresh || !cached || cached.until <= Date.now(),
      value: task,
    });
    try {
      return await task;
    } finally {
      if (this.pending.get(pendingKey)?.value === task)
        this.pending.delete(pendingKey);
    }
  }

  private snapshotValue(value: WalletHoldings): WalletHoldings {
    const stale =
      value.refreshError !== null ||
      Date.now() >= Date.parse(value.fetchedAt) + MAX_AGE_MS;
    return stale === value.stale ? value : { ...value, stale };
  }

  private async identity(chain: ConnectedChain) {
    // An unavailable status is not proof of disconnect. Fail this request,
    // retaining last-good for use only after identity is confirmed again.
    try {
      const identity = await this.wallet.current(chain);
      // A status snapshot includes both chains. Invalidate only addresses that
      // are confirmed changed/missing, even if this request is for the other chain.
      if (identity.addresses) {
        for (const [key, snapshot] of this.cache) {
          const candidates = identity.addresses.filter(
            (a) => a.binanceChainId === snapshot.value.chainId,
          );
          const normalize = (address: string) =>
            snapshot.value.chainId === "56" ? address.toLowerCase() : address;
          if (
            candidates.length !== 1 ||
            normalize(candidates[0].address) !==
              normalize(snapshot.value.address)
          )
            this.cache.delete(key);
        }
      }
      return identity;
    } catch (error) {
      for (const [key, snapshot] of this.cache)
        if (
          snapshot.version !== this.wallet.connectionVersion ||
          (error instanceof AppError &&
            (error.code === "WALLET_NOT_CONNECTED" ||
              (key.startsWith(`${chain}:`) &&
                ["WALLET_CHANGED", "WALLET_ADDRESS_MISSING"].includes(
                  error.code,
                ))))
        )
          this.cache.delete(key);
      throw error;
    }
  }

  private async verify(
    chain: ConnectedChain,
    identity: Awaited<ReturnType<ConnectedWalletService["current"]>>,
    version: number,
  ) {
    const latest = await this.identity(chain);
    if (
      latest.scope !== identity.scope ||
      latest.address !== identity.address ||
      this.wallet.connectionVersion !== version
    ) {
      for (const [key, snapshot] of this.cache)
        if (
          key.startsWith(`${chain}:`) ||
          snapshot.version !== this.wallet.connectionVersion
        )
          this.cache.delete(key);
      throw new AppError(
        "WALLET_CHANGED",
        "Connected wallet changed during balance read",
        409,
      );
    }
  }

  private async refresh(
    chain: ConnectedChain,
    identity: Awaited<ReturnType<ConnectedWalletService["current"]>>,
    version: number,
    key: string,
    cached: Snapshot | undefined,
    fresh: boolean,
  ): Promise<WalletHoldings> {
    // Lazily shared by the balance and both feeds; cached prices need no RPC.
    let block: Promise<string> | undefined;
    const getBlock = () => (block ??= this.provider.bscBlock());
    const reuseBalance = !fresh && cached && cached.until > Date.now();
    let native;
    try {
      native = reuseBalance
        ? cached.value.assets[0]
        : chain === "bsc"
          ? await this.provider.native(
              chain,
              identity.address,
              await getBlock(),
            )
          : await this.provider.native(chain, identity.address);
    } catch (error) {
      await this.verify(chain, identity, version);
      if (
        cached &&
        error instanceof AppError &&
        ["TOKEN_RPC_ERROR", "TOKEN_RPC_RATE_LIMITED"].includes(error.code)
      ) {
        cached.retryAt = Date.now() + REFRESH_BACKOFF;
        // Even an early manual refresh failure becomes eligible again after
        // backoff; it must not wait out the remainder of the old balance TTL.
        cached.until = Math.min(cached.until, Date.now());
        cached.value = {
          ...cached.value,
          stale: true,
          refreshError: error.code,
          maxAgeMs: MAX_AGE_MS,
        };
        return this.snapshotValue(cached.value);
      }
      throw error;
    }
    const fetchedAt = reuseBalance
      ? cached.value.fetchedAt
      : new Date(Date.now()).toISOString();
    // No feed reads before a real balance has been successfully parsed.
    const quote = async (
      quoteChain: ConnectedChain,
    ): Promise<NativePriceQuote | null> => {
      try {
        return await this.prices.quote(quoteChain, getBlock);
      } catch {
        return null;
      }
    };
    const [bnbQuote, solQuote] = await Promise.all([
      quote("bsc"),
      quote("solana"),
    ]);
    await this.verify(chain, identity, version);
    const value: WalletHoldings = {
      address: identity.address,
      scope: identity.scope,
      chainId: chain === "bsc" ? "56" : "CT_501",
      source: chain === "bsc" ? "BSC_RPC" : "SOLANA_RPC",
      addressSource: "WALLET_STATUS_ADDRESSES",
      coverage: "NATIVE_ONLY",
      // This timestamp describes the balance, including when only prices change.
      fetchedAt,
      stale: Date.now() >= Date.parse(fetchedAt) + MAX_AGE_MS,
      refreshError: null,
      maxAgeMs: MAX_AGE_MS,
      bnbPriceUsd: bnbQuote?.priceUsd ?? null,
      solPriceUsd: solQuote?.priceUsd ?? null,
      holdersSnapshot: null,
      failures: [],
      imageFailures: [],
      imageMetadata: { dataSvgDiscarded: 0 },
      assets: [
        {
          ...native,
          valueUsd: nativeValueUsd(
            chain,
            native.balance,
            chain === "bsc" ? bnbQuote : solQuote,
          ),
        },
      ],
    };
    this.cache.set(key, {
      until: reuseBalance ? cached.until : Date.now() + BALANCE_TTL,
      retryAt: 0,
      version,
      value,
    });
    return value;
  }
}
