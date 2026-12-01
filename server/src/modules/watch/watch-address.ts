import { getAddress } from "ethers";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function watchAddress(chain: ActiveWatchChain, input: string) {
  const address = input.trim();
  if (chain === "bsc" && /^0x[0-9a-fA-F]{40}$/.test(address)) {
    const normalized = address.toLowerCase();
    return { address: getAddress(normalized), addressNormalized: normalized };
  }
  if (chain === "solana" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address)) {
    let value = 0n;
    for (const char of address)
      value = value * 58n + BigInt(BASE58.indexOf(char));
    const leadingZeros = address.match(/^1*/)?.[0].length ?? 0;
    const bytes = value === 0n ? 0 : Math.ceil(value.toString(16).length / 2);
    if (leadingZeros + bytes === 32)
      return { address, addressNormalized: address };
  }
  throw new AppError(
    "VALIDATION_ERROR",
    `Invalid ${chain} wallet address`,
    400,
  );
}
