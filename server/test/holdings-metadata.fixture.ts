import { Interface } from "ethers";
import { NetworkService } from "../src/common/network.service";
import { HoldingsMetadataProvider } from "../src/modules/wallet/holdings-metadata.provider";

export const owner = "0x" + "ab".repeat(20);
export const token = (index = 1) => "0x" + index.toString(16).padStart(40, "0");
export const cid =
  "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3udh3zqp5v24l6k3uyxg6l4qe";
export const abi = new Interface([
  "function contractURI() view returns(string)",
  "function tokenURI(uint256) view returns(string)",
  "function uri(uint256) view returns(string)",
  "function supportsInterface(bytes4) view returns(bool)",
  "function tokenOfOwnerByIndex(address,uint256) view returns(uint256)",
  "function tokensOfOwner(address) view returns(uint256[])",
  "function ownerOf(uint256) view returns(address)",
  "function balanceOf(address,uint256) view returns(uint256)",
  "event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)",
  "event TransferBatch(address indexed operator,address indexed from,address indexed to,uint256[] ids,uint256[] values)",
]);
export const dataJson = (body: unknown) =>
  "data:application/json;base64," +
  Buffer.from(JSON.stringify(body)).toString("base64");
export interface Request {
  id: number;
  method: string;
  params: unknown[];
}
export function fixture(
  options: {
    collection?: string;
    uri?: string;
    erc1155?: boolean;
    noOwned?: boolean;
    call?: (
      method: string,
      args: readonly unknown[],
      address: string,
    ) => unknown;
    rpc?: (request: Request) => unknown;
    http?: (url: string, signal?: AbortSignal) => Promise<unknown>;
  } = {},
) {
  const calls: { method: string; args: readonly unknown[]; address: string }[] =
    [];
  const json = jest.fn(
    async (
      url: string,
      body?: unknown,
      _headers?: unknown,
      signal?: AbortSignal,
    ) => {
      if (!Array.isArray(body)) return options.http?.(url, signal) ?? {};
      return Promise.all(
        (body as Request[]).map(async (request) => {
          if (request.method !== "eth_call")
            return {
              id: request.id,
              result:
                options.rpc?.(request) ??
                (request.method === "eth_getLogs"
                  ? []
                  : request.method === "eth_blockNumber"
                    ? "0x123456"
                    : null),
            };
          const { data, to } = request.params[0] as {
            data: string;
            to: string;
          };
          const parsed = abi.parseTransaction({ data })!;
          calls.push({
            method: parsed.name,
            args: [...parsed.args],
            address: to,
          });
          let result = options.call?.(parsed.name, [...parsed.args], to);
          if (result === undefined) {
            switch (parsed.name) {
              case "contractURI":
                result = options.collection ?? null;
                break;
              case "supportsInterface":
                result =
                  parsed.args[0] ===
                  (options.erc1155 ? "0xd9b67a26" : "0x80ac58cd");
                break;
              case "tokenOfOwnerByIndex":
                result = options.noOwned ? null : 42n;
                break;
              case "tokensOfOwner":
                result = null;
                break;
              case "ownerOf":
                result = owner;
                break;
              case "balanceOf":
                result = options.noOwned ? 0n : 1n;
                break;
              case "tokenURI":
              case "uri":
                result =
                  options.uri ??
                  dataJson({ image: "https://example.com/nft.png" });
                break;
            }
          }
          return result === null
            ? {
                id: request.id,
                error: { code: 3, message: "execution reverted" },
              }
            : {
                id: request.id,
                result: abi.encodeFunctionResult(parsed.name, [result]),
              };
        }),
      );
    },
  );
  const network = { json } as unknown as NetworkService;
  return {
    service: new HoldingsMetadataProvider(network),
    network,
    json,
    calls,
  };
}
