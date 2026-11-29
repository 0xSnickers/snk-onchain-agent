import { AppError } from "../../common/http";
import { validMarketAddress } from "./market.dto";
import type { MarketSwapChain as MarketChain } from "../../../../packages/contracts/src/market-swap";

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function decodeBase58(address: string) {
  let value = 0n;
  for (const c of address) value = value * 58n + BigInt(BASE58.indexOf(c));
  let hex = value.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  return Buffer.concat([
    Buffer.alloc(address.match(/^1*/)?.[0].length ?? 0),
    value ? Buffer.from(hex, "hex") : Buffer.alloc(0),
  ]);
}
export function encodeBase58(bytes: Buffer) {
  let n = BigInt("0x" + bytes.toString("hex"));
  let text = "";
  while (n) {
    text = BASE58[Number(n % 58n)] + text;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b) break;
    text = "1" + text;
  }
  return text;
}
export function tokenAddress(chain: MarketChain, input: string) {
  if (
    typeof input !== "string" ||
    !validMarketAddress(chain, input) ||
    (chain === "solana" && decodeBase58(input).length !== 32)
  )
    throw new AppError(
      "TOKEN_ADDRESS_INVALID",
      `Invalid ${chain === "bsc" ? "BSC contract" : "Solana mint"} address for the current chain`,
      400,
    );
  return chain === "bsc" ? input.toLowerCase() : input;
}
