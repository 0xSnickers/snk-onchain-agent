import { Injectable } from "@nestjs/common";
import type {
  ScannerAlertItem,
  ScannerAlertKind,
  ScannerChain,
  ScannerSignalState,
  ScannerTier,
} from "../../../../packages/contracts/src/scanner";
import { PrismaService } from "../../prisma/prisma.service";
import type { PendingScannerAlert } from "./scanner-alerts";

const ALERT_COOLDOWN_MS = 30 * 60_000;

@Injectable()
export class ScannerAlertsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async recordWithCooldown(
    alerts: PendingScannerAlert[],
    now: Date,
  ): Promise<number> {
    if (alerts.length === 0) return 0;
    const cutoff = new Date(now.getTime() - ALERT_COOLDOWN_MS);
    const signalIds = [...new Set(alerts.map((a) => a.signalId))];

    const recent = await this.prisma.scannerAlert.findMany({
      where: {
        signalId: { in: signalIds },
        createdAt: { gte: cutoff },
      },
      select: { signalId: true, kind: true },
    });
    const recentKeys = new Set(recent.map((r) => `${r.signalId}:${r.kind}`));

    const fresh = alerts.filter(
      (a) => !recentKeys.has(`${a.signalId}:${a.kind}`),
    );
    if (fresh.length === 0) return 0;

    const res = await this.prisma.scannerAlert.createMany({
      data: fresh.map((a) => ({
        chain: a.chain,
        signalId: a.signalId,
        tokenAddress: a.tokenAddress,
        symbol: a.symbol,
        kind: a.kind,
        fromState: a.fromState,
        toState: a.toState,
        tier: a.tier,
        priceUsd: a.priceUsd,
        maxPositionUsd: a.maxPositionUsd,
        reason: a.reason,
        createdAt: now,
      })),
    });
    return res.count;
  }

  async listRecent(
    chain: ScannerChain,
    limit = 12,
  ): Promise<ScannerAlertItem[]> {
    const rows = await this.prisma.scannerAlert.findMany({
      where: { chain },
      orderBy: [{ createdAt: "desc" }],
      take: limit,
    });
    return rows.map((r) => ({
      id: r.id,
      chain: r.chain as ScannerChain,
      signalId: r.signalId,
      tokenAddress: r.tokenAddress,
      symbol: r.symbol,
      kind: r.kind as ScannerAlertKind,
      fromState: r.fromState as ScannerSignalState,
      toState: r.toState as ScannerSignalState,
      tier: r.tier as ScannerTier,
      priceUsd: r.priceUsd,
      maxPositionUsd: r.maxPositionUsd,
      reason: r.reason,
      createdAt: r.createdAt.toISOString(),
      readAt: r.readAt?.toISOString() ?? null,
    }));
  }

  async countUnread(chain: ScannerChain): Promise<number> {
    return this.prisma.scannerAlert.count({
      where: { chain, readAt: null },
    });
  }

  async markRead(id: string): Promise<{ read: true }> {
    await this.prisma.scannerAlert.updateMany({
      where: { id, readAt: null },
      data: { readAt: new Date() },
    });
    return { read: true };
  }

  async markAllRead(chain: ScannerChain): Promise<{ updated: number }> {
    const res = await this.prisma.scannerAlert.updateMany({
      where: { chain, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: res.count };
  }

  async pruneOldAlerts(cutoff: Date): Promise<number> {
    const res = await this.prisma.scannerAlert.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    return res.count;
  }
}
