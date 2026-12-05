import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { CandidateOutbox, SniperTarget, WalletAddress } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { EmptyPanel } from '@/components/ui/StateBanner';
import {
  chainBadgeForId,
  useWalletUiStore,
  WalletConnectPromptCard,
} from '@/features/wallet';
import type { EffectiveConnectState } from '@/features/wallet/utils/bawConnect';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime, shortAddress } from '@/utils/format';
import { copyText } from '@/utils/platform';
import { radarTabStyles as styles } from './radarTabStyles';

export function ConnectedWalletStatusTab({
  isConnected,
  effectiveState,
  addresses,
}: {
  isConnected: boolean;
  effectiveState: EffectiveConnectState;
  addresses: WalletAddress[];
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);

  if (!isConnected) {
    return (
      <WalletConnectPromptCard
        testID="radar-wallet-unconnected"
        ctaTestID="radar-connect-cta"
        effectiveState={effectiveState}
        title={t('radar.walletUnconnectedTitle')}
        description={t('radar.walletUnconnectedBody')}
      />
    );
  }

  if (addresses.length === 0) {
    return <EmptyPanel message={t('connect.addressesEmpty')} />;
  }

  return (
    <View style={styles.cardStack} testID="radar-connected-addresses">
      {addresses.map((item) => {
        const chain = chainBadgeForId(item.binanceChainId);
        return (
          <View
            key={`${item.binanceChainId}-${item.address}`}
            style={[
              styles.card,
              { backgroundColor: colors.surfaceLow, borderRadius: radius.lg },
              webGlow('0 8px 24px rgba(0, 0, 0, 0.34)'),
            ]}
          >
            <View style={styles.row}>
              <View style={styles.leftRow}>
                {chain ? (
                  <ChainIcon chain={chain} size={18} rounded />
                ) : (
                  <MaterialSymbol name="account_balance_wallet" size={18} color={colors.primary} />
                )}
                <Text style={[styles.addrTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
                  {item.chainName}
                </Text>
                <View style={[styles.badge, { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm }]}>
                  <Text style={[styles.badgeText, { color: colors.outline, fontFamily: fonts.mono }]}>
                    {item.binanceChainId}
                  </Text>
                </View>
              </View>
              <View style={[styles.badge, { backgroundColor: colors.emeraldContainer, borderRadius: radius.sm }]}>
                <Text style={[styles.badgeText, { color: colors.emerald, fontFamily: fonts.mono }]}>
                  CONNECTED
                </Text>
              </View>
            </View>

            <View style={[styles.eventStrip, { backgroundColor: colors.surfaceContainer, borderRadius: radius.md }]}>
              <Text numberOfLines={1} style={[styles.subtitle, { color: colors.foreground, fontFamily: fonts.mono, flex: 1 }]}>
                {shortAddress(item.address)}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={async () => {
                  const ok = await copyText(item.address);
                  showToast(t(ok ? 'shell.copied' : 'shell.copyFailed'));
                }}
                style={[styles.cardBtn, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}
              >
                <MaterialSymbol name="content_copy" size={12} color={colors.primary} />
                <Text style={[styles.cardBtnText, { color: colors.primary }]}>{t('connect.copyAddress')}</Text>
              </Pressable>
            </View>

            <Text selectable style={[styles.fullAddr, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
              {item.address}
            </Text>
          </View>
        );
      })}

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/connect')}
        style={[styles.manageLink, { backgroundColor: colors.surfaceHigh, borderRadius: radius.md }]}
      >
        <MaterialSymbol name="qr_code_scanner" size={14} color={colors.primary} />
        <Text style={[styles.cardBtnText, { color: colors.primary }]}>{t('radar.manageWallet')}</Text>
        <MaterialSymbol name="chevron_right" size={14} color={colors.primary} />
      </Pressable>
    </View>
  );
}

export function SniperTargetsList({
  targets,
  walletConnected,
  onToggleArm,
}: {
  targets: SniperTarget[];
  walletConnected: boolean;
  onToggleArm: (id: string, arm: boolean) => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.cardStack}>
      {!walletConnected ? (
        <View
          testID="radar-sniper-failclosed"
          style={[
            styles.failClosedStrip,
            { backgroundColor: colors.amberContainer, borderColor: 'rgba(246, 190, 22, 0.35)', borderRadius: radius.md },
          ]}
        >
          <MaterialSymbol name="lock" size={14} color={colors.tertiary} />
          <Text style={[styles.failClosedText, { color: colors.tertiary }]}>
            {t('radar.unconnectedFailClosed')}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/connect')}
            style={[styles.inlineConnectBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm }]}
          >
            <Text style={[styles.inlineConnectText, { color: colors.primary }]}>{t('wallet.connectPill')}</Text>
          </Pressable>
        </View>
      ) : null}

      {targets.length === 0 ? (
        <EmptyPanel message={t('common.empty')} />
      ) : (
        targets.slice(0, 20).map((target) => {
          const canArm = target.status === 'THRESHOLD';
          const canDisarm = target.status === 'ARMED' || target.status === 'AWAITING_CONFIRM';
          const armBlocked = canArm && !walletConnected;
          return (
            <View
              key={target.id}
              style={[
                styles.card,
                { backgroundColor: colors.surfaceLow, borderRadius: radius.lg },
                webGlow('0 8px 24px rgba(0, 0, 0, 0.34)'),
              ]}
            >
              <View style={styles.row}>
                <View style={styles.leftRow}>
                  <View style={[styles.idSquare, { backgroundColor: colors.tertiarySoft, borderRadius: radius.md }]}>
                    <Text style={[styles.idText, { color: colors.tertiary, fontFamily: fonts.mono }]}>0x</Text>
                  </View>
                  <Text style={[styles.addrTitle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                    {target.symbol} · {shortAddress(target.contractAddress)}
                  </Text>
                </View>
                <View style={[styles.badge, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>
                  <Text style={[styles.badgeText, { color: colors.primary, fontFamily: fonts.mono }]}>
                    {target.status}
                  </Text>
                </View>
              </View>

              <View style={[styles.metricsBox, { backgroundColor: colors.surfaceContainer, borderRadius: radius.md }]}>
                <View style={styles.metricCell}>
                  <Text style={[styles.metricLabel, { color: colors.outline }]}>PROGRESS</Text>
                  <Text style={[styles.metricVal, tabularNumStyle, { color: colors.secondary, fontFamily: fonts.mono }]}>
                    {target.progress != null ? `${target.progress}%` : '—'}
                  </Text>
                </View>
                <View style={styles.metricCell}>
                  <Text style={[styles.metricLabel, { color: colors.outline }]}>AGENT IDs</Text>
                  <Text style={[styles.metricVal, tabularNumStyle, { color: colors.tertiary, fontFamily: fonts.mono }]}>
                    {target.agentWallets ?? '—'}
                  </Text>
                </View>
                <View style={styles.metricCell}>
                  <Text style={[styles.metricLabel, { color: colors.outline }]}>STAGE</Text>
                  <Text style={[styles.metricVal, { color: colors.foreground, fontFamily: fonts.mono }]}>{target.stage}</Text>
                </View>
              </View>

              <View style={styles.footerRow}>
                <Text numberOfLines={1} style={[styles.subtitle, { color: colors.outline, fontFamily: fonts.mono, flex: 1 }]}>
                  {target.reasons.join(', ') || target.source}
                </Text>
                {canArm || canDisarm ? (
                  <Pressable testID={`radar-target-action-${target.id}`} accessibilityRole="button" disabled={armBlocked} onPress={() => onToggleArm(target.id, canArm)}
                    style={[styles.cardBtn, { backgroundColor: canArm && !armBlocked ? colors.primary : colors.surfaceHigh, borderRadius: radius.md, opacity: armBlocked ? 0.5 : 1 }, canArm && !armBlocked ? webGlow('0 0 14px rgba(221, 183, 255, 0.32)') : null]}>
                    {canArm ? <MaterialSymbol name={armBlocked ? 'lock' : 'bolt'} size={14} color={armBlocked ? colors.mutedForeground : colors.primaryForeground} /> : null}
                    <Text style={[styles.cardBtnText, { color: canArm && !armBlocked ? colors.primaryForeground : armBlocked ? colors.mutedForeground : colors.foreground }]}>
                      {canArm ? t('radar.armBtn') : t('radar.disarmBtn')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

export function OutboxQueueList({
  items,
  walletConnected,
}: {
  items: CandidateOutbox[];
  walletConnected: boolean;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View style={styles.cardStack}>
      {!walletConnected ? (
        <View
          testID="radar-outbox-failclosed"
          style={[
            styles.failClosedStrip,
            { backgroundColor: colors.amberContainer, borderColor: 'rgba(246, 190, 22, 0.35)', borderRadius: radius.md },
          ]}
        >
          <MaterialSymbol name="lock" size={14} color={colors.tertiary} />
          <Text style={[styles.failClosedText, { color: colors.tertiary }]}>
            {t('radar.unconnectedFailClosed')}
          </Text>
        </View>
      ) : null}

      {items.length === 0 ? (
        <EmptyPanel message={t('common.empty')} />
      ) : (
        items.slice(0, 20).map((item) => (
          <View
            key={item.id}
            style={[styles.card, { backgroundColor: colors.surfaceLow, borderRadius: radius.lg }]}
          >
            <View style={styles.row}>
              <Text style={[styles.addrTitle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                {item.kind}
              </Text>
              <View style={[styles.badge, { backgroundColor: colors.secondarySoft, borderRadius: radius.sm }]}>
                <Text style={[styles.badgeText, { color: colors.secondary, fontFamily: fonts.mono }]}>{item.status}</Text>
              </View>
            </View>
            <View style={[styles.eventStrip, { backgroundColor: 'rgba(41, 41, 51, 0.60)', borderRadius: radius.md }]}>
              <Text style={[styles.subtitle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                {shortAddress(item.payload.contract)}
              </Text>
              <Text style={[styles.subtitle, { color: colors.outline, fontFamily: fonts.mono }]}>
                {formatRelativeTime(item.createdAt)}
              </Text>
            </View>
          </View>
        ))
      )}
    </View>
  );
}
