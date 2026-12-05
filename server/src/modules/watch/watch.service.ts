import { Injectable, Optional } from "@nestjs/common";
import type { WatchedWallet as Row } from "@prisma/client";
import type {
  ActiveWatchChain,
  CreateWatchedWallet,
  UpdateWatchedWallet,
  WatchedWallet,
  WatchedWalletList,
  DeleteWatchedWallet,
} from "../../../../packages/contracts/src/watch";
import { imageUrl } from "../../common/image-url";
import { watchAddress } from "./watch-address";
import { WatchAddressGuard } from "./watch-address-guard";
import { WatchProfileProvider } from "./watch-profile.provider";
import { WatchRealtimeService } from "./watch-realtime.service";
import { WatchRepository } from "./watch.repository";

@Injectable()
export class WatchService {
  private readonly enriching = new Set<string>();

  constructor(
    private readonly repository: WatchRepository,
    @Optional() private readonly realtime?: WatchRealtimeService,
    @Optional() private readonly profiles?: WatchProfileProvider,
    @Optional() private readonly addressGuard?: WatchAddressGuard,
  ) {}

  async list(chain: ActiveWatchChain): Promise<WatchedWalletList> {
    const rows = await this.repository.list(chain);
    if (process.env.NODE_ENV !== "test" && this.profiles) {
      for (const row of rows) {
        if (!row.profileFetchedAt) void this.enrichProfile(row);
      }
    }
    return {
      chain,
      items: rows.map(view),
      limit: 100,
    };
  }

  async create(input: CreateWatchedWallet): Promise<WatchedWallet> {
    const normalized = watchAddress(input.chain, input.address);
    if (process.env.NODE_ENV !== "test") {
      await this.addressGuard?.assertWalletAddress(
        input.chain,
        normalized.address,
      );
    }
    const row = await this.repository.create({
      chain: input.chain,
      ...normalized,
      label: text(input.label),
      note: text(input.note),
    });
    void this.realtime?.syncChain(input.chain);
    if (process.env.NODE_ENV !== "test" && this.profiles) {
      void this.enrichProfile(row);
    }
    return view(row);
  }

  async enrichProfile(row: Row): Promise<void> {
    if (!this.profiles || this.enriching.has(row.id)) return;
    this.enriching.add(row.id);
    try {
      const profile = await this.profiles.lookup(
        row.chain as ActiveWatchChain,
        row.address,
      );
      if (!profile) return;
      await this.repository.updateProfile(row.id, {
        ...profile,
        fillLabelIfEmpty: !row.label ? profile.twitterName : null,
      });
    } catch {
      // Optional KOL profile enrichment must never disrupt watched-wallet operations.
    } finally {
      this.enriching.delete(row.id);
    }
  }

  async update(id: string, input: UpdateWatchedWallet): Promise<WatchedWallet> {
    const data: UpdateWatchedWallet = {};
    if (input.label !== undefined) data.label = text(input.label);
    if (input.note !== undefined) data.note = text(input.note);
    return view(await this.repository.update(id, data));
  }

  async delete(id: string): Promise<DeleteWatchedWallet> {
    await this.repository.delete(id);
    void this.realtime?.syncChain("solana");
    void this.realtime?.syncChain("bsc");
    return { id, deleted: true };
  }
}

function text(value?: string | null) {
  return value?.trim() || null;
}

function safeAvatar(value?: string | null) {
  const safe = imageUrl(value);
  if (!safe) return null;
  const host = new URL(safe).hostname.toLowerCase().replace(/\.$/, "");
  return host === "gmgn.ai" || host.endsWith(".gmgn.ai") ? null : safe;
}

function view(row: Row): WatchedWallet {
  return {
    id: row.id,
    chain: row.chain as ActiveWatchChain,
    address: row.address,
    addressNormalized: row.addressNormalized,
    label: row.label,
    note: row.note,
    avatarUrl: safeAvatar(row.avatarUrl),
    twitterUsername: row.twitterUsername ?? null,
    twitterName: row.twitterName ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
