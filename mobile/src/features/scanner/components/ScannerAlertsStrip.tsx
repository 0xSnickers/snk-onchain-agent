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
  const [expanded, setExpanded] = useState(false);

  if (alerts.length === 0) return null;

  const kindAccent = (kind: ScannerAlertKind): string => {
    if (kind === 'PLATINUM_HIT') return colors.primary;
    if (kind === 'SILVER_HIT') return colors.emerald;
    if (kind === 'COOLING_WARN') return colors.amber;
    return colors.destructive;
  };

  const visibleAlerts = expanded ? alerts : alerts.slice(0, 1);

  return (
    <View
      testID="scanner-alerts-strip"
      style={[
        styles.wrap,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: unreadCount > 0 ? colors.hairlinePrimary : colors.hairline,
          borderRadius: radius.md,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <MaterialSymbol
            name="notifications"
            size={13}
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

        <View style={styles.headerRight}>
          {unreadCount > 0 ? (
            <Pressable
              testID="scanner-alerts-mark-all"
              accessibilityRole="button"
              onPress={onMarkAllRead}
              hitSlop={6}
            >
              <Text style={[styles.actionText, { color: colors.primary }]}>
                {t('scanner.alerts.markAllRead')}
              </Text>
            </Pressable>
          ) : null}
          {alerts.length > 1 ? (
            <Pressable
              testID="scanner-alerts-toggle-all"
              accessibilityRole="button"
              onPress={() => setExpanded((prev) => !prev)}
              hitSlop={6}
              style={styles.toggleBtn}
            >
              <Text style={[styles.actionText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                {expanded ? t('scanner.alerts.collapse') : `+${alerts.length - 1}`}
              </Text>
              <MaterialSymbol
                name={expanded ? 'expand_more' : 'chevron_right'}
                size={14}
                color={colors.mutedForeground}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.list}>
        {visibleAlerts.map((alert) => {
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
                  borderRadius: radius.sm,
                },
              ]}
            >
              <View style={styles.rowLeft}>
                <View style={[styles.dot, { backgroundColor: accent }]} />
                <Text numberOfLines={1} style={[styles.kindLabel, { color: accent }]}>
                  {t(`scanner.alerts.kinds.${alert.kind}`)}
                </Text>
                <Text numberOfLines={1} style={[styles.symbol, { color: colors.foreground, fontFamily: fonts.heading }]}>
                  {alert.symbol}
                </Text>
                {alert.priceUsd !== null ? (
                  <Text numberOfLines={1} style={[styles.price, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                    {tokenUsd(alert.priceUsd)}
                  </Text>
                ) : null}
              </View>
              <Text style={[styles.time, { color: colors.outline, fontFamily: fonts.mono }]}>
                {formatRelativeTime(alert.createdAt)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 6, gap: 5 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 5, flexShrink: 1 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 11, fontWeight: '700' },
  badge: { paddingHorizontal: 5, paddingVertical: 1 },
  badgeText: { fontSize: 9, fontWeight: '700' },
  actionText: { fontSize: 10, fontWeight: '600' },
  toggleBtn: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  list: { gap: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  rowLeft: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, minWidth: 0 },
  dot: { width: 5, height: 5, borderRadius: 999 },
  kindLabel: { fontSize: 10, fontWeight: '700' },
  symbol: { fontSize: 11, fontWeight: '700', flexShrink: 1 },
  price: { fontSize: 10 },
  time: { fontSize: 9 },
});
