import { Injectable } from "@nestjs/common";
import { AppError } from "../../common/http";
import { NetworkService } from "../../common/network.service";
import type { MarketSwapChain as MarketChain } from "../../../../packages/contracts/src/market-swap";

export function tokenRpcError(code = "TOKEN_RPC_ERROR") {
  const messages: Record<string, string> = {
    TOKEN_RPC_UNSET: "Configure this chain RPC on the local server",
    TOKEN_RPC_INVALID:
      "RPC must use HTTPS or HTTP loopback without credentials or fragment",
    TOKEN_RPC_ERROR: "Chain RPC read failed or timed out",
    TOKEN_RPC_RATE_LIMITED: "Chain RPC rate limited; retry later",
    TOKEN_RPC_CHAIN_MISMATCH: "RPC is not connected to the requested mainnet",
    TOKEN_RPC_REVERT: "Contract read reverted",
  };
  return new AppError(
    code,
    messages[code] ?? messages.TOKEN_RPC_ERROR,
    [
      "TOKEN_RPC_UNSET",
      "TOKEN_RPC_INVALID",
      "TOKEN_RPC_CHAIN_MISMATCH",
    ].includes(code)
      ? 409
      : 502,
  );
}

@Injectable()
export class MarketRpcProvider {
  constructor(private readonly network: NetworkService) {}
  async read<T>(
    chain: MarketChain,
    method: string,
    params: unknown[],
  ): Promise<T> {
    const value =
      process.env[chain === "bsc" ? "BSC_RPC_URL" : "SOLANA_RPC_URL"];
    if (!value?.trim()) throw tokenRpcError("TOKEN_RPC_UNSET");
    try {
      const url = new URL(value);
      const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
        url.hostname,
      );
      if (
        (url.protocol !== "https:" &&
          !(loopback && url.protocol === "http:")) ||
        url.username ||
        url.password ||
        url.hash
      )
        throw new Error("invalid");
    } catch {
      throw tokenRpcError("TOKEN_RPC_INVALID");
    }
    // One short retry shares the same 10s budget; a full timeout is never
    // followed by another 10s wait. Only this read-only RPC adapter retries.
    const deadline = Date.now() + 10_000;
    for (let attempt = 0; ; attempt++) {
      try {
        const reply = await this.network.json<{
          result?: T;
          error?: { code?: number; message?: string };
        }>(
          value,
          { jsonrpc: "2.0", id: 1, method, params },
          {},
          AbortSignal.timeout(Math.max(1, deadline - Date.now())),
        );
        if (reply?.error) {
          const { code, message } = reply.error;
          throw tokenRpcError(
            [-32005, 429].includes(code ?? 0)
              ? "TOKEN_RPC_RATE_LIMITED"
              : code === 3 || /execution reverted/i.test(message ?? "")
                ? "TOKEN_RPC_REVERT"
                : "TOKEN_RPC_ERROR",
          );
        }
        if (!reply || reply.result === undefined) throw tokenRpcError();
        return reply.result;
      } catch (error) {
        const failure =
          error instanceof AppError && error.code.startsWith("TOKEN_")
            ? error
            : tokenRpcError(
                error instanceof AppError &&
                  error.code === "UPSTREAM_RATE_LIMITED"
                  ? "TOKEN_RPC_RATE_LIMITED"
                  : "TOKEN_RPC_ERROR",
              );
        if (
          attempt > 0 ||
          Date.now() + 300 >= deadline ||
          !["TOKEN_RPC_ERROR", "TOKEN_RPC_RATE_LIMITED"].includes(failure.code)
        )
          throw failure;
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  }

  async bscBlock() {
    if ((await this.read("bsc", "eth_chainId", [])) !== "0x38")
      throw tokenRpcError("TOKEN_RPC_CHAIN_MISMATCH");
    const block = await this.read<string>("bsc", "eth_blockNumber", []);
    if (!/^0x[0-9a-f]+$/i.test(block)) throw tokenRpcError();
    return block;
  }
  async solanaMainnet() {
    if (
      (await this.read("solana", "getGenesisHash", [])) !==
      "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"
    )
      throw tokenRpcError("TOKEN_RPC_CHAIN_MISMATCH");
  }
}
