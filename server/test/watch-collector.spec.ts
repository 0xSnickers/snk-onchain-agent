import { WatchCollectorService } from "../src/modules/watch/watch-collector.service";
import {
  WatchCollectionRepository,
  retryDelay,
} from "../src/modules/watch/watch-collection.repository";
import { WatchSolanaAdapter } from "../src/modules/watch/watch-solana.adapter";
import { WatchEvmAdapter } from "../src/modules/watch/watch-evm.adapter";
import { watchFailure } from "../src/modules/watch/watch-rpc.provider";
describe("watch scheduler durable completion and failure separation", () => {
  function fixture() {
    const job = {
      walletId: "wallet",
      leaseToken: "lease",
      attempts: 2,
      cursor: { head: "old" },
      wallet: { chain: "solana", address: "public" },
    };
    const jobs = {
      claim: jest.fn().mockResolvedValue(job),
      complete: jest.fn().mockResolvedValue(true),
      fail: jest.fn().mockResolvedValue(undefined),
    };
    const solana = {
      collect: jest.fn().mockResolvedValue({
        events: [],
        cursor: { head: "new" },
        catchUp: false,
      }),
    };
    const evm = { collect: jest.fn() };
    const service = new WatchCollectorService(
      jobs as unknown as WatchCollectionRepository,
      evm as unknown as WatchEvmAdapter,
      solana as unknown as WatchSolanaAdapter,
    );
    return { service, jobs, solana, evm };
  }
  it.each([
    "WATCH_RPC_RATE_LIMITED",
    "WATCH_RPC_DATA_UNAVAILABLE",
    "WATCH_RPC_ERROR",
  ])(
    "only commits after successful address-only collection, not after %s",
    async (code) => {
      const { service, jobs, solana, evm } = fixture();
      solana.collect.mockRejectedValueOnce(watchFailure(code));
      await service.tick();
      expect(jobs.complete).not.toHaveBeenCalled();
      expect(jobs.fail).toHaveBeenCalledWith("wallet", "lease", 2, code);
      await service.tick();
      expect(solana.collect).toHaveBeenLastCalledWith("public", {
        head: "old",
      });
      expect(evm.collect).not.toHaveBeenCalled();
      expect(jobs.complete).toHaveBeenCalledWith("wallet", "lease", "solana", {
        events: [],
        cursor: { head: "new" },
        catchUp: false,
      });
    },
  );
  it("records local storage failure separately and caps exponential backoff", async () => {
    const { service, jobs } = fixture();
    jobs.complete.mockRejectedValueOnce(new Error("private storage details"));
    await service.tick();
    expect(jobs.fail).toHaveBeenCalledWith(
      "wallet",
      "lease",
      2,
      "WATCH_STORAGE_ERROR",
    );
    expect([0, 1, 2, 6, 100].map(retryDelay)).toEqual([
      15000, 30000, 60000, 900000, 900000,
    ]);
    jobs.claim.mockResolvedValueOnce(null);
    jobs.complete.mockClear();
    await service.tick();
    expect(jobs.complete).not.toHaveBeenCalled();
  });
});
