import { fireEvent, waitFor } from '@testing-library/react-native';
import type { WalletStatus } from '@snk/contracts';
import { AppApiError } from '@/core/http/apiError';
import { renderWithProviders } from '@/test/render';
import * as platform from '@/utils/platform';
import { walletApi } from '../api/walletApi';
import { useWalletUiStore } from '../store/walletUiStore';
import { SessionConnectView } from './SessionConnectView';

const APP_UNI_QR_URL = 'https://app.binance.com/uni-qr/TestQrPayload_01';
const WEB3_LOGIN_URL = 'https://web3.binance.com/en/agent-login?qrCodeId=TestWeb3Qr_02';
const BSC_ADDR = '0x111122223333444455556666777788889999aaaa';
const SOL_ADDR = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU';

const LEGACY_TEXTS = [
  'WALLET_DELEGATED',
  'DELEGATED',
  '本机不生成登录码',
  '检测本机扫码门禁',
  '本机不发起扫码登录',
  '委托会话',
];

function futureExpireAt(ms = 180_000): string {
  return String(Date.now() + ms);
}

afterEach(() => {
  jest.restoreAllMocks();
});

describe('SessionConnectView (Binance Agentic Wallet QR Connect)', () => {
  it('starts UNCONNECTED without legacy gate wording and generates QR on signin with verbatim urlForWeb', async () => {
    const authorizingPayload: WalletStatus = {
      status: 'AUTHORIZING',
      login: {
        urlForWeb: APP_UNI_QR_URL,
        pairingCode: 'AB12CD',
        qrCodeId: 'qr-001',
        expireAt: futureExpireAt(),
        state: 'WAITING',
      },
    };
    const statusSpy = jest
      .spyOn(walletApi, 'status')
      .mockResolvedValueOnce({ status: 'UNCONNECTED', login: null })
      .mockResolvedValue(authorizingPayload);
    const signinSpy = jest.spyOn(walletApi, 'signin').mockResolvedValue(authorizingPayload);
    const openSpy = jest.spyOn(platform, 'openExternalUrl').mockResolvedValue(true);

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={60_000} />);

    await waitFor(() => expect(screen.getByText('未连接')).toBeTruthy());
    expect(screen.queryAllByLabelText(/^QR:/)).toHaveLength(0);
    for (const forbidden of LEGACY_TEXTS) {
      expect(screen.queryByText(new RegExp(forbidden))).toBeNull();
    }

    await fireEvent.press(screen.getByTestId('connect-generate-btn'));

    await waitFor(() => expect(signinSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText(`QR:${APP_UNI_QR_URL}`)).toBeTruthy());
    expect(screen.getByText('AB12CD')).toBeTruthy();
    await waitFor(() => expect(statusSpy.mock.calls.length).toBeGreaterThanOrEqual(2));

    await fireEvent.press(screen.getByTestId('connect-open-binance-btn'));
    expect(openSpy).toHaveBeenCalledWith(APP_UNI_QR_URL);
  });

  it('polls GET /wallet/status during AUTHORIZING/WAITING and displays only real status.addresses when CONNECTED', async () => {
    const waitingState: WalletStatus = {
      status: 'AUTHORIZING',
      login: {
        urlForWeb: WEB3_LOGIN_URL,
        pairingCode: 'ZX98YW',
        qrCodeId: 'qr-002',
        expireAt: futureExpireAt(),
        state: 'WAITING',
      },
    };
    const connectedState: WalletStatus = {
      status: 'CONNECTED',
      login: {
        urlForWeb: WEB3_LOGIN_URL,
        pairingCode: 'ZX98YW',
        qrCodeId: 'qr-002',
        expireAt: futureExpireAt(),
        state: 'VERIFIED',
      },
      addresses: [
        { binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR },
        { binanceChainId: 'CT_501', chainName: 'Solana', address: SOL_ADDR },
      ],
    };

    const identitySpy = jest.spyOn(walletApi, 'identity');
    const holdingsSpy = jest.spyOn(walletApi, 'holdings');
    const statusSpy = jest
      .spyOn(walletApi, 'status')
      .mockResolvedValueOnce(waitingState)
      .mockResolvedValueOnce(waitingState)
      .mockResolvedValue(connectedState);

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={40} />);

    await waitFor(() => expect(screen.getByLabelText(`QR:${WEB3_LOGIN_URL}`)).toBeTruthy());
    await waitFor(() => expect(screen.getByText('已连接')).toBeTruthy(), { timeout: 3000 });

    expect(screen.getByText(BSC_ADDR)).toBeTruthy();
    expect(screen.getByText(SOL_ADDR)).toBeTruthy();
    expect(screen.queryAllByLabelText(/^QR:/)).toHaveLength(0);
    expect(identitySpy).not.toHaveBeenCalled();
    expect(holdingsSpy).not.toHaveBeenCalled();

    const callsAtConnect = statusSpy.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 140));
    expect(statusSpy.mock.calls.length).toBe(callsAtConnect);
  });

  it('shows EXPIRED state honestly and allows regenerating a new QR code', async () => {
    const expiredStatus: WalletStatus = {
      status: 'UNCONNECTED',
      login: {
        urlForWeb: APP_UNI_QR_URL,
        pairingCode: 'OLD123',
        qrCodeId: 'qr-old',
        expireAt: String(Date.now() - 5_000),
        state: 'EXPIRED',
      },
    };
    const freshUrl = 'https://app.binance.com/uni-qr/FreshQrPayload_99';
    const freshStatus: WalletStatus = {
      status: 'AUTHORIZING',
      login: {
        urlForWeb: freshUrl,
        pairingCode: 'NEW999',
        qrCodeId: 'qr-new',
        expireAt: futureExpireAt(),
        state: 'WAITING',
      },
    };

    jest
      .spyOn(walletApi, 'status')
      .mockResolvedValueOnce(expiredStatus)
      .mockResolvedValue(freshStatus);
    const signinSpy = jest.spyOn(walletApi, 'signin').mockResolvedValue(freshStatus);

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={60_000} />);

    await waitFor(() => expect(screen.getByTestId('connect-expired-banner')).toBeTruthy());
    expect(screen.queryAllByLabelText(/^QR:/)).toHaveLength(0);

    await fireEvent.press(screen.getByTestId('connect-generate-btn'));
    await waitFor(() => expect(signinSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText(`QR:${freshUrl}`)).toBeTruthy());
    expect(screen.getByText('NEW999')).toBeTruthy();
  });

  it('shows FAILED login error honestly without faking connected and allows retry', async () => {
    const failedStatus: WalletStatus = {
      status: 'UNCONNECTED',
      login: {
        qrCodeId: 'qr-fail',
        state: 'FAILED',
        errorCode: 'AUTH_VERIFY_FAILED',
        error: 'User rejected approval in Binance App',
      },
    };
    const retryStatus: WalletStatus = {
      status: 'AUTHORIZING',
      login: {
        urlForWeb: APP_UNI_QR_URL,
        pairingCode: 'RTY456',
        qrCodeId: 'qr-retry',
        expireAt: futureExpireAt(),
        state: 'WAITING',
      },
    };

    jest
      .spyOn(walletApi, 'status')
      .mockResolvedValueOnce(failedStatus)
      .mockResolvedValue(retryStatus);
    const signinSpy = jest.spyOn(walletApi, 'signin').mockResolvedValue(retryStatus);

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={60_000} />);

    await waitFor(() => expect(screen.getByTestId('connect-failed-banner')).toBeTruthy());
    expect(screen.getByText('AUTH_VERIFY_FAILED')).toBeTruthy();
    expect(screen.getByText('User rejected approval in Binance App')).toBeTruthy();
    expect(screen.queryByText('已连接')).toBeNull();

    await fireEvent.press(screen.getByTestId('connect-generate-btn'));
    await waitFor(() => expect(signinSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByLabelText(`QR:${APP_UNI_QR_URL}`)).toBeTruthy());
  });

  it('blocks untrusted non-official login URLs and never renders them as a QR code', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'AUTHORIZING',
      login: {
        urlForWeb: 'https://phishing.example/uni-qr/fake',
        pairingCode: 'BAD000',
        qrCodeId: 'qr-bad',
        expireAt: futureExpireAt(),
        state: 'WAITING',
      },
    });

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={60_000} />);

    await waitFor(() => expect(screen.getByText('INVALID_LOGIN_URL')).toBeTruthy());
    expect(screen.queryAllByLabelText(/^QR:/)).toHaveLength(0);
  });

  it('calls POST /wallet/signout when connected and refreshes status back to UNCONNECTED', async () => {
    const connectedState: WalletStatus = {
      status: 'CONNECTED',
      login: null,
      addresses: [{ binanceChainId: '56', chainName: 'BNB Smart Chain', address: BSC_ADDR }],
    };
    const unconnectedState: WalletStatus = { status: 'UNCONNECTED', login: null };

    const statusSpy = jest
      .spyOn(walletApi, 'status')
      .mockResolvedValueOnce(connectedState)
      .mockResolvedValue(unconnectedState);
    const signoutSpy = jest.spyOn(walletApi, 'signout').mockResolvedValue(unconnectedState);

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={60_000} />);

    await waitFor(() => expect(screen.getByText(BSC_ADDR)).toBeTruthy());
    await fireEvent.press(screen.getByTestId('connect-signout-btn'));

    await waitFor(() => expect(signoutSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText('未连接')).toBeTruthy());
    await waitFor(() => expect(statusSpy.mock.calls.length).toBeGreaterThanOrEqual(2));
    expect(useWalletUiStore.getState().toastMessage).toBe('已退出 Binance Agentic Wallet 登录');
  });

  it('surfaces real API errors from signin without pretending connected or showing legacy gate copy', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({ status: 'UNCONNECTED', login: null });
    jest
      .spyOn(walletApi, 'signin')
      .mockRejectedValue(new AppApiError('Wallet operation is in progress', { code: 'LOGIN_IN_PROGRESS', status: 409 }));

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={60_000} />);

    await waitFor(() => expect(screen.getByTestId('connect-generate-btn')).toBeTruthy());
    await fireEvent.press(screen.getByTestId('connect-generate-btn'));

    await waitFor(() => expect(screen.getByText('LOGIN_IN_PROGRESS')).toBeTruthy());
    expect(screen.getByText('Wallet operation is in progress')).toBeTruthy();
    expect(screen.queryByText('已连接')).toBeNull();
    expect(screen.queryByText(/WALLET_DELEGATED/)).toBeNull();
  });

  it('preserves active QR while displaying statusError during AUTHORIZING', async () => {
    jest.spyOn(walletApi, 'status').mockResolvedValue({
      status: 'AUTHORIZING',
      login: {
        urlForWeb: APP_UNI_QR_URL,
        pairingCode: 'KEEP88',
        qrCodeId: 'qr-warn',
        expireAt: futureExpireAt(),
        state: 'WAITING',
      },
      statusError: { code: 'WALLET_CLI_TIMEOUT', message: 'Temporary status check timeout' },
    });

    const screen = await renderWithProviders(<SessionConnectView pollIntervalMs={60_000} />);

    await waitFor(() => expect(screen.getByLabelText(`QR:${APP_UNI_QR_URL}`)).toBeTruthy());
    expect(screen.getByTestId('connect-status-warning')).toBeTruthy();
    expect(screen.getByText('WALLET_CLI_TIMEOUT')).toBeTruthy();
    expect(screen.queryByText('已连接')).toBeNull();
  });
});
