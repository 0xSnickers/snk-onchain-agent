// Workbench queries accept both connected chain identities; delegation stays EVM-only.
export const WORKBENCH_WALLET_SCOPE =
  /^(?:EVM:0x(?!0{40}$)[0-9a-f]{40}|SOLANA:[1-9A-HJ-NP-Za-km-z]{32,44})$/;

export function walletScopeChain(scope: string) {
  return scope.startsWith("SOLANA:") ? "solana" : "bsc";
}

export function registeredScopeIdentity(scope: string) {
  const solana = walletScopeChain(scope) === "solana";
  const address = scope.slice(solana ? 7 : 4);
  return {
    scope,
    address,
    addresses: [
      {
        binanceChainId: solana ? "CT_501" : "56",
        chainName: solana ? "Solana" : "BSC",
        address,
      },
    ],
  };
}
