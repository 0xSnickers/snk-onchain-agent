import type { Prisma } from "@prisma/client";
export type CollectedEvent = Omit<
  Prisma.WatchedWalletEventCreateManyInput,
  "id" | "walletId" | "chain" | "fetchedAt"
>;
export interface CollectionResult {
  events: CollectedEvent[];
  cursor: Prisma.InputJsonObject;
  catchUp: boolean;
}
export function decimalAmount(raw: bigint, decimals: number) {
  const sign = raw < 0n ? "-" : "";
  const digits = (raw < 0n ? -raw : raw).toString().padStart(decimals + 1, "0");
  return (
    sign +
    (decimals
      ? digits.slice(0, -decimals) + "." + digits.slice(-decimals)
      : digits)
  );
}
