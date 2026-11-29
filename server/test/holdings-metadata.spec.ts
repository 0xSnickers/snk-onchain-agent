import { getAddress, id, zeroPadValue } from "ethers";
import { AppError } from "../src/common/http";
import { imageUrl } from "../src/common/image-url";
import {
  ipfsUrl,
  metadataImage,
  publicMetadataImage,
} from "../src/modules/wallet/holdings-metadata-uri";
import {
  abi,
  cid,
  dataJson,
  fixture,
  owner,
  token,
} from "./holdings-metadata.fixture";

describe("official NFT metadata images", () => {
  afterEach(() => jest.restoreAllMocks());
  it.each([
    `ipfs://${cid}/a.png`,
    `ipfs://ipfs/${cid}/a.png`,
    `/ipfs/${cid}/a.png`,
  ])("maps %s only to the approved HTTPS gateway", async (uri) => {
    const { service } = fixture({ uri: dataJson({ image: uri }) });
    const result = await service.resolve("bsc", owner, [{ address: token() }]);
    const value = result.images.get(token());
    expect(value).toBe(`https://ipfs.io/ipfs/${cid}/a.png`);
    expect(imageUrl(value)).toBe(value);
  });
  it("reads base64/percent JSON but discards inline SVG images and counts NFT assets", async () => {
    for (const uri of [
      dataJson({ image: "data:image/svg+xml;base64,PHN2Zy8+" }),
      "data:application/json," +
        encodeURIComponent(
          JSON.stringify({ image_url: "data:image/svg+xml,<svg/>" }),
        ),
    ]) {
      const { service } = fixture({ uri });
      const result = await service.resolve("bsc", owner, [
        { address: token() },
      ]);
      expect(result.images.get(token())).toBeNull();
      expect(result.dataSvgDiscarded).toBe(1);
      expect(result.failures).toEqual([]);
    }
  });
  it.each([
    "https://gmgn.ai./a",
    "https://img.gmgn.ai/a",
    "http://example.com/a",
    "https://user:pass@example.com/a",
    "data:image/png;base64,YQ==",
  ])("rejects unsafe image %s", async (image) => {
    const { service } = fixture({ uri: dataJson({ image }) });
    const result = await service.resolve("bsc", owner, [{ address: token() }]);
    expect(result.images.get(token())).toBeNull();
  });
  it("preserves a valid HTTPS image and reads alternate image keys", async () => {
    for (const key of ["image", "imageUrl", "image_url"]) {
      const { service } = fixture({
        uri: dataJson({ [key]: "https://cdn.example.com/logo.svg?a=1" }),
      });
      expect(
        (
          await service.resolve("bsc", owner, [{ address: token() }])
        ).images.get(token()),
      ).toBe("https://cdn.example.com/logo.svg?a=1");
    }
  });
  it("uses collection metadata without guessing a token ID", async () => {
    const { service, calls } = fixture({
      noOwned: true,
      collection: dataJson({ image: "https://example.com/collection.png" }),
    });
    expect(
      (await service.resolve("bsc", owner, [{ address: token() }])).images.get(
        token(),
      ),
    ).toBe("https://example.com/collection.png");
    expect(calls.map((call) => call.method)).toEqual(["contractURI"]);
    const missing = fixture({ noOwned: true });
    expect(
      (
        await missing.service.resolve("bsc", owner, [{ address: token() }])
      ).images.get(token()),
    ).toBeNull();
    expect(
      missing.calls.some((call) => ["tokenURI", "uri"].includes(call.method)),
    ).toBe(false);
  });
  it("ABI encodes interface bytes4 left aligned and never calls tokenURI for non-NFT contracts", async () => {
    const { service, calls, json } = fixture({
      call: (method) => (method === "supportsInterface" ? false : undefined),
    });
    await service.resolve("bsc", owner, [{ address: token() }]);
    const data = json.mock.calls
      .flatMap((call) => (Array.isArray(call[1]) ? call[1] : []))
      .map((row) => (row.params[0] as { data: string }).data);
    expect(data).toContain("0x01ffc9a780ac58cd" + "0".repeat(56));
    expect(calls.some((call) => call.method === "tokenURI")).toBe(false);
  });
  it("discovers receipt IDs then verifies current owner; stale transfers never authorize tokenURI", async () => {
    const txHash = "0x" + "12".repeat(32);
    const log = {
      address: token(),
      topics: [
        id("Transfer(address,address,uint256)"),
        zeroPadValue(token(9), 32),
        zeroPadValue(owner, 32),
        zeroPadValue("0x07", 32),
      ],
      data: "0x",
    };
    const found = fixture({
      noOwned: true,
      rpc: (request) =>
        request.method === "eth_getTransactionReceipt"
          ? { transactionHash: txHash, status: "0x1", logs: [log] }
          : undefined,
    });
    await found.service.resolve("bsc", owner, [{ address: token(), txHash }]);
    expect(
      found.calls.find((call) => call.method === "tokenURI")?.args,
    ).toEqual([7n]);
    const stale = fixture({
      noOwned: true,
      call: (method) => (method === "ownerOf" ? token(99) : undefined),
      rpc: (request) => (request.method === "eth_getLogs" ? [log] : undefined),
    });
    const result = await stale.service.resolve("bsc", owner, [
      { address: token() },
    ]);
    expect(result.images.get(token())).toBeNull();
    expect(stale.calls.some((call) => call.method === "tokenURI")).toBe(false);
  });
  it.each(["TransferSingle", "TransferBatch"])(
    "discovers ERC-1155 %s, checks balance and substitutes hex {id}",
    async (event) => {
      const encoded = abi.encodeEventLog(abi.getEvent(event)!, [
        token(8),
        token(9),
        owner,
        event === "TransferSingle" ? 7n : [7n],
        event === "TransferSingle" ? 1n : [1n],
      ]);
      const urls: string[] = [];
      const { service, calls } = fixture({
        erc1155: true,
        uri: `ipfs://${cid}/{id}.json`,
        rpc: (request) =>
          request.method === "eth_getLogs"
            ? [{ address: token(), ...encoded }]
            : undefined,
        http: async (url) => {
          urls.push(url);
          return { image: "https://example.com/1155.png" };
        },
      });
      const result = await service.resolve("bsc", owner, [
        { address: token() },
      ]);
      expect(result.images.get(token())).toBe("https://example.com/1155.png");
      expect(urls).toEqual([
        `https://ipfs.io/ipfs/${cid}/${"7".padStart(64, "0")}.json`,
      ]);
      expect(calls.find((call) => call.method === "balanceOf")?.args).toEqual([
        getAddress(owner),
        7n,
      ]);
      expect(calls.some((call) => call.method === "tokenURI")).toBe(false);
    },
  );
  it.each([429, 500, 503])(
    "retries IPFS metadata only on HTTP %i at dweb.link",
    async (status) => {
      const urls: string[] = [];
      const { network } = fixture({
        http: async (url) => {
          urls.push(url);
          if (url.includes("ipfs.io"))
            throw new AppError(
              "UPSTREAM_HTTP_ERROR",
              `Upstream HTTP ${status}`,
            );
          return { image: `ipfs://${cid}/image.png` };
        },
      });
      expect(
        (
          await metadataImage(
            network,
            `ipfs://${cid}/1`,
            AbortSignal.timeout(1000),
          )
        ).imageUrl,
      ).toBe(`https://ipfs.io/ipfs/${cid}/image.png`);
      expect(urls).toEqual([
        `https://ipfs.io/ipfs/${cid}/1`,
        `https://dweb.link/ipfs/${cid}/1`,
      ]);
    },
  );
  it.each(["Upstream HTTP 404", "Upstream request failed or timed out"])(
    "does not switch gateways for %s",
    async (message) => {
      const { network, json } = fixture({
        http: async () => {
          throw new AppError("UPSTREAM_UNAVAILABLE", message);
        },
      });
      await expect(
        metadataImage(network, `ipfs://${cid}/1`, AbortSignal.timeout(1000)),
      ).rejects.toThrow(message);
      expect(json).toHaveBeenCalledTimes(1);
    },
  );
  it("rejects malicious IPFS paths and keeps RPC/HTTP failures explicit", async () => {
    for (const path of ["/../a", "/%2e%2e/a", "/%2f..", "\\evil"])
      expect(ipfsUrl(`ipfs://${cid}${path}`)).toBeNull();
    expect(publicMetadataImage("https://gmgn.ai/a")).toBeNull();
    const { service } = fixture({
      uri: "https://example.com/metadata",
      http: async () => {
        throw new Error("secret");
      },
    });
    const result = await service.resolve("bsc", owner, [{ address: token() }]);
    expect(result.images.get(token())).toBeNull();
    expect(result.failures[0].code).toBe("HOLDINGS_METADATA_UNAVAILABLE");
    expect(JSON.stringify(result.failures)).not.toContain("secret");
  });
});
