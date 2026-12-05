export interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string; decimals: number };
}
export interface SolanaInstruction {
  program?: string;
  programId: string;
  accounts?: string[];
  data?: string;
  stackHeight?: number | null;
  parsed?: {
    type?: string;
    info?: {
      source?: string;
      destination?: string;
      lamports?: number;
      account?: string;
      newAccount?: string;
      owner?: string;
      authority?: string;
      mint?: string;
      amount?: string;
      tokenAmount?: { amount: string; decimals?: number };
    };
  };
}
export interface SolanaTransaction {
  blockTime: number | null;
  meta: {
    err: unknown;
    preBalances?: number[];
    postBalances?: number[];
    logMessages?: string[] | null;
    preTokenBalances?: TokenBalance[] | null;
    postTokenBalances?: TokenBalance[] | null;
    innerInstructions?:
      { index: number; instructions: SolanaInstruction[] }[] | null;
  } | null;
  transaction: {
    message: {
      accountKeys?: { pubkey: string; signer: boolean; writable?: boolean }[];
      instructions: SolanaInstruction[];
    };
  };
}
