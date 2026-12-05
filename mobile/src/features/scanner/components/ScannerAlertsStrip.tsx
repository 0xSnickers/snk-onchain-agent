import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ScannerAlertItem, ScannerAlertKind } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime, tokenUsd } from '@/utils/format';

export function ScannerAlertsStrip({
  alerts,
  unreadCount,
  onSelectAlert,
  onMarkAllRead,
}: {
  alerts: ScannerAlertItem[];
  unreadCount: number;
  onSelectAlert: (alert: ScannerAlertItem) => void;
  onMarkAllRead: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const [showAll, setShowAll] = useState(false);

  if (alerts.length === 0) return null;

  const kindAccent = (kind: ScannerAlertKind): string => {
    if (kind === 'PLATINUM_HIT') return colors.primary;
    if (kind === 'SILVER_HIT') return colors.emerald;
    if (kind === 'COOLING_WARN') return colors.amber;
    return colors.destructive;
  };

  return (
    <View
      testID="scanner-alerts-strip"
      style={[
        styles.wrap,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: unreadCount > 0 ? colors.hairlinePrimary : colors.hairline,
          borderRadius: radius.lg,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <MaterialSymbol
            name="notifications"
            size={16}
            color={unreadCount > 0 ? colors.primary : colors.mutedForeground}
            filled={unreadCount > 0}
          />
          <Text style={[styles.title, { color: colors.foreground }]}>
            {t('scanner.alerts.title')}
          </Text>
          {unreadCount > 0 ? (
            <View
              testID="scanner-alerts-unread-badge"
              style={[styles.badge, { backgroundColor: colors.primary, borderRadius: radius.pill }]}
            >
              <Text style={[styles.badgeText, { color: colors.primaryForeground, fontFamily: fonts.mono }]}>
                {t('scanner.alerts.unreadBadge', { count: unreadCount })}
              </Text>
            </View>
          ) : null}
        </View>
        {unreadCount > 0 ? (
          <Pressable
            testID="scanner-alerts-mark-all"
            accessibilityRole="button"
            onPress={onMarkAllRead}
          >
            <Text style={[styles.markAll, { color: colors.primary }]}>
              {t('scanner.alerts.markAllRead')}
            </Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.list}>
        {(showAll ? alerts : alerts.slice(0, 4)).map((alert) => {
          const accent = kindAccent(alert.kind);
          const unread = alert.readAt === null;
          return (
            <Pressable
              key={alert.id}
              testID={`scanner-alert-item-${alert.id}`}
              accessibilityRole="button"
              onPress={() => onSelectAlert(alert)}
              style={[
                styles.row,
                {
                  backgroundColor: colors.surface,
                  borderColor: unread ? accent : colors.hairline,
                  borderRadius: radius.md,
                },
              ]}
            >
              <View style={styles.rowTop}>
                <View style={styles.rowLeft}>
                  <View style={[styles.dot, { backgroundColor: accent }]} />
                  <Text style={[styles.kindLabel, { color: accent }]}>
                    {t(`scanner.alerts.kinds.${alert.kind}`)}
                  </Text>
                  <Text style={[styles.symbol, { color: colors.foreground, fontFamily: fonts.heading }]}>
                    {alert.symbol}
                  </Text>
                  {alert.priceUsd !== null ? (
                    <Text style={[styles.price, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                      {tokenUsd(alert.priceUsd)}
                    </Text>
                  ) : null}
                </View>
                <Text style={[styles.time, { color: colors.outline, fontFamily: fonts.mono }]}>
                  {formatRelativeTime(alert.createdAt)}
                </Text>
              </View>
              <Text numberOfLines={1} style={[styles.reason, { color: colors.mutedForeground }]}>
                {alert.reason}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {alerts.length > 4 ? (
        <Pressable
          testID="scanner-alerts-toggle-all"
          accessibilityRole="button"
          onPress={() => setShowAll((prev) => !prev)}
          style={styles.toggleAllBtn}
        >
          <Text style={[styles.markAll, { color: colors.primary }]}>
            {showAll
              ? t('scanner.alerts.collapse')
              : t('scanner.alerts.showAll', { count: alerts.length })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, padding: 10, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  title: { fontSize: 12, fontWeight: '700' },
  badge: { paddingHorizontal: 6, paddingVertical: 1.5 },
  badgeText: { fontSize: 9.5, fontWeight: '700' },
  markAll: { fontSize: 11, fontWeight: '600' },
  list: { gap: 6 },
  row: { borderWidth: 1, paddingHorizontal: 9, paddingVertical: 7, gap: 3 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 },
  dot: { width: 6, height: 6, borderRadius: 999 },
  kindLabel: { fontSize: 10.5, fontWeight: '700' },
  symbol: { fontSize: 12, fontWeight: '700' },
  price: { fontSize: 10.5 },
  time: { fontSize: 9.5 },
  reason: { fontSize: 10.5 },
  toggleAllBtn: { alignItems: 'center', paddingTop: 2 },
});
