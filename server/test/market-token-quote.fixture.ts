import { ConnectedWalletService } from "../src/modules/wallet/connected-wallet.service";
import { WalletService } from "../src/modules/wallet/wallet.service";
import type { WalletStatus } from "../../packages/contracts/src/wallet";
import { AppError } from "../src/common/http";
import { LifiQuoteProvider } from "../src/modules/market/lifi-quote.provider";
import { AbiCoder, Interface } from "ethers";
import { MarketRpcProvider } from "../src/modules/market/market-rpc.provider";
import { TokenRpcProvider } from "../src/modules/market/token-rpc.provider";
import { MarketTokenService } from "../src/modules/market/market-token.service";
import { MarketQuoteService } from "../src/modules/market/market-quote.service";
import {
  JupiterQuoteProvider,
  WRAPPED_SOL,
} from "../src/modules/market/jupiter-quote.provider";
import { MarketUnsignedRouteProvider } from "../src/modules/market/market-unsigned-route.provider";
import * as ledger from "../src/modules/wallet/wallet-delegation";
import {
  PancakeQuoteProvider,
  PANCAKE_FACTORY,
  WBNB,
} from "../src/modules/market/pancake-quote.provider";
import { NetworkService } from "../src/common/network.service";
import { METADATA_PROGRAM } from "../src/modules/market/solana-token-metadata";
import { decodeBase58 } from "../src/modules/market/token-address";

