import {
  adaptiveDecimal,
  compactUsd,
  decimal6,
  officialPriceUsd,
  safeTokenLabel,
  shortAddress,
  tokenUsd,
  usd,
} from './format';

describe('format utilities', () => {
  it('formats 6-decimal amounts and preserves sub-micro token precision', () => {
    expect(decimal6('1234.5')).toBe('1,234.500000');
    expect(usd('48.125')).toBe('$48.125000');
    expect(adaptiveDecimal('0.00000042')).toBe('0.00000042');
    expect(tokenUsd('0.008200')).toBe('$0.0082');
    expect(compactUsd(184200)).toBe('$184.2K');
  });

  it('formats official native prices via tokenUsd and never turns missing or non-positive values into $0', () => {
    expect(officialPriceUsd('554.86')).toBe('$554.86');
    expect(officialPriceUsd('71.66000000')).toBe('$71.66');
    expect(officialPriceUsd('554.86123456')).toBe('$554.8612');
    expect(officialPriceUsd('1234.5678')).toBe('$1,234.57');
    expect(officialPriceUsd(null)).toBe('—');
    expect(officialPriceUsd(undefined)).toBe('—');
    expect(officialPriceUsd('')).toBe('—');
    expect(officialPriceUsd('   ')).toBe('—');
    expect(officialPriceUsd('NaN')).toBe('—');
    expect(officialPriceUsd('Infinity')).toBe('—');
    expect(officialPriceUsd('-Infinity')).toBe('—');
    expect(officialPriceUsd('0')).toBe('—');
    expect(officialPriceUsd('0.00000000')).toBe('—');
    expect(officialPriceUsd('-12.5')).toBe('—');
  });

  it('truncates chain addresses and blocks unsafe markup labels', () => {
    expect(shortAddress('0x1234567890abcdef1234567890abcdef12345678')).toBe('0x1234...5678');
    expect(safeTokenLabel('FARTCOIN')).toBe('FARTCOIN');
    expect(safeTokenLabel('<script>alert(1)</script>', 'SAFE')).toBe('SAFE');
  });
});
