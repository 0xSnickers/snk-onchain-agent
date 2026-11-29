import {
  HOLDINGS_FETCHED_AT_TIME_ZONE,
  formatHoldingsFetchedAt,
} from './formatHoldingsFetchedAt';

describe('formatHoldingsFetchedAt', () => {
  it('formats a valid ISO timestamp in Asia/Shanghai without using Date.now()', () => {
    expect(HOLDINGS_FETCHED_AT_TIME_ZONE).toBe('Asia/Shanghai');
    // 2026-11-29T03:00:00.000Z == 11:00:00 in UTC+8
    expect(formatHoldingsFetchedAt('2026-11-29T03:00:00.000Z')).toBe(
      '2026-11-29 11:00:00',
    );
    expect(formatHoldingsFetchedAt('2026-11-29T03:03:00.000Z')).toBe(
      '2026-11-29 11:03:00',
    );
  });

  it('returns null for missing or unparseable fetchedAt and does not invent the current time', () => {
    const nowLabel = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date())
      .reduce(
        (acc, part) => {
          acc[part.type] = part.value;
          return acc;
        },
        {} as Record<string, string>,
      );
    const nowStamp = `${nowLabel.year}-${nowLabel.month}-${nowLabel.day} ${nowLabel.hour}:${nowLabel.minute}:${nowLabel.second}`;

    expect(formatHoldingsFetchedAt(undefined)).toBeNull();
    expect(formatHoldingsFetchedAt(null)).toBeNull();
    expect(formatHoldingsFetchedAt('')).toBeNull();
    expect(formatHoldingsFetchedAt('   ')).toBeNull();
    expect(formatHoldingsFetchedAt('not-a-date')).toBeNull();
    expect(formatHoldingsFetchedAt('not-a-date')).not.toBe(nowStamp);
  });
});
