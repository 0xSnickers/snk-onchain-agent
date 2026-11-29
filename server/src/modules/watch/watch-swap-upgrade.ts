import type { Prisma } from "@prisma/client";
import type { CollectedEvent } from "./watch-adapter";

/** Only stronger, allowlisted decoder evidence may upgrade an existing TRANSFER.
 * Preserve identity, quantities, blockTime/fetchedAt and pagination. Never downgrade
 * or flip a verified trade; only a proven composition may replace a hop source.
 * An undecodable replay is a no-op. Atomic conditional
 * updates retain wallet/chain isolation and deletion's existing FK cascade semantics.
 */
export async function upgradeWatchSwaps(
  tx: Prisma.TransactionClient,
  walletId: string,
  chain: string,
  events: CollectedEvent[],
) {
  let upgraded = 0;
  for (const e of events) {
    if (!isVerifiedWatchSwap(chain, e)) continue;
    const changed = await tx.watchedWalletEvent.updateMany({
      where: {
        walletId,
        chain,
        txHash: e.txHash,
        logIndex: e.logIndex,
        direction: "TRANSFER",
        tokenAddress: e.tokenAddress,
        amountRaw: e.amountRaw,
      },
      data: { direction: e.direction, source: e.source },
    });
    upgraded += changed.count;
    // A fully proven composed route supersedes a hop-local quote, without
    // changing direction or accepting generic/undecodable replays as corrections.
    if (
      chain === "solana" &&
      e.source === "SOLANA_RPC_DEX_SWAP" &&
      /^route:\d+$/.test(e.tradeId ?? "") &&
      e.tradeAmountUi &&
      e.quoteTokenAddress &&
      e.quoteAmountUi &&
      e.priceQuote
    )
      await tx.watchedWalletEvent.updateMany({
        where: {
          walletId,
          chain,
          txHash: e.txHash,
          logIndex: e.logIndex,
          tokenAddress: e.tokenAddress,
          amountRaw: e.amountRaw,
          direction: e.direction,
          source: {
            in: ["SOLANA_RPC_PUMPSWAP_SWAP", "SOLANA_RPC_JUPITER_ROUTE_SWAP"],
          },
        },
        data: { source: e.source },
      });
  }
  return upgraded;
}
export function isVerifiedWatchSwap(chain: string, e: CollectedEvent) {
  return (
    (e.direction === "BUY" || e.direction === "SELL") &&
    ((chain === "solana" &&
      [
        "SOLANA_RPC_PUMPSWAP_SWAP",
        "SOLANA_RPC_PUMPFUN_BONDING_SWAP",
        "SOLANA_RPC_JUPITER_ROUTE_SWAP",
        "SOLANA_RPC_DEX_SWAP",
      ].includes(e.source)) ||
      // Generic BSC topic matches do not prove the wallet's swap direction.
      (chain === "bsc" && e.source === "BSC_RPC_PANCAKE_V2_SWAP"))
  );
}
