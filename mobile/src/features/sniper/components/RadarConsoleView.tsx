import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import {
  resolveConnectedAddresses,
  resolveEffectiveConnectState,
  useWalletStatusQuery,
  useWalletUiStore,
} from '@/features/wallet';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import {
  useAddSniperTargetMutation,
  useDelegationOutboxQuery,
  useSniperBoardQuery,
  useToggleSniperArmMutation,
} from '../hooks/useSniperData';
import {
  canGoBackToOnchainRoute,
  RadarGuardSummaryBar,
  RadarSubpageContextBar,
} from './RadarChromeBlocks';
import { radarConsoleViewStyles as styles } from './radarConsoleViewStyles';
import {
  ConnectedWalletStatusTab,
  OutboxQueueList,
  SniperTargetsList,
} from './RadarTabLists';

type RadarTab = 'wallet' | 'sniper' | 'outbox';

export function RadarConsoleView() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);

  const [tab, setTab] = useState<RadarTab>('wallet');
  const [adding, setAdding] = useState(false);
  const [contractInput, setContractInput] = useState('');

  const statusQuery = useWalletStatusQuery();
  const sniperQuery = useSniperBoardQuery();
  const outboxQuery = useDelegationOutboxQuery(tab === 'outbox');

  const addTargetMutation = useAddSniperTargetMutation();
  const toggleArmMutation = useToggleSniperArmMutation();

  const effectiveState = resolveEffectiveConnectState(statusQuery.data);
  const isConnected = effectiveState === 'CONNECTED';
  const connectedAddresses = resolveConnectedAddresses(statusQuery.data);
  const targets = sniperQuery.data?.targets ?? [];
  const outbox = outboxQuery.data ?? [];
  const controls = sniperQuery.data?.controls;

  const walletStatusLabel = statusQuery.isSuccess
    ? t(`connect.statusText.${statusQuery.data.status}`, {
        defaultValue: statusQuery.data.status,
      })
    : '—';

  const handleBack = () => {
    const navState = typeof navigation?.getState === 'function' ? navigation.getState() : undefined;
    if (
      canGoBackToOnchainRoute(navState) &&
      typeof router.canGoBack === 'function' &&
      router.canGoBack()
    ) {
      router.back();
      return;
    }
    router.replace('/market');
  };

  const handleToggleArm = (id: string, arm: boolean) => {
    if (arm && !isConnected) {
      showToast(t('radar.connectRequiredToast'));
      return;
    }
    toggleArmMutation.mutate(
      { id, arm },
      {
        onError: (err) => showToast(err instanceof Error ? err.message : 'Failed'),
      },
    );
  };

  if (statusQuery.isPending && !statusQuery.data && sniperQuery.isPending && !sniperQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="radar-page-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <RadarSubpageContextBar />

      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('radar.parentCrumb')}
            onPress={handleBack}
            style={[styles.backBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.md }]}
          >
            <MaterialSymbol name="arrow_back" size={18} color={colors.foreground} />
          </Pressable>
          <View style={styles.flexCol}>
            <View style={styles.titleLine}>
              <Text numberOfLines={1} style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
                {t('radar.title')}
              </Text>
              <View style={[styles.badge, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>
                <Text style={[styles.badgeText, { color: colors.primary, fontFamily: fonts.mono }]}>
                  {t('radar.badge')}
                </Text>
              </View>
            </View>
            <Text numberOfLines={1} style={[styles.subtitle, { color: colors.outline, fontFamily: fonts.mono }]}>
              {t('radar.subtitle')}
            </Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setAdding((prev) => !prev)}
          style={[styles.addBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.md }]}
        >
          <MaterialSymbol name="add" size={16} color={colors.primary} />
          <Text style={[styles.addBtnText, { color: colors.primary }]}>{t('radar.addTarget')}</Text>
        </Pressable>
      </View>

      {adding ? (
        <View
          style={[
            styles.addRow,
            { backgroundColor: colors.surfaceLow, borderColor: colors.hairlinePrimary, borderRadius: radius.lg },
          ]}
        >
          <TextInput
            accessibilityLabel={t('radar.addPlaceholder')}
            value={contractInput}
            onChangeText={setContractInput}
            placeholder={t('radar.addPlaceholder')}
            placeholderTextColor={colors.outline}
            style={[styles.contractInput, { color: colors.foreground, fontFamily: fonts.mono }]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={addTargetMutation.isPending}
            onPress={() => {
              addTargetMutation.mutate(contractInput.trim(), {
                onSuccess: () => {
                  setContractInput('');
                  setAdding(false);
                  setTab('sniper');
                },
                onError: (err) => showToast(err instanceof Error ? err.message : 'Failed'),
              });
            }}
            style={[styles.submitChip, { backgroundColor: colors.primary, borderRadius: radius.md }]}
          >
            <Text style={[styles.submitChipText, { color: colors.primaryForeground }]}>
              {t('radar.submitTarget')}
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={[styles.statGrid, { backgroundColor: colors.surfaceLow, borderRadius: radius.lg, padding: spacing.md }, webGlow('0 4px 20px rgba(0, 0, 0, 0.38)')]}>
        <View style={styles.statItem}>
          <View style={styles.statHead}>
            <MaterialSymbol name="account_balance_wallet" size={13} color={colors.outline} />
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>{t('radar.stats.walletStatus')}</Text>
          </View>
          <Text numberOfLines={1} style={[styles.statVal, { color: isConnected ? colors.emerald : colors.foreground, fontFamily: fonts.heading, fontSize: 15 }]}>
            {walletStatusLabel}
          </Text>
        </View>
        <View style={styles.statItem}>
          <View style={styles.statHead}>
            <MaterialSymbol name="verified_user" size={13} color={colors.outline} />
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>{t('radar.stats.connectedChains')}</Text>
          </View>
          <Text style={[styles.statVal, tabularNumStyle, { color: colors.secondary, fontFamily: fonts.mono }]}>
            {statusQuery.isSuccess ? String(connectedAddresses.length) : '—'}
          </Text>
        </View>
        <View style={styles.statItem}>
          <View style={styles.statHead}>
            <MaterialSymbol name="payments" size={13} color={colors.outline} />
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.outline }]}>{t('radar.stats.sniperTargets')}</Text>
          </View>
          <Text style={[styles.statVal, tabularNumStyle, { color: colors.primary, fontFamily: fonts.mono }]}>
            {sniperQuery.isSuccess ? String(targets.length) : '—'}
          </Text>
        </View>
      </View>

      <View style={[styles.tabRail, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
        <Pressable testID="radar-tab-wallet" accessibilityRole="button" onPress={() => setTab('wallet')}
          style={[styles.tabBtn, { borderRadius: radius.md, backgroundColor: tab === 'wallet' ? colors.surfaceHigh : 'transparent', borderColor: tab === 'wallet' ? colors.hairline : 'transparent' }]}>
          <MaterialSymbol name="account_balance_wallet" size={13} color={tab === 'wallet' ? colors.foreground : colors.outline} />
          <Text numberOfLines={1} style={[styles.tabText, { color: tab === 'wallet' ? colors.foreground : colors.outline }]}>{t('radar.tabs.wallet')}</Text>
          <Text style={[styles.countChipText, { color: isConnected ? colors.emerald : colors.outline, fontFamily: fonts.mono }]}>{connectedAddresses.length}</Text>
        </Pressable>
        <Pressable testID="radar-tab-sniper" accessibilityRole="button" onPress={() => setTab('sniper')}
          style={[styles.tabBtn, { borderRadius: radius.md, backgroundColor: tab === 'sniper' ? colors.primarySoft : 'rgba(221, 183, 255, 0.06)', borderColor: tab === 'sniper' ? 'rgba(221, 183, 255, 0.45)' : 'rgba(221, 183, 255, 0.16)' }]}>
          <View style={[styles.tabDot, { backgroundColor: colors.primary }]} />
          <Text numberOfLines={1} style={[styles.tabText, { color: colors.primary }]}>{t('radar.tabs.sniper')}</Text>
          <View style={[styles.countBadge, { backgroundColor: 'rgba(221, 183, 255, 0.20)' }]}>
            <Text style={[styles.countChipText, { color: colors.primary, fontFamily: fonts.mono }]}>{targets.length}</Text>
          </View>
        </Pressable>
        <Pressable testID="radar-tab-outbox" accessibilityRole="button" onPress={() => setTab('outbox')}
          style={[styles.tabBtn, { borderRadius: radius.md, backgroundColor: tab === 'outbox' ? colors.tertiarySoft : 'rgba(181, 138, 0, 0.10)', borderColor: tab === 'outbox' ? 'rgba(246, 190, 22, 0.45)' : 'rgba(181, 138, 0, 0.22)' }]}>
          <View style={[styles.tabDot, { backgroundColor: colors.tertiary }]} />
          <Text numberOfLines={1} style={[styles.tabText, { color: colors.tertiary }]}>{t('radar.tabs.outbox')}</Text>
        </Pressable>
      </View>

      {tab === 'wallet' ? (
        statusQuery.isPending && !statusQuery.data ? (
          <LoadingPanel variant="page" testID="radar-tab-loading" />
        ) : statusQuery.isError ? (
          <ErrorPanel error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
        ) : (
          <ConnectedWalletStatusTab
            isConnected={isConnected}
            effectiveState={effectiveState}
            addresses={connectedAddresses}
          />
        )
      ) : tab === 'sniper' ? (
        sniperQuery.isPending ? (
          <LoadingPanel variant="page" testID="radar-tab-loading" />
        ) : sniperQuery.isError ? (
          <ErrorPanel error={sniperQuery.error} onRetry={() => void sniperQuery.refetch()} />
        ) : (
          <SniperTargetsList
            targets={targets}
            walletConnected={isConnected}
            onToggleArm={handleToggleArm}
          />
        )
      ) : outboxQuery.isPending ? (
        <LoadingPanel variant="page" testID="radar-tab-loading" />
      ) : outboxQuery.isError ? (
        <ErrorPanel error={outboxQuery.error} onRetry={() => void outboxQuery.refetch()} />
      ) : (
        <OutboxQueueList items={outbox} walletConnected={isConnected} />
      )}

      <RadarGuardSummaryBar isSuccess={sniperQuery.isSuccess} controls={controls} />
    </View>
  );
}
