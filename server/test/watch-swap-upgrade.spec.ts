import type { Prisma } from "@prisma/client";
import {
  upgradeWatchSwaps,
  isVerifiedWatchSwap,
} from "../src/modules/watch/watch-swap-upgrade";
import { parseSolana } from "../src/modules/watch/watch-solana-parser";
import { bondingFixture, dividendFixture } from "./watch-pumpfun.fixture";
import { owner } from "./watch-swap.fixture";
import type { CollectedEvent } from "../src/modules/watch/watch-adapter";
import { todayFixture, todayOwner } from "./watch-today.fixture";
describe("conditional decoder evidence upgrades", () => {
  it.each(["BUY", "SELL"] as const)(
    "rejects generic BSC %s evidence without writes while retaining strict V2",
    async (direction) => {
      const event: CollectedEvent = {
        txHash: "fixture-hash",
        logIndex: "token:fixture",
        tokenAddress: "fixture-token",
        amountRaw: "123",
        blockTime: new Date(),
        direction,
        source: "BSC_RPC_DEX_SWAP",
      };
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const tx = {
        watchedWalletEvent: { updateMany },
      } as unknown as Prisma.TransactionClient;
      expect(isVerifiedWatchSwap("bsc", event)).toBe(false);
      expect(await upgradeWatchSwaps(tx, "wallet", "bsc", [event])).toBe(0);
      expect(updateMany).not.toHaveBeenCalled();
      const strict = { ...event, source: "BSC_RPC_PANCAKE_V2_SWAP" };
      expect(isVerifiedWatchSwap("bsc", strict)).toBe(true);
      expect(await upgradeWatchSwaps(tx, "wallet", "bsc", [strict])).toBe(1);
      expect(updateMany).toHaveBeenCalledWith({
        where: {
          walletId: "wallet",
          chain: "bsc",
          txHash: event.txHash,
          logIndex: event.logIndex,
          direction: "TRANSFER",
          tokenAddress: event.tokenAddress,
          amountRaw: event.amountRaw,
        },
        data: { direction, source: strict.source },
      });
    },
  );
  it("allowlists Jupiter evidence only for solana with the identity and amount guard", async () => {
    const fixture = todayFixture("jupiter");
    const events = parseSolana(fixture.tx, todayOwner, fixture.signature);
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      watchedWalletEvent: { updateMany },
    } as unknown as Prisma.TransactionClient;
    expect(await upgradeWatchSwaps(tx, "wallet", "solana", events)).toBe(2);
    expect(await upgradeWatchSwaps(tx, "wallet", "bsc", events)).toBe(0);
    for (const e of events) {
      expect(updateMany).toHaveBeenCalledWith({
        where: {
          walletId: "wallet",
          chain: "solana",
          txHash: e.txHash,
          logIndex: e.logIndex,
          direction: "TRANSFER",
          tokenAddress: e.tokenAddress,
          amountRaw: e.amountRaw,
        },
        data: {
          direction: e.direction,
          source: "SOLANA_RPC_JUPITER_ROUTE_SWAP",
        },
      });
      expect(
        isVerifiedWatchSwap("solana", {
          ...e,
          source: "SOLANA_RPC_UNKNOWN_SWAP",
        }),
      ).toBe(false);
    }
  });
  it("allowlists decoded bonding evidence with the same atomic identity/quantity guard; dividends are no-op", async () => {
    const events = parseSolana(bondingFixture(), owner, "fixture");
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      watchedWalletEvent: { updateMany },
    } as unknown as Prisma.TransactionClient;
    expect(
      await upgradeWatchSwaps(tx, "protected-scope", "solana", events),
    ).toBe(2);
    for (const e of events) {
      expect(isVerifiedWatchSwap("solana", e)).toBe(true);
      expect(isVerifiedWatchSwap("bsc", e)).toBe(false);
      expect(updateMany).toHaveBeenCalledWith({
        where: {
          walletId: "protected-scope",
          chain: "solana",
          txHash: e.txHash,
          logIndex: e.logIndex,
          direction: "TRANSFER",
          tokenAddress: e.tokenAddress,
          amountRaw: e.amountRaw,
        },
        data: {
          direction: e.direction,
          source: "SOLANA_RPC_PUMPFUN_BONDING_SWAP",
        },
      });
    }
    updateMany.mockClear();
    expect(
      await upgradeWatchSwaps(
        tx,
        "protected-scope",
        "solana",
        parseSolana(dividendFixture(), owner, "dividend"),
      ),
    ).toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
  });
  it("only upgrades same wallet/chain/key/asset/quantity TRANSFER; replay cannot downgrade or flip", async () => {
    const event: CollectedEvent = {
      txHash: "hash",
      logIndex: "token:mint",
      tokenAddress: "mint",
      amountRaw: "123",
      blockTime: new Date(),
      direction: "BUY",
      source: "SOLANA_RPC_PUMPSWAP_SWAP",
    };
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const tx = {
      watchedWalletEvent: { updateMany },
    } as unknown as Prisma.TransactionClient;
    expect(await upgradeWatchSwaps(tx, "wallet", "solana", [event])).toBe(1);
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        walletId: "wallet",
        chain: "solana",
        txHash: "hash",
        logIndex: "token:mint",
        tokenAddress: "mint",
        amountRaw: "123",
        direction: "TRANSFER",
      },
      data: { direction: "BUY", source: "SOLANA_RPC_PUMPSWAP_SWAP" },
    });
    updateMany.mockClear();
    expect(
      await upgradeWatchSwaps(tx, "wallet", "solana", [
        { ...event, direction: "TRANSFER" },
        { ...event, source: "guessed" },
      ]),
    ).toBe(0);
    expect(await upgradeWatchSwaps(tx, "wallet", "bsc", [event])).toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
  });
});
