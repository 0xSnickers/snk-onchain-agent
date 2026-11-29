import { StyleSheet } from 'react-native';
import { fireEvent } from '@testing-library/react-native';
import { AppApiError } from '@/core/http/apiError';
import { renderWithProviders } from '@/test/render';
import { ErrorPanel, LoadingPanel } from './StateBanner';

describe('StateBanner', () => {
  it('centers LoadingPanel spinner and label horizontally and vertically in section mode', async () => {
    const screen = await renderWithProviders(<LoadingPanel label="加载中…" />);
    const panel = screen.getByTestId('loading-panel');
    const content = screen.getByTestId('loading-panel-content');
    const label = screen.getByText('加载中…');

    const panelStyle = StyleSheet.flatten(panel.props.style);
    const contentStyle = StyleSheet.flatten(content.props.style);
    const labelStyle = StyleSheet.flatten(label.props.style);

    expect(panelStyle.alignItems).toBe('center');
    expect(panelStyle.justifyContent).toBe('center');
    expect(panelStyle.width).toBe('100%');
    expect(panelStyle.minHeight).toBeGreaterThanOrEqual(120);
    expect(contentStyle.alignItems).toBe('center');
    expect(contentStyle.justifyContent).toBe('center');
    expect(labelStyle.textAlign).toBe('center');
  });

  it('expands LoadingPanel to fill available height when variant is page', async () => {
    const screen = await renderWithProviders(
      <LoadingPanel variant="page" testID="page-loading" label="正在同步钱包…" />,
    );
    const panel = screen.getByTestId('page-loading');
    const panelStyle = StyleSheet.flatten(panel.props.style);

    expect(panelStyle.flex).toBe(1);
    expect(panelStyle.flexGrow).toBe(1);
    expect(panelStyle.alignItems).toBe('center');
    expect(panelStyle.justifyContent).toBe('center');
    expect(panelStyle.width).toBe('100%');
    expect(screen.getByText('正在同步钱包…')).toBeTruthy();
  });

  it('renders honest error code, message, and retry callback in ErrorPanel', async () => {
    const onRetry = jest.fn();
    const err = new AppApiError('Request timed out', { code: 'ECONNABORTED' });
    const screen = await renderWithProviders(<ErrorPanel error={err} onRetry={onRetry} />);

    expect(screen.getByText('ECONNABORTED')).toBeTruthy();
    expect(screen.getByText('Request timed out')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: '重试' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
