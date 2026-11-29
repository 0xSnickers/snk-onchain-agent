import type { SolanaInstruction } from "./watch-solana-types";
import { PUMP_AMM } from "./watch-solana-swap";
import { PUMP_BONDING, pumpfunData } from "./watch-pumpfun-swap";
import { JUPITER } from "./watch-jupiter-swap";

/** Official Jupiter v6 swap discriminators outside RouteV2 (sha256("global:<name>")[0..8]). */
export const JUPITER_V6_EXTRA_DISCRIMINATORS = new Set([
  "e517cb977ae3ad2a", // route
  "c1209b3341d69c81", // shared_accounts_route
  "d19853937cfed8e9", // shared_accounts_route_v2
  "d033ef977b2bed5c", // exact_out_route
  "9d8ab85215f4f324", // exact_out_route_v2
  "b0d169a89a7d453e", // shared_accounts_exact_out_route
  "3560e5cad8bbfa18", // shared_accounts_exact_out_route_v2
  "96564774a75d0e68", // route_with_token_ledger
  "e6798f50779f6aaa", // shared_accounts_route_with_token_ledger
]);

/** Verified mainnet DEX, aggregator, launchpad, and swap router programs. */
export const SOLANA_DEX_PROGRAMS = new Set([
  // Raydium: AMM v4, CLMM, CPMM, LaunchLab, Route
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK",
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C",
  "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj",
  "routeUGWgWzqBWFcrCfv8tritsqukccJPu3q5GPP3xS",
  // Meteora: DLMM, DAMM v1, DAMM v2 (CP-AMM), DBC
  "LBUZKhRxPF3XUpBCjp4YzTKgLssJqTDFJMakrZwE2vJ",
  "Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB",
  "cpamdpZCGKUy5JxQXB4dcpGUSKRf7GaUyd5ot7dAkc",
  "dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4Ac8mSLc",
  // Orca: Whirlpool, Token Swap v2
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc",
  "9W959DqEETiGZocYWCQPaJ6sBmUzgfxXfqGeTEdp3aQP",
  // Jupiter: v6 (allowlisted extra swap routes), v4, Limit, DCA
  JUPITER,
  "JUP4Fb2cqiRUcaTHdrPC8h2gNsA2ETXiPDD33WcGuJB",
  "jupoNjAxXgZ4rjzxzPMP4oxduvQsQtZzyknqvzYNrNu",
  "DCA265Vj8a9CEuX1eb1LWRnDT7uK6q1xMipnNyatn23M",
  // Launchpads & AMM/orderbook DEXes
  "MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG", // Moonshot
  "boop8hVGQGqehUK2iVEMEnMrL5RbjywRzHKBmBE7ry4", // Boop
  "PhoeNiXZ8ByJGLkxNfZRnkUfjvmuYqLR89jjFHGqdXY", // Phoenix
  "2wT8Yq49kHgDzXuPxZSaeLaH1qbmGXtEyPy64bL7aD3c", // Lifinity v2
  "opnb2LAfJYbRMAHHvqjCwQxanZn7ReEHp1k81EohpZb", // OpenBook v2
  "swapNyd8XiQwJ6ianp9snpu4brUqFxadzvHebnAXjJZ", // Stabble Stable
  "swapFpHZwjELNnjvThjajtiVmkz3yPQEHjLtka2fwHW", // Stabble Weighted
  "5ocnV1qiCgaQR8Jb8xWnVbApfaygJ8tNoZfgPwsgx9kx", // Sanctum
  // Aggregators & trading routers
  "6m2CDdhRgxpH4WjvdzxAYbGxwdGUz5MziiL5jek2kBma", // OKX DEX
  "DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH", // DFlow
  "term9YPb9mzAsABaqN71A4xdbxHmpBNZavpBiQKZzN3", // Padre / Terminal
  "BSfD6SHZigAfDWSjzD5Q41jw8LmKwtmjskPH9XW1mrRW", // Photon
  "b1oomGGqPKGD6errbyfbVMBuzSC8WtAAYo8MwNafWW1", // Bloom
  "troY36YiPGqMyAYCNbEqYCdN2tb91Zf7bHcQt7KUi61", // Trojan
  "MaestroAAe9ge5HTc64VbBQZ6fP77pwvrhM8i1XWSAx", // Maestro
]);

/** Router wrappers that may compose multiple DEX hops (including Pump + Raydium/Meteora/Orca). */
export const SOLANA_ROUTER_ONLY_PROGRAMS = new Set([
  "term9YPb9mzAsABaqN71A4xdbxHmpBNZavpBiQKZzN3", // Padre / Terminal
  "BSfD6SHZigAfDWSjzD5Q41jw8LmKwtmjskPH9XW1mrRW", // Photon
  "b1oomGGqPKGD6errbyfbVMBuzSC8WtAAYo8MwNafWW1", // Bloom
  "troY36YiPGqMyAYCNbEqYCdN2tb91Zf7bHcQt7KUi61", // Trojan
  "MaestroAAe9ge5HTc64VbBQZ6fP77pwvrhM8i1XWSAx", // Maestro
]);

export function isStrictJupiterOnly(i: SolanaInstruction) {
  if (i.programId !== JUPITER) return false;
  const bytes = pumpfunData(i.data);
  return (
    !bytes ||
    bytes.length < 8 ||
    !JUPITER_V6_EXTRA_DISCRIMINATORS.has(bytes.subarray(0, 8).toString("hex"))
  );
}

export function isStrictDecoderOnly(i: SolanaInstruction) {
  return (
    i.programId === PUMP_AMM ||
    i.programId === PUMP_BONDING ||
    isStrictJupiterOnly(i)
  );
}

export function isNonStrictAmmProgram(i: SolanaInstruction) {
  return (
    SOLANA_DEX_PROGRAMS.has(i.programId) &&
    !SOLANA_ROUTER_ONLY_PROGRAMS.has(i.programId) &&
    !isStrictDecoderOnly(i)
  );
}
