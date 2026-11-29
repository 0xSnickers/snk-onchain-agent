import { defaultTimeZone } from '@/core/i18n/locales';

/** Holdings sampled-at display zone; must stay explicit in the stale banner. */
export const HOLDINGS_FETCHED_AT_TIME_ZONE = defaultTimeZone;
export const HOLDINGS_FETCHED_AT_UTC_OFFSET = 'UTC+8';

/**
 * Formats a holdings snapshot `fetchedAt` in Asia/Shanghai.
 * Returns null when the value is missing or unparseable; never falls back to Date.now().
 */
export function formatHoldingsFetchedAt(
  fetchedAt: string | null | undefined,
): string | null {
  if (fetchedAt == null || String(fetchedAt).trim() === '') return null;
  const ms = Date.parse(fetchedAt);
  if (!Number.isFinite(ms)) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: HOLDINGS_FETCHED_AT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value;
  const year = read('year');
  const month = read('month');
  const day = read('day');
  const hour = read('hour');
  const minute = read('minute');
  const second = read('second');
  if (!year || !month || !day || !hour || !minute || !second) return null;
  return `${year}-${month}-${day} ${hour}:${minute}:${second}`;
}
