import { AppError } from "../../common/http";
interface Scope {
  chain: string;
  walletId: string | null;
  direction: string;
  date?: string | null;
}
export function activityCursor(
  scope: Scope,
  row: { id: string; blockTime: Date },
) {
  return Buffer.from(
    JSON.stringify({
      ...scope,
      id: row.id,
      time: row.blockTime.toISOString(),
      v: 1,
    }),
  ).toString("base64url");
}
export function readActivityCursor(scope: Scope, cursor?: string) {
  if (cursor === undefined) return undefined;
  try {
    if (!/^[A-Za-z0-9_-]{1,1024}$/.test(cursor)) throw new Error();
    const data = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as Scope & { v: number; id: string; time: string };
    if (
      data.v !== 1 ||
      data.chain !== scope.chain ||
      data.walletId !== scope.walletId ||
      data.direction !== scope.direction ||
      (data.date ?? null) !== (scope.date ?? null) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        data.id,
      ) ||
      new Date(data.time).toISOString() !== data.time
    )
      throw new Error();
    return {
      OR: [
        { blockTime: { lt: new Date(data.time) } },
        { blockTime: new Date(data.time), id: { lt: data.id } },
      ],
    };
  } catch {
    throw new AppError(
      "VALIDATION_ERROR",
      "Invalid activity cursor or cursor filter scope",
      400,
    );
  }
}
