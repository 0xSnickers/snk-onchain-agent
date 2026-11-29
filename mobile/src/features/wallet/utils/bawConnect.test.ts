import {
  formatCountdown,
  isOfficialBinanceLoginUrl,
  parseExpireAtMs,
  resolveEffectiveConnectState,
  shouldPollWalletStatus,
} from './bawConnect';

describe('bawConnect helpers', () => {
  it('accepts official HTTPS Binance login URLs without rewriting', () => {
    expect(isOfficialBinanceLoginUrl('https://app.binance.com/uni-qr/AbCd_1234-xyz')).toBe(true);
    expect(isOfficialBinanceLoginUrl('https://web3.binance.com/en/agent-login?qrCodeId=abc123')).toBe(true);
  });

  it('rejects non-HTTPS, unofficial hosts, credentials, ports, fragments, and sensitive params', () => {
    expect(isOfficialBinanceLoginUrl('http://app.binance.com/uni-qr/abc123')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://evil.example/uni-qr/abc123')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://app.binance.com/other/abc123')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://web3.binance.com/en/other')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://app.binance.com:8443/uni-qr/abc123')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://user@app.binance.com/uni-qr/abc123')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://app.binance.com/uni-qr/abc123#frag')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://web3.binance.com/en/agent-login?token=abc')).toBe(false);
    expect(isOfficialBinanceLoginUrl('https://app.binance.com/uni-qr/abc123 ')).toBe(false);
  });

  it('parses Unix millisecond expireAt strings and formats countdown', () => {
    const now = 1_760_000_000_000;
    expect(parseExpireAtMs(String(now + 125_000))).toBe(now + 125_000);
    expect(parseExpireAtMs('not-a-timestamp')).toBeNull();
    expect(formatCountdown(now + 125_000, now)).toBe('02:05');
    expect(formatCountdown(now - 5_000, now)).toBe('00:00');
  });

  it('polls only during AUTHORIZING/WAITING/CREATING before expireAt', () => {
    const now = 1_760_000_000_000;
    expect(
      shouldPollWalletStatus(
        { status: 'AUTHORIZING', login: { state: 'WAITING', expireAt: String(now + 60_000) } },
        now,
      ),
    ).toBe(true);
    expect(
      shouldPollWalletStatus(
        { status: 'AUTHORIZING', login: { state: 'WAITING', expireAt: String(now - 1_000) } },
        now,
      ),
    ).toBe(false);
    expect(
      shouldPollWalletStatus({ status: 'CONNECTED', login: { state: 'VERIFIED' }, addresses: [] }, now),
    ).toBe(false);
    expect(
      shouldPollWalletStatus({ status: 'UNCONNECTED', login: { state: 'EXPIRED' } }, now),
    ).toBe(false);
    expect(
      shouldPollWalletStatus({ status: 'UNCONNECTED', login: { state: 'FAILED' } }, now),
    ).toBe(false);
    expect(shouldPollWalletStatus({ status: 'UNCONNECTED', login: null }, now)).toBe(false);
  });

  it('resolves expired WAITING sessions to EXPIRED once expireAt passes', () => {
    const now = 1_760_000_000_000;
    expect(
      resolveEffectiveConnectState(
        { status: 'AUTHORIZING', login: { state: 'WAITING', expireAt: String(now - 1) } },
        now,
      ),
    ).toBe('EXPIRED');
    expect(
      resolveEffectiveConnectState(
        { status: 'AUTHORIZING', login: { state: 'WAITING', expireAt: String(now + 30_000) } },
        now,
      ),
    ).toBe('WAITING');
  });
});
