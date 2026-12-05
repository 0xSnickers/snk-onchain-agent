import { Injectable } from "@nestjs/common";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";
import { WatchRpcProvider } from "./watch-rpc.provider";

const SYSTEM_PROGRAM = "11111111111111111111111111111111";
const SPL_TOKEN_PROGRAMS = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
]);
const EIP7702_DELEGATION_RE = /^0xef0100[0-9a-f]{40}$/i;
const ERC20_TOTAL_SUPPLY = "0x18160ddd";
const ERC20_DECIMALS = "0x313ce567";
const WORD32_RE = /^0x[0-9a-f]{64}$/i;

interface SolanaAccountInfoReply {
  value?: {
    owner?: string;
    executable?: boolean;
    data?: {
      parsed?: {
        type?: string;
      };
    };
  } | null;
}

/** On-chain guard preventing token mints, smart contracts, pools, and programs
 * from being added as watched user/KOL wallets. Only rejects on positive on-chain
 * proof; if RPC is unset or transiently unavailable, fails open so CRUD stays usable.
 */
@Injectable()
export class WatchAddressGuard {
  constructor(private readonly rpc: WatchRpcProvider) {}

  async assertWalletAddress(
    chain: ActiveWatchChain,
    address: string,
  ): Promise<void> {
    if (this.rpc.configuration(chain)) return;
    if (chain === "solana") {
      await this.assertSolanaWallet(address);
      return;
    }
    await this.assertBscWallet(address);
  }

  private async assertSolanaWallet(address: string): Promise<void> {
    let reply: SolanaAccountInfoReply | null;
    try {
      reply = await this.rpc.read<SolanaAccountInfoReply | null>(
        "solana",
        "getAccountInfo",
        [address, { encoding: "jsonParsed" }],
      );
    } catch {
      return;
    }
    const info = reply?.value;
    if (!info) return; // Unfunded/brand-new wallet address is allowed.
    const owner = typeof info.owner === "string" ? info.owner : "";
    const parsedType =
      typeof info.data === "object" && info.data !== null
        ? info.data.parsed?.type
        : undefined;
    if (SPL_TOKEN_PROGRAMS.has(owner) && parsedType === "mint") {
      throw new AppError(
        "WATCH_ADDRESS_IS_TOKEN",
        "This address is a token mint, not a wallet address",
        400,
      );
    }
    if (info.executable === true || (owner && owner !== SYSTEM_PROGRAM)) {
      throw new AppError(
        "WATCH_ADDRESS_NOT_WALLET",
        "This address is a program or contract account, not a wallet address",
        400,
      );
    }
  }

  private async assertBscWallet(address: string): Promise<void> {
    let code: string;
    try {
      code = await this.rpc.read<string>("bsc", "eth_getCode", [
        address,
        "latest",
      ]);
    } catch {
      return;
    }
    if (typeof code !== "string") return;
    const trimmed = code.trim().toLowerCase();
    if (
      trimmed === "0x" ||
      trimmed === "0x0" ||
      EIP7702_DELEGATION_RE.test(trimmed)
    ) {
      return;
    }
    if (/^0x[0-9a-f]{2,}$/.test(trimmed)) {
      if (await this.isBscErc20Token(address)) {
        throw new AppError(
          "WATCH_ADDRESS_IS_TOKEN",
          "This address is a token contract, not a wallet address",
          400,
        );
      }
      throw new AppError(
        "WATCH_ADDRESS_NOT_WALLET",
        "This address is a smart contract, not a wallet address",
        400,
      );
    }
  }

  private async isBscErc20Token(address: string): Promise<boolean> {
    try {
      const [supply, decimals] = await Promise.all([
        this.rpc
          .read<string>("bsc", "eth_call", [
            { to: address, data: ERC20_TOTAL_SUPPLY },
            "latest",
          ])
          .catch(() => null),
        this.rpc
          .read<string>("bsc", "eth_call", [
            { to: address, data: ERC20_DECIMALS },
            "latest",
          ])
          .catch(() => null),
      ]);
      if (!supply || !decimals) return false;
      if (!WORD32_RE.test(supply) || !WORD32_RE.test(decimals)) return false;
      return BigInt(decimals) <= 255n;
    } catch {
      return false;
    }
  }
}
