import { Injectable } from "@nestjs/common";
import { Interface, decodeBytes32String } from "ethers";
import { AppError } from "../../common/http";
import { MarketRpcProvider, tokenRpcError } from "./market-rpc.provider";
import {
  METADATA_PROGRAM,
  metadataAddress,
  readMetadata,
} from "./solana-token-metadata";
import type { MarketToken } from "../../../../packages/contracts/src/market-swap";

const ERC20 = new Interface([
  "function symbol() view returns (string)",
  "function name() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
]);
// https://solana.com/docs/core/tokens — original SPL Token and Token-2022 owners.
const TOKEN_PROGRAMS = new Set([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
]);
export function tokenNotFound() {
  return new AppError(
    "TOKEN_NOT_FOUND",
    "Address is not a readable token/mint on the requested chain",
    404,
  );
}
export type ChainToken = Pick<
  MarketToken,
  "symbol" | "name" | "decimals" | "sources"
>;
function text(value: unknown) {
  return typeof value === "string" &&
    value.trim() &&
    value.length <= 256 &&
    ![...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)
    ? value.trim()
    : null;
}
@Injectable()
export class TokenRpcProvider {
  constructor(private readonly rpc: MarketRpcProvider) {}
  async bsc(address: string, block: string): Promise<ChainToken> {
    const code = await this.rpc.read<string>("bsc", "eth_getCode", [
      address,
      block,
    ]);
    if (
      typeof code !== "string" ||
      !/^0x(?:[0-9a-f]{2})+$/i.test(code) ||
      /^0x0*$/i.test(code)
    )
      throw tokenNotFound();
    const call = async (method: string) => {
      const result = await this.rpc.read<string>("bsc", "eth_call", [
        { to: address, data: ERC20.encodeFunctionData(method) },
        block,
      ]);
      try {
        if (
          ["symbol", "name"].includes(method) &&
          /^0x[0-9a-f]{64}$/i.test(result)
        )
          return decodeBytes32String(result);
        return ERC20.decodeFunctionResult(method, result)[0] as string | bigint;
      } catch {
        throw tokenNotFound();
      }
    };
    try {
      const [symbolRaw, decimalsRaw] = await Promise.all([
        call("symbol"),
        call("decimals"),
        call("totalSupply"),
      ]);
      const symbol = text(symbolRaw);
      const decimals = Number(decimalsRaw);
      if (
        !symbol ||
        !Number.isInteger(decimals) ||
        decimals < 0 ||
        decimals > 255
      )
        throw tokenNotFound();
      let name: string | null = null;
      try {
        name = text(await call("name"));
      } catch (error) {
        if (
          !(error instanceof AppError) ||
          !["TOKEN_NOT_FOUND", "TOKEN_RPC_REVERT"].includes(error.code)
        )
          throw error;
      }
      return { symbol, decimals, name, sources: ["BSC_RPC_ERC20"] };
    } catch (error) {
      if (error instanceof AppError && error.code === "TOKEN_RPC_REVERT")
        throw tokenNotFound();
      throw error;
    }
  }
  async solana(address: string): Promise<ChainToken> {
    await this.rpc.solanaMainnet();
    const result = await this.rpc.read<{
      value: {
        owner?: string;
        executable?: boolean;
        data?: {
          parsed?: {
            type?: string;
            info?: { decimals?: number; isInitialized?: boolean };
          };
        };
      } | null;
    }>("solana", "getAccountInfo", [
      address,
      { encoding: "jsonParsed", commitment: "confirmed" },
    ]);
    if (!result || !("value" in result)) throw tokenRpcError();
    const account = result.value;
    const parsed = account?.data?.parsed;
    const decimals = parsed?.info?.decimals;
    if (
      !account ||
      account.executable ||
      !TOKEN_PROGRAMS.has(account.owner ?? "") ||
      parsed?.type !== "mint" ||
      parsed.info?.isInitialized !== true ||
      !Number.isInteger(decimals) ||
      decimals! < 0 ||
      decimals! > 255
    )
      throw tokenNotFound();
    const metadata = await this.rpc.read<{
      value: { owner?: string; data?: unknown } | null;
    }>("solana", "getAccountInfo", [
      metadataAddress(address),
      { encoding: "base64", commitment: "confirmed" },
    ]);
    if (!metadata || !("value" in metadata)) throw tokenRpcError();
    const fields =
      metadata.value?.owner === METADATA_PROGRAM
        ? readMetadata(metadata.value.data, address)
        : null;
    return {
      decimals: decimals!,
      symbol: fields?.symbol ?? null,
      name: fields?.name ?? null,
      sources: ["SOLANA_RPC_MINT", ...(fields ? ["SOLANA_RPC_METAPLEX"] : [])],
    };
  }
}
