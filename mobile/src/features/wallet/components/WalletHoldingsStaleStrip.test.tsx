import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { darkColors, lightColors, spacing } from '@/core/theme/tokens';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { WalletHoldingsStaleStrip } from './WalletHoldingsStaleStrip';

describe('WalletHoldingsStaleStrip', () => {
  beforeEach(() => {
    usePreferencesStore.setState({ theme: 'violet', colorMode: 'dark', locale: 'zh-CN' });
  });

  it('returns null when visible is false', async () => {
    const screen = await render(
      <WalletHoldingsStaleStrip
        visible={false}
        reason="refresh_error"
        fetchedAt="2026-11-29T03:00:00.000Z"
        onRetry={jest.fn()}
      />,
    );
    expect(screen.queryByTestId('wallet-holdings-stale-banner')).toBeNull();
  });

  it('hides the sampled-at row when fetchedAt is missing or unparseable instead of inventing a timestamp', async () => {
    for (const invalidFetchedAt of [undefined, null, '', '   ', 'not-a-date']) {
      const screen = await render(
        <WalletHoldingsStaleStrip
          visible
          reason="refresh_error"
          fetchedAt={invalidFetchedAt}
          onRetry={jest.fn()}
        />,
      );

      expect(screen.getByTestId('wallet-holdings-stale-banner')).toBeTruthy();
      expect(screen.getByText('持仓刷新失败，当前展示上次已验证快照')).toBeTruthy();
      expect(screen.queryByTestId('wallet-holdings-stale-fetched-at')).toBeNull();
      expect(screen.queryByText(/采样时间/)).toBeNull();
      await screen.unmount();
    }
  });

  it('updates the sampled-at timestamp when a newer stale snapshot arrives', async () => {
    const onRetry = jest.fn();
    const screen = await render(
      <WalletHoldingsStaleStrip
        visible
        reason="expired"
        fetchedAt="2026-11-29T03:00:00.000Z"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByText('持仓快照已过期，当前展示上次已验证快照')).toBeTruthy();
    expect(screen.getByTestId('wallet-holdings-stale-fetched-at').props.children).toBe(
      '采样时间：2026-11-29 11:00:00（Asia/Shanghai，UTC+8）',
    );

    await screen.rerender(
      <WalletHoldingsStaleStrip
        visible
        reason="refresh_error"
        fetchedAt="2026-11-29T03:05:30.000Z"
        onRetry={onRetry}
      />,
    );

    expect(screen.getByText('持仓刷新失败，当前展示上次已验证快照')).toBeTruthy();
    expect(screen.getByTestId('wallet-holdings-stale-fetched-at').props.children).toBe(
      '采样时间：2026-11-29 11:05:30（Asia/Shanghai，UTC+8）',
    );
    expect(screen.queryByText(/11:00:00/)).toBeNull();
  });

  it('applies accessible retry touch target, top-aligned icon, copy spacing, lower-weight sampledAt, and high-contrast border', async () => {
    const onRetry = jest.fn();
    const screen = await render(
      <WalletHoldingsStaleStrip
        visible
        reason="refresh_error"
        fetchedAt="2026-11-29T03:00:00.000Z"
        onRetry={onRetry}
      />,
    );

    const bannerStyle = StyleSheet.flatten(
      screen.getByTestId('wallet-holdings-stale-banner').props.style,
    );
    const leftStyle = StyleSheet.flatten(
      screen.getByTestId('wallet-holdings-stale-left').props.style,
    );
    const copyStyle = StyleSheet.flatten(
      screen.getByTestId('wallet-holdings-stale-copy').props.style,
    );
    const sampledStyle = StyleSheet.flatten(
      screen.getByTestId('wallet-holdings-stale-fetched-at').props.style,
    );
    const retryBtn = screen.getByTestId('wallet-holdings-stale-retry');
    const retryStyle = StyleSheet.flatten(retryBtn.props.style);

    expect(bannerStyle.borderColor).toBe(darkColors.tertiary);
    expect(bannerStyle.borderColor).not.toBe(darkColors.tertiarySoft);
    expect(leftStyle.alignItems).toBe('flex-start');
    expect(copyStyle.gap).toBe(spacing.xs);
    expect(sampledStyle.color).toBe(darkColors.mutedForeground);
    expect(retryBtn.props.hitSlop).toBe(8);
    expect(retryStyle.minHeight).toBe(32);

    await fireEvent.press(retryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);

    await screen.rerender(
      <WalletHoldingsStaleStrip
        visible
        reason="refresh_error"
        fetchedAt="2026-11-29T03:00:00.000Z"
        isRefetching
        onRetry={onRetry}
      />,
    );
    const disabledRetryBtn = screen.getByTestId('wallet-holdings-stale-retry');
    expect(disabledRetryBtn.props.accessibilityState?.disabled).toBe(true);
    await fireEvent.press(disabledRetryBtn);
    expect(onRetry).toHaveBeenCalledTimes(1);

    // Also verify high-contrast border and muted sampledAt in light mode
    await act(async () => {
      usePreferencesStore.setState({ colorMode: 'light' });
    });
    await screen.rerender(
      <WalletHoldingsStaleStrip
        visible
        reason="refresh_error"
        fetchedAt="2026-11-29T03:00:00.000Z"
        onRetry={onRetry}
      />,
    );
    const lightBannerStyle = StyleSheet.flatten(
      screen.getByTestId('wallet-holdings-stale-banner').props.style,
    );
    const lightSampledStyle = StyleSheet.flatten(
      screen.getByTestId('wallet-holdings-stale-fetched-at').props.style,
    );
    expect(lightBannerStyle.borderColor).toBe(lightColors.tertiary);
    expect(lightBannerStyle.borderColor).not.toBe(lightColors.tertiarySoft);
    expect(lightSampledStyle.color).toBe(lightColors.mutedForeground);
  });
});
