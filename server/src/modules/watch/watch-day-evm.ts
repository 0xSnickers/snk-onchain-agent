import { Injectable } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { WatchRpcProvider, watchFailure } from "./watch-rpc.provider";
import { WatchEvmAdapter } from "./watch-evm.adapter";
import { collectEvmAlchemyRange } from "./watch-evm-alchemy";
import type { DayResult } from "./watch-day-solana";

const hex = (n: bigint) => "0x" + n.toString(16);

@Injectable()
export class WatchDayEvm {
  private chainIdVerified = false;
  constructor(
    private readonly rpc: WatchRpcProvider,
    private readonly evm: WatchEvmAdapter,
  ) {}
  async collect(
    address: string,
    from: Date,
    to: Date,
    cursor: Prisma.JsonValue,
  ): Promise<DayResult> {
    if (process.env.NODE_ENV === "test" || !this.chainIdVerified) {
      if ((await this.rpc.read("bsc", "eth_chainId", [])) !== "0x38")
        throw watchFailure("WATCH_RPC_CHAIN_MISMATCH");
      this.chainIdVerified = true;
    }
    const state = (cursor ?? {}) as Record<string, string>;
    let next = state.nextBlock ? BigInt(state.nextBlock) : undefined;
    let end = state.endBlock ? BigInt(state.endBlock) : undefined;
    let through = state.through;
    if (end === undefined) {
      const latest = await this.rpc.read<string>("bsc", "eth_blockNumber", []);
      if (!/^0x[0-9a-f]+$/i.test(latest)) throw watchFailure();
      const safe = BigInt(latest) > 64n ? BigInt(latest) - 64n : 0n;
      const times = new Map<bigint, number>();
      const time = async (height: bigint) => {
        if (times.has(height)) return times.get(height)!;
        const block = await this.rpc.read<{ timestamp: string } | null>(
          "bsc",
          "eth_getBlockByNumber",
          [hex(height), false],
        );
        if (!block || !/^0x[0-9a-f]+$/i.test(block.timestamp))
          throw watchFailure("WATCH_RPC_DATA_UNAVAILABLE");
        const seconds = Number(BigInt(block.timestamp));
        if (!Number.isSafeInteger(seconds) || seconds < 0 || seconds > 8640000000000)
          throw watchFailure();
        times.set(height, seconds * 1000);
        return seconds * 1000;
      };
      const safeTime = await time(safe);
      const secPerBlock =
        safe > 1000n
          ? Math.max(0.2, (safeTime - (await time(safe - 1000n))) / 1000 / 1000)
          : null;
      // Bracketed binary search: jumps close to target timestamp before bisecting.
      const lowerBound = async (timestamp: number) => {
        if (timestamp > safeTime) return safe + 1n;
        let lo = 0n,
          hi = safe + 1n;
        if (secPerBlock !== null && safeTime > timestamp) {
          const estDelta = BigInt(
            Math.max(1, Math.round((safeTime - timestamp) / 1000 / secPerBlock)),
          );
          let guess = safe > estDelta ? safe - estDelta : 0n;
          let step = estDelta / 8n + 64n;
          if ((await time(guess)) < timestamp) {
            lo = guess + 1n;
            while (guess + step <= safe) {
              guess += step;
              if ((await time(guess)) >= timestamp) {
                hi = guess;
                break;
              }
              lo = guess + 1n;
              step *= 2n;
            }
          } else {
            hi = guess;
            while (guess > 0n) {
              const prev = guess > step ? guess - step : 0n;
              if ((await time(prev)) < timestamp) {
                lo = prev + 1n;
                break;
              }
              hi = prev;
              guess = prev;
              step *= 2n;
            }
          }
        }
        while (lo < hi) {
          const mid = (lo + hi) / 2n;
          if ((await time(mid)) < timestamp) lo = mid + 1n;
          else hi = mid;
        }
        return lo;
      };
      next ??= await lowerBound(from.getTime());
      end = await lowerBound(to.getTime());
      through = new Date(Math.min(to.getTime(), safeTime + 1000)).toISOString();
    }
    if (next === undefined) throw watchFailure();

    const useAlchemy = Boolean(this.rpc.supportsAlchemy?.("bsc"));
    if (useAlchemy) {
      if (next >= end) {
        return {
          events: [],
          complete: true,
          coveredThrough: new Date(through!),
          cursor: { nextBlock: next.toString() },
        };
      }
      const res = await collectEvmAlchemyRange(this.rpc, address, next, end - 1n);
      const nextBlock = res.truncated ? res.lastBlock + 1n : end;
      const complete = !res.truncated && nextBlock >= end;
      return {
        events: res.events.filter((e) => e.blockTime >= from && e.blockTime < to),
        complete,
        coveredThrough: new Date(through!),
        cursor: complete
          ? { nextBlock: nextBlock.toString() }
          : {
              nextBlock: nextBlock.toString(),
              endBlock: end.toString(),
              through,
            },
      };
    }

    const stop = next + 9n < end - 1n ? next + 9n : end - 1n;
    const events = next < end ? await this.evm.collectRange(address, next, stop) : [];
    const nextBlock = next < end ? stop + 1n : next;
    const complete = nextBlock >= end;
    return {
      events: events.filter((e) => e.blockTime >= from && e.blockTime < to),
      complete,
      coveredThrough: new Date(through!),
      cursor: complete
        ? { nextBlock: nextBlock.toString() }
        : {
            nextBlock: nextBlock.toString(),
            endBlock: end.toString(),
            through,
          },
    };
  }
}
