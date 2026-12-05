import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { SolanaTransaction } from "../src/modules/watch/watch-solana-types";
export const todayOwner = "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6";
export const todayMint = "FeccRb35QDEEhru5c3HXznVmZDXcvVwJfNbRhSzqbWqX";
/** Public fields captured with finalized jsonParsed RPC, version <=1. Runtime
 * invoke/completion lines are retained verbatim; application log text is omitted.
 * Account order, inner indices and decoder instruction data are unmodified.
 */
export function todayFixture(name: "buy" | "sell" | "jupiter") {
  return JSON.parse(
    readFileSync(join(__dirname, `fixtures/watch-today-${name}.json`), "utf8"),
  ) as {
    signature: string;
    tx: SolanaTransaction;
  };
}
