import { activityApi } from '@/features/activity/api/activityApi';
import { walletApi } from '@/features/wallet/api/walletApi';
import { DEFAULT_HTTP_TIMEOUT_MS, http, WALLET_READ_TIMEOUT_MS } from './http';

describe('wallet workbench HTTP timeout policy', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('raises default HTTP client timeout from 10s to at least 30s', () => {
    expect(DEFAULT_HTTP_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(WALLET_READ_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(http.instance.defaults.timeout).toBeGreaterThanOrEqual(30_000);
    expect(http.bare.defaults.timeout).toBeGreaterThanOrEqual(30_000);
  });

  it('passes >= 30s timeout for wallet status, holdings, identity, config, activity, and runs reads', async () => {
    const getSpy = jest.spyOn(http, 'get').mockResolvedValue({});
    const postSpy = jest.spyOn(http, 'post').mockResolvedValue({});

    await walletApi.status();
    await walletApi.holdings('bsc');
    await walletApi.holdings();
    await walletApi.identity('EVM:0x1111111111111111111111111111111111111111');
    await walletApi.agentConfig();
    await activityApi.listActivity('ALL', 'EVM:0x1111111111111111111111111111111111111111');
    await activityApi.listRuns('EVM:0x1111111111111111111111111111111111111111');
    await activityApi.listNotifications('EVM:0x1111111111111111111111111111111111111111');
    await walletApi.signin();
    await walletApi.signout();

    expect(getSpy).toHaveBeenCalledWith(
      '/wallet/status',
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/wallet/holdings',
      expect.objectContaining({ params: { chain: 'bsc' }, timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/wallet/holdings',
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/wallet/identity',
      expect.objectContaining({
        params: { walletScope: 'EVM:0x1111111111111111111111111111111111111111' },
        timeout: WALLET_READ_TIMEOUT_MS,
      }),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/agent/config',
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/wallet/activity',
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/agent/runs',
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(getSpy).toHaveBeenCalledWith(
      '/agent/notifications',
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(postSpy).toHaveBeenCalledWith(
      '/wallet/signin',
      {},
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
    expect(postSpy).toHaveBeenCalledWith(
      '/wallet/signout',
      {},
      expect.objectContaining({ timeout: WALLET_READ_TIMEOUT_MS }),
    );
  });
});
