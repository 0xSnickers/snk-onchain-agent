import { Injectable } from "@nestjs/common";
import { execFile } from "node:child_process";
import { AppError } from "../../common/http";
import { Command, WalletInput, commandArgs } from "./command-args";
import { agentEnv } from "../../config/agent-env";
import { walletMessage } from "./baw-error";
export type { Command } from "./command-args";
@Injectable()
export class BawService {
  private readonly reads = new Map<string, Promise<unknown>>();

  run<T = Record<string, unknown>>(
    command: Command,
    input?: string | WalletInput,
    signal?: AbortSignal,
  ): Promise<T> {
    const args = commandArgs(command, input);
    // Never share a state-changing command or one caller's cancellation signal.
    const shared = !signal && (command === "status" || command === "address");
    const key = JSON.stringify(args);
    const auth = ["signin", "verify", "signout"].includes(command);
    if (auth) this.reads.clear();
    const existing = shared ? this.reads.get(key) : undefined;
    if (existing) return existing as Promise<T>;
    const pending = this.execute<T>(command, args, signal).finally(() => {
      if (auth) this.reads.clear();
      if (this.reads.get(key) === pending) this.reads.delete(key);
    });
    if (shared) this.reads.set(key, pending);
    return pending;
  }

  private execute<T>(
    command: Command,
    args: string[],
    signal?: AbortSignal,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      execFile(
        agentEnv.bawPath,
        args,
        {
          timeout: command === "verify" ? 310000 : 25000,
          maxBuffer: 2 * 1024 * 1024,
          signal,
        },
        (error, stdout) => {
          // Do not log stdout/stderr: auth results can contain session credentials.
          try {
            const result = JSON.parse(stdout) as {
              success: boolean;
              data: T;
              error?: { name?: string; message?: string };
            };
            if (result.success === false)
              return reject(
                new AppError(
                  /^[A-Z][A-Z0-9_]{0,79}$/.test(result.error?.name || "")
                    ? result.error!.name!
                    : "WALLET_ERROR",
                  walletMessage(result.error?.message),
                ),
              );
            if (error || result.success !== true || result.data == null)
              throw new Error("Invalid command result");
            resolve(result.data);
          } catch {
            reject(
              new AppError(
                "WALLET_UNAVAILABLE",
                error && "code" in error && error.code === "ENOENT"
                  ? "baw CLI is not installed"
                  : "Wallet command timed out or returned invalid JSON",
              ),
            );
          }
        },
      );
    });
  }
}
