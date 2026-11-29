import { AppError } from "../../common/http";
import { NetworkService } from "../../common/network.service";

const RPC = "https://bsc-dataseed.binance.org";
type Reply = {
  id: number;
  result?: unknown;
  error?: { code?: number; message?: string };
};
type Job = {
  id: number;
  method: string;
  params: unknown[];
  signal: AbortSignal;
  resolve: (value: unknown) => void;
  reject: (error: unknown) => void;
};

/** Read-only JSON-RPC, batched across NFT pipelines, including concurrent requests. */
export class HoldingsMetadataRpc {
  private queue: Job[] = [];
  private active = 0;
  private scheduled = false;
  private sequence = 0;
  constructor(private readonly network: NetworkService) {}

  read<T>(method: string, params: unknown[], signal: AbortSignal): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      if (signal.aborted || this.queue.length >= 2000) {
        reject(unavailable("HOLDINGS_METADATA_TIMEOUT"));
        return;
      }
      this.queue.push({
        id: ++this.sequence,
        method,
        params,
        signal,
        resolve: (value) => resolve(value as T),
        reject,
      });
      this.schedule();
    });
  }

  private schedule() {
    if (this.scheduled) return;
    this.scheduled = true;
    setImmediate(() => {
      this.scheduled = false;
      while (this.active < 2 && this.queue.length) {
        const jobs = this.queue.splice(0, 20).filter((job) => {
          if (!job.signal.aborted) return true;
          job.reject(unavailable("HOLDINGS_METADATA_TIMEOUT"));
          return false;
        });
        if (jobs.length) void this.batch(jobs);
      }
    });
  }

  private async batch(jobs: Job[]) {
    this.active++;
    try {
      // Each batch has a hard bound; caller deadlines are checked before/after dispatch.
      const replies = await this.network.json<Reply[]>(
        RPC,
        jobs.map(({ id, method, params }) => ({
          jsonrpc: "2.0",
          id,
          method,
          params,
        })),
        {},
        AbortSignal.timeout(2000),
      );
      if (!Array.isArray(replies)) throw unavailable();
      if (
        replies.length === 1 &&
        replies[0].id == null &&
        replies[0].error?.code === -32005
      ) {
        for (const job of jobs)
          job.reject(unavailable("HOLDINGS_METADATA_RATE_LIMITED"));
        return;
      }
      const byId = new Map(replies.map((reply) => [reply.id, reply]));
      for (const job of jobs) {
        const reply = byId.get(job.id);
        if (job.signal.aborted)
          job.reject(unavailable("HOLDINGS_METADATA_TIMEOUT"));
        else if (!reply || reply.error || reply.result === undefined) {
          // Reverting optional methods are absence, not an upstream outage.
          const revert =
            reply?.error &&
            (reply.error.code === 3 ||
              /execution reverted/i.test(reply.error.message ?? ""));
          job.reject(
            unavailable(
              reply?.error?.code === -32005
                ? "HOLDINGS_METADATA_RATE_LIMITED"
                : revert
                  ? "HOLDINGS_METADATA_REVERT"
                  : "HOLDINGS_METADATA_RPC_ERROR",
            ),
          );
        } else job.resolve(reply.result);
      }
    } catch {
      for (const job of jobs) job.reject(unavailable());
    } finally {
      this.active--;
      this.schedule();
    }
  }
}

export function unavailable(code = "HOLDINGS_METADATA_UNAVAILABLE") {
  return new AppError(code, "Official NFT image metadata unavailable", 502);
}
