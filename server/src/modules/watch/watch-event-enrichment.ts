import type { Prisma } from "@prisma/client";
import type { CollectedEvent } from "./watch-adapter";
import { isVerifiedWatchSwap } from "./watch-swap-upgrade";

/** Enrichment never changes historical identity, amounts, timestamps or direction.
 * Trade fields require the same decoder source and direction after the guarded
 * upgrade; metadata also applies to transfers. All writes remain wallet scoped.
 */
export async function enrichWatchEvents(
  tx: Prisma.TransactionClient,
  walletId: string,
  chain: string,
  events: CollectedEvent[],
) {
  for (const e of events) {
    const where = {
      walletId,
      chain,
      txHash: e.txHash,
      logIndex: e.logIndex,
      tokenAddress: e.tokenAddress,
      amountRaw: e.amountRaw,
    };
    if (e.metadataFetchedAt || e.metadataErrorCode)
      await tx.watchedWalletEvent.updateMany({
        where,
        data: {
          ...(e.tokenSymbol ? { tokenSymbol: e.tokenSymbol } : {}),
          ...(e.tokenName ? { tokenName: e.tokenName } : {}),
          ...(e.imageUrl ? { imageUrl: e.imageUrl } : {}),
          metadataSource: e.metadataSource,
          metadataFetchedAt: e.metadataFetchedAt,
          metadataErrorCode: e.metadataErrorCode,
        },
      });
    if (
      isVerifiedWatchSwap(chain, e) &&
      e.tradeId &&
      e.tradeAmountUi &&
      e.quoteAmountUi &&
      e.priceQuote
    )
      await tx.watchedWalletEvent.updateMany({
        where: { ...where, direction: e.direction, source: e.source },
        data: {
          tradeId: e.tradeId,
          tradeAmountUi: e.tradeAmountUi,
          quoteTokenAddress: e.quoteTokenAddress,
          quoteTokenSymbol: e.quoteTokenSymbol,
          quoteAmountUi: e.quoteAmountUi,
          priceQuote: e.priceQuote,
          ...(e.valueUsd ? { valueUsd: e.valueUsd } : {}),
        },
      });
  }
}
