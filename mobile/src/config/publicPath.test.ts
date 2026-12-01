import { publicAssetPath, publicBasePath } from '@/config/publicPath';

describe('publicAssetPath', () => {
  const original = process.env.EXPO_PUBLIC_BASE_URL;

  afterEach(() => {
    if (original === undefined) delete process.env.EXPO_PUBLIC_BASE_URL;
    else process.env.EXPO_PUBLIC_BASE_URL = original;
  });

  it('keeps root-absolute paths when no deploy prefix is set', () => {
    delete process.env.EXPO_PUBLIC_BASE_URL;
    expect(publicBasePath()).toBe('');
    expect(publicAssetPath('/fonts/fonts.css')).toBe('/fonts/fonts.css');
    expect(publicAssetPath('/tradingview/charting_library/')).toBe('/tradingview/charting_library/');
  });

  it('prefixes deploy assets and keeps a trailing slash', () => {
    process.env.EXPO_PUBLIC_BASE_URL = '/snk-onchain-agent';
    expect(publicAssetPath('/fonts/fonts.css')).toBe('/snk-onchain-agent/fonts/fonts.css');
    expect(publicAssetPath('/tradingview/charting_library/')).toBe(
      '/snk-onchain-agent/tradingview/charting_library/',
    );
  });
});
