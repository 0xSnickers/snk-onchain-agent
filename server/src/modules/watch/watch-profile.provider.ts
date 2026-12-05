import { Injectable } from "@nestjs/common";
import { execFile } from "node:child_process";
import type { ActiveWatchChain } from "../../../../packages/contracts/src/watch";
import { imageUrl } from "../../common/image-url";

export interface WatchKolProfile {
  avatarUrl: string | null;
  twitterUsername: string | null;
  twitterName: string | null;
}

type ExecFn = (
  file: string,
  args: string[],
  options: {
    timeout: number;
    maxBuffer: number;
    env: NodeJS.ProcessEnv;
  },
  cb: (error: Error | null, stdout: string, stderr: string) => void,
) => void;

const cleanText = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  if ([...trimmed].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127))
    return null;
  return trimmed;
};

export function cleanTwitterUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const handle = value.trim().replace(/^@/, "");
  return /^[A-Za-z0-9_]{1,32}$/.test(handle) ? handle : null;
}

export function resolvePublicAvatarUrl(
  rawAvatar: unknown,
  twitterUsername: string | null,
): string | null {
  if (twitterUsername) {
    return imageUrl(`https://unavatar.io/x/${encodeURIComponent(twitterUsername)}`);
  }
  const safe = imageUrl(rawAvatar);
  if (!safe) return null;
  const host = new URL(safe).hostname.toLowerCase().replace(/\.$/, "");
  // gmgn.ai image URLs return Cloudflare 403 / CORP same-origin when embedded cross-origin.
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : safe;
}

/** Optional KOL profile enrichment via local allowlisted `gmgn-cli portfolio stats`.
 * Never logs raw CLI output or credentials, and never fails watched-wallet CRUD.
 */
@Injectable()
export class WatchProfileProvider {
  private queue: Promise<void> = Promise.resolve();
  private blockedUntil = 0;
  exec: ExecFn = execFile;

  lookup(
    chain: ActiveWatchChain,
    address: string,
  ): Promise<WatchKolProfile | null> {
    const task = this.queue.then(() => this.fetchProfile(chain, address));
    this.queue = task.then(
      () => undefined,
      () => undefined,
    );
    return task;
  }

  private fetchProfile(
    chain: ActiveWatchChain,
    address: string,
  ): Promise<WatchKolProfile | null> {
    if (this.blockedUntil > Date.now()) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.exec(
        process.env.GMGN_CLI_PATH || "gmgn-cli",
        [
          "portfolio",
          "stats",
          "--chain",
          chain === "solana" ? "sol" : "bsc",
          "--wallet",
          address,
          "--period",
          "7d",
          "--raw",
        ],
        {
          timeout: 15000,
          maxBuffer: 2 * 1024 * 1024,
          env: { ...process.env, GMGN_DEBUG: "" },
        },
        (error, stdout, stderr) => {
          if (error) {
            if (/429|RATE_LIMIT/.test(stderr || "")) {
              this.blockedUntil = Date.now() + 60_000;
            }
            resolve(null);
            return;
          }
          try {
            const parsed = JSON.parse(stdout) as Record<string, unknown>;
            const root =
              parsed?.code === 0 && parsed.data && typeof parsed.data === "object"
                ? (parsed.data as Record<string, unknown>)
                : parsed;
            const common =
              root?.common && typeof root.common === "object"
                ? (root.common as Record<string, unknown>)
                : null;
            if (!common) {
              resolve({ avatarUrl: null, twitterUsername: null, twitterName: null });
              return;
            }
            const twitterUsername = cleanTwitterUsername(common.twitter_username);
            const twitterName = cleanText(common.twitter_name, 64);
            const avatarUrl = resolvePublicAvatarUrl(
              common.avatar,
              twitterUsername,
            );
            resolve({ avatarUrl, twitterUsername, twitterName });
          } catch {
            resolve(null);
          }
        },
      );
    });
  }
}