export const TOKEN = "0x" + "ab".repeat(20);
export const MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
export const POOL = "0x" + "cd".repeat(20);
export const RECIPIENT = "0x" + "12".repeat(20);
export const SOL_RECIPIENT = "So11111111111111111111111111111111111111112";
export const connectedStatus = {
  status: "CONNECTED",
  login: null,
  addresses: [
    { binanceChainId: "56", chainName: "BSC", address: RECIPIENT },
    { binanceChainId: "CT_501", chainName: "Solana", address: SOL_RECIPIENT },
  ],
};
export const ledgerFixture = {
  address: RECIPIENT,
  scope: "EVM:" + RECIPIENT,
  contracts: [],
};
const abi = AbiCoder.defaultAbiCoder();
const erc20 = new Interface([
  "function symbol()",
  "function name()",
  "function decimals()",
  "function totalSupply()",
  "function factory()",
  "function WETH()",
  "function getPair(address,address)",
  "function getAmountsOut(uint256,address[])",
]);
export function fixture() {
  jest.spyOn(ledger, "readLedger").mockReturnValue(ledgerFixture);
  const status = jest
    .fn<Promise<WalletStatus>, []>()
    .mockResolvedValue(connectedStatus);
  const connectedWallet = new ConnectedWalletService({
    status,
  } as unknown as WalletService);
  let lifi: unknown;
  let lifiError: Error | undefined;
  let flyUnavailable = false;
  let image: unknown = null;
  let metadataDown = false;
  let pool = POOL;
  let chainId = "0x38";
  let genesis = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d";
  let code = "0x6001";
  let mintOwner = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
  let mintType = "mint";
  let missingSymbol = false;
  let missingDecimals = false;
  let poolReadError: number | null = null;
  let noSolMetadata = false;
  let jupiter: unknown;
  let jupiterError: Error | undefined;
  const json = jest.fn(
    async (
      url: string,
      body?: { method: string; params: unknown[] },
      _headers?: Record<string, string>,
      _signal?: AbortSignal,
    ) => {
      void _headers;
      void _signal;
      if (url.startsWith("https://li.quest/v1/quote?")) {
        if (lifiError) throw lifiError;
        if (
          lifi === undefined ||
          (flyUnavailable && new URL(url).searchParams.has("allowExchanges"))
        )
          throw new AppError("UPSTREAM_HTTP_ERROR", "Upstream HTTP 404");
        return lifi;
      }
      if (!body) {
        if (url.startsWith("https://api.jup.ag/swap/v2/order?")) {
          if (jupiterError) throw jupiterError;
          const params = new URL(url).searchParams;
          return (
            jupiter ?? {
              inputMint: WRAPPED_SOL,
              outputMint: MINT,
              inAmount: params.get("amount"),
              outAmount: "1234567",
              otherAmountThreshold: "1228394",
              router: "metis",
              contextSlot: 321,
              transaction: null,
            }
          );
        }
        if (metadataDown) throw new Error("optional metadata offline");
        return {
          pairs: [
            {
              chainId: "bsc",
              baseToken: { address: TOKEN, name: "Market fake symbol" },
              info: { imageUrl: image },
              priceUsd: "999999",
            },
          ],
        };
      }
      const { method, params } = body;
      if (method === "eth_chainId") return { result: chainId };
      if (method === "eth_blockNumber") return { result: "0x1234" };
      if (method === "eth_getCode") return { result: code };
      if (method === "getGenesisHash") return { result: genesis };
      if (method === "getAccountInfo") {
        if ((params[1] as { encoding: string }).encoding === "jsonParsed")
          return {
            result: {
              value: {
                owner: mintOwner,
                executable: false,
                data: {
                  parsed: {
                    type: mintType,
                    info: { decimals: 6, isInitialized: true },
                  },
                },
              },
            },
          };
        const string = (s: string) => {
          const n = Buffer.alloc(4);
          n.writeUInt32LE(s.length);
          return Buffer.concat([n, Buffer.from(s)]);
        };
        return {
          result: {
            value: noSolMetadata
              ? null
              : {
                  owner: METADATA_PROGRAM,
                  data: [
                    Buffer.concat([
                      Buffer.from([4]),
                      Buffer.alloc(32),
                      decodeBase58(MINT),
                      string("USD Coin"),
                      string("USDC"),
                    ]).toString("base64"),
                    "base64",
                  ],
                },
          },
        };
      }
      if (method === "eth_call") {
        const data = (params[0] as { data: string }).data;
        const signature = (name: string) => erc20.getFunction(name)!.selector;
        const selector = data.slice(0, 10);
        if (selector === signature("symbol"))
          return missingSymbol
            ? { result: "0x" }
            : { result: abi.encode(["string"], ["FIX"]) };
        if (selector === signature("name"))
          return { result: abi.encode(["string"], ["Fixture Token"]) };
        if (selector === signature("decimals"))
          return {
            result: missingDecimals ? "0x" : abi.encode(["uint8"], [6]),
          };
        if (selector === signature("totalSupply"))
          return { result: abi.encode(["uint256"], [1000000000n]) };
        if (selector === signature("factory"))
          return { result: abi.encode(["address"], [PANCAKE_FACTORY]) };
        if (selector === signature("WETH"))
          return { result: abi.encode(["address"], [WBNB]) };
        if (selector === signature("getPair"))
          return { result: abi.encode(["address"], [pool]) };
        if (selector === signature("getAmountsOut")) {
          if (poolReadError !== null)
            return {
              error: {
                code: poolReadError,
                message: "private upstream details",
              },
            };
          const [input] = erc20.decodeFunctionData(
            "getAmountsOut",
            data,
          ) as unknown as [bigint];
          return { result: abi.encode(["uint256[]"], [[input, 123456789n]]) };
        }
      }
      throw new Error(
        `Unexpected mocked method ${method}; never reach real RPC (${url.includes("example")})`,
      );
    },
  );
  const network = { json } as unknown as NetworkService;
  const rpc = new MarketRpcProvider(network);
  const tokens = new TokenRpcProvider(rpc);
  const pancake = new PancakeQuoteProvider(rpc);
  const routes = new MarketUnsignedRouteProvider();
  return {
    json,
    status,
    network,
    rpc,
    tokens,
    pancake,
    lookup: new MarketTokenService(rpc, tokens, network),
    quote: new MarketQuoteService(
      rpc,
      tokens,
      pancake,
      new JupiterQuoteProvider(network),
      routes,
      new LifiQuoteProvider(network, routes),
      connectedWallet,
    ),
    setLifi: (value: unknown, fly404 = false) => {
      lifi = value;
      flyUnavailable = fly404;
    },
    failLifi: (error: Error) => {
      lifiError = error;
    },
    setJupiter: (v: unknown) => {
      jupiter = v;
    },
    failJupiter: (v: Error) => {
      jupiterError = v;
    },
    setImage: (v: unknown) => {
      image = v;
    },
    setMetadataDown: () => {
      metadataDown = true;
    },
    setPool: (v: string) => {
      pool = v;
    },
    setCode: (v: string) => {
      code = v;
    },
    setChain: (v: string) => {
      chainId = v;
    },
    setGenesis: (v: string) => {
      genesis = v;
    },
    setMintOwner: (v: string) => {
      mintOwner = v;
    },
    setMintType: (v: string) => {
      mintType = v;
    },
    missingSymbol: () => {
      missingSymbol = true;
    },
    missingDecimals: () => {
      missingDecimals = true;
    },
    failPoolRead: (code: number) => {
      poolReadError = code;
    },
    noSolMetadata: () => {
      noSolMetadata = true;
    },
  };
}
