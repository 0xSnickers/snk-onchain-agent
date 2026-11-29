import { StyleSheet } from 'react-native';

export const tokenPositionsStyles = StyleSheet.create({
  section: {
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  countPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  countText: {
    fontSize: 10,
    fontWeight: '600',
  },
  refreshBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  summaryStrip: {
    flexDirection: 'row',
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    gap: 8,
  },
  summaryCell: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  summaryLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 13,
    fontWeight: '700',
  },
  summarySub: {
    fontSize: 10,
    fontWeight: '600',
  },
  list: {
    gap: 8,
  },
  rowCard: {
    borderWidth: 1,
    padding: 10,
    gap: 8,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  walletInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  walletTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 1,
  },
  walletNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  walletName: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 1,
  },
  estBadge: {
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  estBadgeText: {
    fontSize: 9,
    fontWeight: '600',
  },
  walletSub: {
    fontSize: 10,
  },
  statusRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 0,
  },
  statusPill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },
  metricsGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  metricCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  metricColRight: {
    alignItems: 'flex-end',
  },
  metricLabel: {
    fontSize: 10,
    fontWeight: '500',
  },
  metricPrimary: {
    fontSize: 12,
    fontWeight: '700',
  },
  metricSecondary: {
    fontSize: 10,
  },
  stateBox: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 8,
  },
  stateText: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 17,
  },
  actionBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
  },
  actionBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
});
