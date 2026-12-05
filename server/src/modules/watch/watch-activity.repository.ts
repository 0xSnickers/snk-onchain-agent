import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
@Injectable()
export class WatchActivityRepository {
  constructor(private readonly db: PrismaService) {}
  wallets(chain: string, walletId?: string) {
    return this.db.watchedWallet.findMany({
      where: { chain, ...(walletId ? { id: walletId } : {}) },
      include: { collectionJob: true },
      orderBy: { id: "asc" },
    });
  }
  wallet(id: string) {
    return this.db.watchedWallet.findUnique({ where: { id } });
  }
  events(where: Prisma.WatchedWalletEventWhereInput) {
    return this.db.watchedWalletEvent.findMany({
      where,
      take: 21,
      orderBy: [{ blockTime: "desc" }, { id: "desc" }],
      include: {
        wallet: {
          select: {
            id: true,
            address: true,
            label: true,
            avatarUrl: true,
            twitterUsername: true,
            twitterName: true,
          },
        },
      },
    });
  }
}
