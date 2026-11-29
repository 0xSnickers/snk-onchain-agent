import '@/i18n';

import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { QuickBuySheet } from '@/features/market';
import { SettingsGuardSheet } from '@/features/sniper';
import {
  ACTIVE_CHAIN_STORAGE_KEY,
  useWalletUiStore,
} from '@/features/wallet/store/walletUiStore';
import { queryClient, setupQueryFocusManager } from '@/services/queryClient';
import { telemetry } from '@/services/telemetry';
import { usePreferencesStore } from '@/stores/preferencesStore';
import { useAppTheme } from '@/theme/useAppTheme';

function useBootstrap() {
  useEffect(() => {
    void usePreferencesStore.getState().hydrate();
    void useWalletUiStore.getState().hydrateActiveChain();
    const cleanupFocus = setupQueryFocusManager();
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return cleanupFocus;
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === ACTIVE_CHAIN_STORAGE_KEY) {
        useWalletUiStore.getState().syncActiveChainFromStorage(event.newValue);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      cleanupFocus();
    };
  }, []);
}

export default function RootLayout() {
  useBootstrap();
  const theme = useAppTheme();

  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style={theme.isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: theme.colors.surface },
        }}
      />
      <QuickBuySheet />
      <SettingsGuardSheet />
    </QueryClientProvider>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { t } = useTranslation();
  const theme = useAppTheme();

  useEffect(() => {
    telemetry.captureError(error, { source: 'expo_router_error_boundary' });
  }, [error]);

  return (
    <View
      style={[styles.error, { backgroundColor: theme.colors.surface }]}
      accessibilityRole="alert"
    >
      <Text style={[styles.title, { color: theme.colors.foreground }]}>{t('error.title')}</Text>
      <Text style={{ color: theme.colors.mutedForeground }}>{t('error.description')}</Text>
      <Button title={t('common.retry')} onPress={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  error: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '700' },
});
