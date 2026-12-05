import { http } from '@/services/http';
import { marketApi } from '../api/marketApi';
import {
  computeTokenPriceScale,
  createMarketDatafeed,
  mapTvResolutionToGmgn,
} from './createMarketDatafeed';

describe('createMarketDatafeed', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it('maps TradingView resolutions to GMGN resolutions cleanly', () => {
    expect(mapTvResolutionToGmgn('30S')).toBe('30s');
    expect(mapTvResolutionToGmgn('1')).toBe('1m');
    expect(mapTvResolutionToGmgn('5')).toBe('5m');
    expect(mapTvResolutionToGmgn('15')).toBe('15m');
    expect(mapTvResolutionToGmgn('60')).toBe('1h');
    expect(mapTvResolutionToGmgn('240')).toBe('4h');
    expect(mapTvResolutionToGmgn('1D')).toBe('1d');
  });

  it('computes high precision pricescale for micro-cap meme tokens', () => {
    expect(computeTokenPriceScale('0.00000307')).toBe(1_000_000_000);
    expect(computeTokenPriceScale('0.00045')).toBe(100_000_000);
    expect(computeTokenPriceScale('0.186')).toBe(1_000_000);
    expect(computeTokenPriceScale('12.5')).toBe(10_000);
    expect(computeTokenPriceScale('2400')).toBe(100);
    expect(computeTokenPriceScale(null)).toBe(100_000_000);
  });

  it('resolves symbol info, converts candle timestamps to ms, and forwards historical from/to ranges', async () => {
    const klineSpy = jest
      .spyOn(marketApi, 'kline')
      .mockResolvedValueOnce({
        source: 'GMGN',
        chain: 'bsc',
        address: '0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777',
        resolution: '15m',
        fetchedAt: '2026-11-28T04:00:00Z',
        candles: [
          {
            time: 1795800000,
            open: 0.000003,
            high: 0.000005,
            low: 0.000002,
            close: 0.000004,
            volumeUsd: 5393.2,
          },
        ],
      })
      .mockResolvedValueOnce({
        source: 'GMGN',
        chain: 'bsc',
        address: '0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777',
        resolution: '15m',
        fetchedAt: '2026-11-28T04:00:00Z',
        candles: [],
      });

    const onLoaded = jest.fn();
    const datafeed = createMarketDatafeed({
      chain: 'bsc',
      address: '0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777',
      symbolLabel: 'Member',
      platform: 'Four.meme',
      priceUsd: '0.000004',
      onDataLoaded: onLoaded,
    });

    const symbolInfo = await new Promise<Record<string, unknown>>((resolve, reject) => {
      datafeed.resolveSymbol('bsc:0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777', resolve, reject);
    });
    expect(symbolInfo.pricescale).toBe(1_000_000_000);
    expect(symbolInfo.description).toBe('Member / USD (BSC)');

    const firstBars = await new Promise<{ bars: { time: number; close: number }[]; meta: { noData: boolean } }>(
      (resolve, reject) => {
        datafeed.getBars(
          { name: 'bsc:0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777' },
          '15',
          { from: 1795700000, to: 1795801000, countBack: 100, firstDataRequest: true },
          (bars, meta) => resolve({ bars, meta }),
          reject,
        );
      },
    );
    expect(klineSpy).toHaveBeenNthCalledWith(
      1,
      'bsc',
      '0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777',
      '15m',
      undefined,
    );
    expect(firstBars.bars[0]?.time).toBe(1795800000 * 1000);
    expect(firstBars.meta.noData).toBe(false);
    expect(onLoaded).toHaveBeenCalledWith(expect.objectContaining({ close: 0.000004 }));

    const olderBars = await new Promise<{ bars: unknown[]; meta: { noData: boolean } }>(
      (resolve, reject) => {
        datafeed.getBars(
          { name: 'bsc:0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777' },
          '15',
          { from: 1795600000, to: 1795700000, countBack: 100, firstDataRequest: false },
          (bars, meta) => resolve({ bars, meta }),
          reject,
        );
      },
    );
    expect(klineSpy).toHaveBeenNthCalledWith(
      2,
      'bsc',
      '0xa9f078f1d02b32a1ce5c5279ab6fbfc02b877777',
      '15m',
      { from: 1795600000, to: 1795700000, source: 'GMGN' },
    );
    expect(olderBars.meta.noData).toBe(true);
  });

  it('preserves rendered chart without triggering onDataError when historical backfill fails', async () => {
    const klineSpy = jest
      .spyOn(marketApi, 'kline')
      .mockResolvedValueOnce({
        source: 'GECKOTERMINAL',
        chain: 'bsc',
        address: '0x7731bf9ee2f367a5a563a34e5b610c14f75b7777',
        resolution: '1m',
        fetchedAt: '2026-11-28T07:00:00Z',
        candles: [
          {
            time: 1795850000,
            open: 0.0001,
            high: 0.00012,
            low: 0.00009,
            close: 0.00011,
            volumeUsd: 1200,
          },
        ],
      })
      .mockRejectedValueOnce(new Error('GMGN request failed'));

    const onError = jest.fn();
    const onSource = jest.fn();
    const datafeed = createMarketDatafeed({
      chain: 'bsc',
      address: '0x7731bf9ee2f367a5a563a34e5b610c14f75b7777',
      symbolLabel: '币安链能飞',
      onDataError: onError,
      onSourceResolved: onSource,
    });

    await new Promise((resolve, reject) => {
      datafeed.getBars(
        { name: 'bsc:0x7731bf9ee2f367a5a563a34e5b610c14f75b7777' },
        '1',
        { from: 1795840000, to: 1795850100, countBack: 100, firstDataRequest: true },
        resolve,
        reject,
      );
    });
    expect(onSource).toHaveBeenCalledWith('GECKOTERMINAL');
    expect(onError).toHaveBeenLastCalledWith(null);

    const backfill = await new Promise<{ bars: unknown[]; meta: { noData: boolean } }>(
      (resolve, reject) => {
        datafeed.getBars(
          { name: 'bsc:0x7731bf9ee2f367a5a563a34e5b610c14f75b7777' },
          '1',
          { from: 1795830000, to: 1795840000, countBack: 100, firstDataRequest: false },
          (bars, meta) => resolve({ bars, meta }),
          reject,
        );
      },
    );
    expect(klineSpy).toHaveBeenCalledTimes(2);
    expect(klineSpy).toHaveBeenNthCalledWith(
      2,
      'bsc',
      '0x7731bf9ee2f367a5a563a34e5b610c14f75b7777',
      '1m',
      { from: 1795830000, to: 1795840000, source: 'GECKOTERMINAL' },
    );
    expect(backfill.bars).toHaveLength(0);
    expect(backfill.meta.noData).toBe(true);
    expect(onError).toHaveBeenLastCalledWith(null);
  });

  it('skips pre-ready automatic backfill cascades even for young tokens when skipPreReadyBackfillMinBars=1', async () => {
    const candles = Array.from({ length: 12 }, (_, idx) => ({
      time: 1795800000 + idx * 60,
      open: 0.01,
      high: 0.012,
      low: 0.009,
      close: 0.011,
      volumeUsd: 1000,
    }));
    const klineSpy = jest.spyOn(marketApi, 'kline').mockResolvedValue({
      source: 'GMGN',
      chain: 'bsc',
      address: '0xb6472745825f13306cbffe56bd1552626f027777',
      resolution: '1m',
      fetchedAt: '2026-12-02T07:00:00Z',
      candles,
    });

    let ready = false;
    const datafeed = createMarketDatafeed({
      chain: 'bsc',
      address: '0xb6472745825f13306cbffe56bd1552626f027777',
      symbolLabel: 'FAST',
      skipPreReadyBackfillMinBars: 1,
      isChartReady: () => ready,
    });

    await new Promise((resolve, reject) => {
      datafeed.getBars(
        { name: 'bsc:0xb6472745825f13306cbffe56bd1552626f027777' },
        '1',
        { from: 1795700000, to: 1795810000, countBack: 300, firstDataRequest: true },
        resolve,
        reject,
      );
    });
    expect(klineSpy).toHaveBeenCalledTimes(1);

    // Pre-ready automatic backfill is short-circuited without hitting backend again
    const preReadyBackfill = await new Promise<{ bars: unknown[]; meta: { noData: boolean } }>(
      (resolve, reject) => {
        datafeed.getBars(
          { name: 'bsc:0xb6472745825f13306cbffe56bd1552626f027777' },
          '1',
          { from: 1795700000, to: 1795800000, countBack: 300, firstDataRequest: false },
          (bars, meta) => resolve({ bars, meta }),
          reject,
        );
      },
    );
    expect(klineSpy).toHaveBeenCalledTimes(1);
    expect(preReadyBackfill.meta.noData).toBe(true);

    // Once chartReady is true, user-triggered historical pan-left backfill proceeds normally
    ready = true;
    await new Promise((resolve, reject) => {
      datafeed.getBars(
        { name: 'bsc:0xb6472745825f13306cbffe56bd1552626f027777' },
        '1',
        { from: 1795700000, to: 1795800000, countBack: 300, firstDataRequest: false },
        resolve,
        reject,
      );
    });
    expect(klineSpy).toHaveBeenCalledTimes(2);
  });

  it('deduplicates concurrent identical marketApi.kline requests in flight', async () => {
    let resolveHttp!: (value: unknown) => void;
    const httpSpy = jest.spyOn(http, 'get').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveHttp = resolve;
        }) as ReturnType<typeof http.get>,
    );

    const p1 = marketApi.kline('bsc', '0xb6472745825f13306cbffe56bd1552626f027777', '1m');
    const p2 = marketApi.kline('bsc', '0xb6472745825f13306cbffe56bd1552626f027777', '1m');
    expect(httpSpy).toHaveBeenCalledTimes(1);

    resolveHttp({
      source: 'GMGN',
      chain: 'bsc',
      address: '0xb6472745825f13306cbffe56bd1552626f027777',
      resolution: '1m',
      fetchedAt: '2026-12-02T08:00:00Z',
      candles: [],
    });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe(r2);
  });
});
