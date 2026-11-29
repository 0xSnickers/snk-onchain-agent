import { Injectable } from "@nestjs/common";
import { Prisma, type WatchedWallet } from "@prisma/client";
import type {
  ActiveWatchChain,
  UpdateWatchedWallet,
} from "../../../../packages/contracts/src/watch";
import { AppError } from "../../common/http";
import { PrismaService } from "../../prisma/prisma.service";

type CreateRow = Pick<
  WatchedWallet,
  "address" | "addressNormalized" | "label" | "note"
> & { chain: ActiveWatchChain };
@Injectable()
export class WatchRepository {
  constructor(private readonly db: PrismaService) {}
  list(chain: ActiveWatchChain) {
    return this.db.watchedWallet.findMany({
      where: { chain },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
  }
  async create(data: CreateRow) {
    try {
      return await this.db.$transaction(async (tx) => {
        // Serialize count + insert even when multiple local requests race on an empty chain.
        await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('watch-wallets'), hashtext(${data.chain}))`;
        const duplicate = await tx.watchedWallet.findUnique({
          where: {
            chain_addressNormalized: {
              chain: data.chain,
              addressNormalized: data.addressNormalized,
            },
          },
        });
        if (duplicate)
          throw new AppError(
            "WATCH_WALLET_EXISTS",
            "Wallet is already in the watch list",
            409,
          );
        if (
          (await tx.watchedWallet.count({ where: { chain: data.chain } })) >=
          100
        )
          throw new AppError(
            "WATCH_WALLET_LIMIT",
            "Watch list is limited to 100 wallets per chain",
            409,
          );
        return tx.watchedWallet.create({ data });
      });
    } catch (error) {
      if (isPrisma(error, "P2002"))
        throw new AppError(
          "WATCH_WALLET_EXISTS",
          "Wallet is already in the watch list",
          409,
        );
      throw error;
    }
  }
  async update(id: string, data: UpdateWatchedWallet) {
    try {
      return await this.db.watchedWallet.update({ where: { id }, data });
    } catch (error) {
      return missing(error);
    }
  }
  async updateProfile(
    id: string,
    profile: {
      avatarUrl: string | null;
      twitterUsername: string | null;
      twitterName: string | null;
      fillLabelIfEmpty?: string | null;
    },
  ) {
    await this.db.watchedWallet.updateMany({
      where: { id },
      data: {
        avatarUrl: profile.avatarUrl,
        twitterUsername: profile.twitterUsername,
        twitterName: profile.twitterName,
        profileFetchedAt: new Date(),
      },
    });
    if (profile.fillLabelIfEmpty) {
      await this.db.watchedWallet.updateMany({
        where: { id, label: null },
        data: { label: profile.fillLabelIfEmpty },
      });
    }
  }
  async delete(id: string) {
    try {
      await this.db.watchedWallet.delete({ where: { id } });
    } catch (error) {
      missing(error);
    }
  }
}
function isPrisma(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}
function missing(error: unknown): never {
  if (isPrisma(error, "P2025"))
    throw new AppError(
      "WATCH_WALLET_NOT_FOUND",
      "Watched wallet was not found",
      404,
    );
  throw error;
}
