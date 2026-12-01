export interface Login {
  pairingCode?: string; urlForWeb?: string; qrCodeId?: string; expireAt?: string; state: string; error?: string; errorCode?: string;
}
export interface WalletAddress { binanceChainId: string; chainName: string; address: string }
export interface WalletStatus { status: string; login: Login | null; addresses?: WalletAddress[]; statusError?: { code: string; message: string } }

export interface WalletIdentity {scope:string;address:string;addresses:{binanceChainId:string;chainName:string;address:string}[];addressSource?:"WALLET_STATUS_ADDRESSES"}
export type HolderConfidence = "high" | "ok" | "lower_bound" | "unknown";
export interface HoldingAsset {
  kind: "NATIVE" | "TOKEN" | "NFT"; symbol: string; name: string; contractAddress: string | null;
  balance: string; decimals: number | null; valueUsd: string | null;
  holders: number | null; holdersConfidence: HolderConfidence | null;
  imageUrl?: string | null;
}
export interface WalletHoldings {
  address: string; scope: string; chainId: string; source: string; fetchedAt: string;
  /** Always returned by the current holdings API; optional for legacy snapshots. */
  stale?: boolean;
  /** Last balance refresh failure code; null after success. No raw upstream error. */
  refreshError?: string | null;
  /** 180000 ms from balance fetchedAt; expired snapshots are historical only. */
  maxAgeMs?: number;
  addressSource?: "WALLET_STATUS_ADDRESSES";
  coverage?: "NATIVE_ONLY";
  bnbPriceUsd: string | null; holdersSnapshot: { fetchedAt: string } | null;
  solPriceUsd: string | null;
  failures: { contractAddress: string; name: string; holders: number | null; holdersConfidence: HolderConfidence | null; note: string | null }[];
  imageFailures?: { chain: string; address: string; code: string; message: string }[];
  imageMetadata?: { dataSvgDiscarded: number };
  assets: HoldingAsset[];
}
