import type { KlineMark } from '@snk/contracts';
import { alignTimeToResolution, buildTradingViewMarks } from './klineMarks';

const makeKolMark = (id: string, time: number, kind: 'KOL_BUY' | 'KOL_SELL'): KlineMark => ({
  id,
  time,
  kind,
  source: 'WATCH_LEDGER',
  wallet: {
    id: `w-${id}`,
    address: '0x1111111111111111111111111111111111111111',
    label: `KOL-${id}`,
    avatarUrl: 'https://unavatar.io/x/okmetom',
    twitterUsername: 'okmetom',
  },
  valueUsd: '120.5',
  quoteAmountUi: '0.2',
  quoteTokenSymbol: 'BNB',
  txHash: `0x${id}`,
});

describe('klineMarks builder', () => {
  it('aligns timestamps to candle boundaries across resolutions', () => {
    expect(alignTimeToResolution(1795841063, '1')).toBe(1795841040);
    expect(alignTimeToResolution(1795841063, '5')).toBe(1795840800);
    expect(alignTimeToResolution(1795841063, '15')).toBe(1795840200);
    expect(alignTimeToResolution(1795841063, '30S')).toBe(1795841040);
  });

  it('builds KOL avatar marks with proxy URLs, M mark, +N overflow rollup, and respects visibility toggles', () => {
    const raw: KlineMark[] = [
      makeKolMark('1', 1795841041, 'KOL_BUY'),
      makeKolMark('2', 1795841045, 'KOL_SELL'),
      makeKolMark('3', 1795841050, 'KOL_BUY'),
      makeKolMark('4', 1795841055, 'KOL_BUY'),
      {
        id: 'mig-1',
        time: 1795841063,
        kind: 'MIGRATED',
        source: 'GMGN_TOKEN_INFO',
        launchpadPlatform: 'flap',
        migrationMarketCapUsd: 1287.37,
      },
    ];

    const built = buildTradingViewMarks(raw, '1', { showKol: true, showMigration: true });
    expect(built.summary).toEqual({ kolCount: 4, hasMigration: true });
    // 1 M mark + 3 individual KOL marks + 1 "+1" overflow mark = 5
    expect(built.tvMarks).toHaveLength(5);

    const buyMark = built.tvMarks.find((m) => m.id === '1') as unknown as {
      imageUrl?: string;
      color: { border: string };
      label: string;
    };
    expect(buyMark.label).toBe('B');
    expect(buyMark.color.border).toBe('#34d399');
    expect(buyMark.imageUrl).toContain('/market/kline/avatar?url=');

    const moreMark = built.tvMarks.find((m) => m.id === 'kol-more:1795841040');
    expect(moreMark?.label).toBe('+1');
    expect(built.lookupById.get('kol-more:1795841040')).toHaveLength(1);

    const migOnly = buildTradingViewMarks(raw, '1', { showKol: false, showMigration: true });
    expect(migOnly.tvMarks).toHaveLength(1);
    expect(migOnly.tvMarks[0]?.label).toBe('M');

    const none = buildTradingViewMarks(raw, '1', { showKol: false, showMigration: false });
    expect(none.tvMarks).toHaveLength(0);
  });
});
