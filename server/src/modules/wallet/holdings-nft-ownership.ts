import { Interface, id, zeroPadValue } from "ethers";
import { AppError } from "../../common/http";
import { HoldingsMetadataRpc, unavailable } from "./holdings-metadata-rpc";

const ABI = new Interface([
  "function supportsInterface(bytes4) view returns (bool)",
  "function tokenOfOwnerByIndex(address,uint256) view returns (uint256)",
  "function tokensOfOwner(address) view returns (uint256[])",
  "function ownerOf(uint256) view returns (address)",
  "function balanceOf(address,uint256) view returns (uint256)",
  "function contractURI() view returns (string)",
  "function tokenURI(uint256) view returns (string)",
  "function uri(uint256) view returns (string)",
  "event TransferSingle(address indexed operator,address indexed from,address indexed to,uint256 id,uint256 value)",
  "event TransferBatch(address indexed operator,address indexed from,address indexed to,uint256[] ids,uint256[] values)",
]);
const TRANSFER = id("Transfer(address,address,uint256)");
const SINGLE = id("TransferSingle(address,address,address,uint256,uint256)");
const BATCH = id("TransferBatch(address,address,address,uint256[],uint256[])");
interface Log {
  address: string;
  topics: string[];
  data: string;
  removed?: boolean;
}

export class HoldingsNftOwnership {
  constructor(private readonly rpc: HoldingsMetadataRpc) {}

  async call(
    address: string,
    method: string,
    args: unknown[],
    signal: AbortSignal,
  ) {
    const result = await this.rpc
      .read<string>(
        "eth_call",
        [{ to: address, data: ABI.encodeFunctionData(method, args) }, "latest"],
        signal,
      )
      .catch((error: unknown) => {
        if (
          error instanceof AppError &&
          error.code === "HOLDINGS_METADATA_REVERT"
        )
          return "0x";
        throw error;
      });
    if (result === "0x") return null;
    try {
      return ABI.decodeFunctionResult(method, result)[0] as unknown;
    } catch {
      throw unavailable("HOLDINGS_METADATA_INVALID_RPC");
    }
  }

  async discover(
    address: string,
    owner: string,
    txHash: string | undefined,
    signal: AbortSignal,
  ) {
    // ethers encodes bytes4 left-aligned, unlike uint256/address ABI arguments.
    const [erc721, erc1155] = await Promise.all([
      this.call(address, "supportsInterface", ["0x80ac58cd"], signal),
      this.call(address, "supportsInterface", ["0xd9b67a26"], signal),
    ]);
    if (erc721 !== true && erc1155 !== true) return null;
    const standard = erc721 === true ? "721" : "1155";
    if (standard === "721") {
      const first = await this.call(
        address,
        "tokenOfOwnerByIndex",
        [owner, 0],
        signal,
      );
      if (
        typeof first === "bigint" &&
        (await this.owned(address, owner, first, standard, signal))
      )
        return { tokenId: first.toString(), standard };
      const ids = await this.call(address, "tokensOfOwner", [owner], signal);
      if (Array.isArray(ids)) {
        for (const token of ids.slice(0, 8))
          if (
            typeof token === "bigint" &&
            (await this.owned(address, owner, token, standard, signal))
          )
            return { tokenId: token.toString(), standard };
      }
    }
    // Imported transaction hashes are hints only. Read actual receipt logs and
    // verify current ownership; never trust ledger qty, a guessed ID or an old transfer.
    let candidates: bigint[] = [];
    if (txHash && /^0x[0-9a-f]{64}$/i.test(txHash)) {
      const receipt = await this.rpc.read<{
        transactionHash: string;
        status: string;
        logs: Log[];
      } | null>("eth_getTransactionReceipt", [txHash], signal);
      if (
        receipt?.status === "0x1" &&
        receipt.transactionHash.toLowerCase() === txHash.toLowerCase() &&
        Array.isArray(receipt.logs)
      )
        candidates = this.ids(receipt.logs, address, owner, standard);
    }
    for (const token of candidates.slice(0, 8))
      if (await this.owned(address, owner, token, standard, signal))
        return { tokenId: token.toString(), standard };

    // Bounded recent window, not an assertion of complete historical coverage.
    const block = BigInt(
      await this.rpc.read<string>("eth_blockNumber", [], signal),
    );
    const logs = await this.rpc.read<Log[]>(
      "eth_getLogs",
      [
        {
          address,
          fromBlock: "0x" + (block > 4999n ? block - 4999n : 0n).toString(16),
          toBlock: "0x" + block.toString(16),
          topics:
            standard === "721"
              ? [TRANSFER, null, zeroPadValue(owner, 32)]
              : [[SINGLE, BATCH], null, null, zeroPadValue(owner, 32)],
        },
      ],
      signal,
    );
    if (!Array.isArray(logs))
      throw unavailable("HOLDINGS_METADATA_INVALID_RPC");
    for (const token of this.ids(logs, address, owner, standard).slice(0, 8))
      if (await this.owned(address, owner, token, standard, signal))
        return { tokenId: token.toString(), standard };
    return null;
  }

  private async owned(
    address: string,
    owner: string,
    token: bigint,
    standard: string,
    signal: AbortSignal,
  ) {
    const value = await this.call(
      address,
      standard === "721" ? "ownerOf" : "balanceOf",
      standard === "721" ? [token] : [owner, token],
      signal,
    );
    return standard === "721"
      ? typeof value === "string" && value.toLowerCase() === owner.toLowerCase()
      : typeof value === "bigint" && value > 0n;
  }

  private ids(
    logs: Log[],
    address: string,
    owner: string,
    standard: string,
  ): bigint[] {
    const ids = new Set<bigint>();
    for (const log of logs.slice(-128).reverse()) {
      if (
        log.removed ||
        log.address?.toLowerCase() !== address.toLowerCase() ||
        !Array.isArray(log.topics)
      )
        continue;
      try {
        if (
          standard === "721" &&
          log.topics.length === 4 &&
          log.topics[0] === TRANSFER &&
          log.topics[2].toLowerCase() === zeroPadValue(owner, 32).toLowerCase()
        )
          ids.add(BigInt(log.topics[3]));
        else if (
          standard === "1155" &&
          log.topics[3]?.toLowerCase() === zeroPadValue(owner, 32).toLowerCase()
        ) {
          const parsed = ABI.parseLog(log);
          if (parsed?.name === "TransferSingle" && parsed.args[4] > 0n)
            ids.add(parsed.args[3] as bigint);
          else if (parsed?.name === "TransferBatch")
            for (const token of (parsed.args[3] as bigint[]).slice(0, 8))
              ids.add(token);
        }
      } catch {
        throw unavailable("HOLDINGS_METADATA_INVALID_RPC");
      }
    }
    return [...ids];
  }
}
