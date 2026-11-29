import { AppError } from "../../common/http";

export function currentWatchDate(now = Date.now()): string {
  return new Date(now + 28800000).toISOString().slice(0, 10);
}

export function watchDayWindow(date: string) {
  const from = new Date(`${date}T00:00:00+08:00`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    date < "1970-01-01" ||
    !Number.isFinite(from.getTime()) ||
    new Date(from.getTime() + 28800000).toISOString().slice(0, 10) !== date
  )
    throw new AppError("VALIDATION_ERROR", "Invalid Asia/Shanghai date", 400);
  return { from, to: new Date(from.getTime() + 86400000) };
}
