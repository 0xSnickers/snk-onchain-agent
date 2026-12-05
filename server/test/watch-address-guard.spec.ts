import { WatchAddressGuard } from "../src/modules/watch/watch-address-guard";
import type { WatchRpcProvider } from "../src/modules/watch/watch-rpc.provider";

describe("WatchAddressGuard on-chain wallet vs token/contract check", () => {
  const makeGuard = (
    readImpl: (chain: string, method: string, params: unknown[]) => Promise<unknown>,
    config: string | null = null,
  ) =>
    new WatchAddressGuard({
      configuration: jest.fn().mockReturnValue(config),
      read: jest.fn(readImpl),
    } as unknown as WatchRpcProvider);

  it("rejects Solana SPL token mints and programs/PDAs, while allowing System Program and unfunded wallets", async () => {
    const tokenMint = "6XGHv8KvqJg5Kekr8zydwmpHrJhWSARJZKJNTHJ97UyQ";
    const guardMint = makeGuard(async () => ({
      value: {
        owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
        executable: false,
        data: { parsed: { type: "mint" } },
      },
    }));
    await expect(guardMint.assertWalletAddress("solana", tokenMint)).rejects.toMatchObject({
      code: "WATCH_ADDRESS_IS_TOKEN",
      status: 400,
    });

    // Token-2022 mint
    const guardT22 = makeGuard(async () => ({
      value: {
        owner: "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
        executable: false,
        data: { parsed: { type: "mint" } },
      },
    }));
    await expect(guardT22.assertWalletAddress("solana", tokenMint)).rejects.toMatchObject({
      code: "WATCH_ADDRESS_IS_TOKEN",
      status: 400,
    });

    // Program or pool PDA
    const guardProgram = makeGuard(async () => ({
      value: {
        owner: "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P",
        executable: false,
      },
    }));
    await expect(guardProgram.assertWalletAddress("solana", tokenMint)).rejects.toMatchObject({
      code: "WATCH_ADDRESS_NOT_WALLET",
      status: 400,
    });

    // Funded System Program wallet -> allowed
    const guardWallet = makeGuard(async () => ({
      value: { owner: "11111111111111111111111111111111", executable: false },
    }));
    await expect(
      guardWallet.assertWalletAddress("solana", "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6"),
    ).resolves.toBeUndefined();

    // Unfunded brand-new wallet (value: null) -> allowed
    const guardUnfunded = makeGuard(async () => ({ value: null }));
    await expect(
      guardUnfunded.assertWalletAddress("solana", "8deJ9xeUvXSJwicYptA9mHsU2rN2pDx37KWzkDkEXhU6"),
    ).resolves.toBeUndefined();
  });

  it("distinguishes BSC ERC-20 tokens, generic smart contracts, EOAs, and EIP-7702 wallets", async () => {
    const word = (n: bigint) => "0x" + n.toString(16).padStart(64, "0");
    // BSC ERC-20 Meme Token -> WATCH_ADDRESS_IS_TOKEN
    const guardToken = makeGuard(async (_c, method, params) => {
      if (method === "eth_getCode") return "0x363d3d373d3d3d363d73";
      if (method === "eth_call") {
        const { data } = params[0] as { data: string };
        if (data === "0x18160ddd") return word(1_000_000_000n * 10n ** 18n);
        if (data === "0x313ce567") return word(18n);
      }
      return "0x";
    });
    await expect(
      guardToken.assertWalletAddress("bsc", "0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777"),
    ).rejects.toMatchObject({ code: "WATCH_ADDRESS_IS_TOKEN", status: 400 });

    // BSC generic smart contract (e.g. Router without ERC-20 decimals/totalSupply) -> WATCH_ADDRESS_NOT_WALLET
    const guardContract = makeGuard(async (_c, method) => {
      if (method === "eth_getCode") return "0x6080604052";
      throw new Error("execution reverted");
    });
    await expect(
      guardContract.assertWalletAddress("bsc", "0x10ed43c718714eb63d5aa57b78b54704e256024e"),
    ).rejects.toMatchObject({ code: "WATCH_ADDRESS_NOT_WALLET", status: 400 });

    const guardEoa = makeGuard(async () => "0x");
    await expect(
      guardEoa.assertWalletAddress("bsc", "0xfB4E4Fa492217D8401aa9e893C78707B61923953"),
    ).resolves.toBeUndefined();

    const guard7702 = makeGuard(async () => "0xef0100" + "1".repeat(40));
    await expect(
      guard7702.assertWalletAddress("bsc", "0xfB4E4Fa492217D8401aa9e893C78707B61923953"),
    ).resolves.toBeUndefined();

    // Fails open when RPC is unset or transiently throws
    const guardUnset = makeGuard(async () => {
      throw new Error("should not call");
    }, "WATCH_RPC_UNSET");
    await expect(
      guardUnset.assertWalletAddress("bsc", "0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777"),
    ).resolves.toBeUndefined();
  });
});
