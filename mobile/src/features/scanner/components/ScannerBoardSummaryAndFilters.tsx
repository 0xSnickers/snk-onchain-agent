import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ScannerBoardResponse } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import type { ScannerStageFilter, ScannerStateFilter } from '../api/scannerApi';
import { scannerStyles as styles } from './scannerStyles';

const STATE_FILTERS: ScannerStateFilter[] = [
  'ALL',
  'ACTIVE',
  'PLATINUM',
  'SILVER',
  'CANDIDATE',
  'WARMING_UP',
  'COOLING',
  'INVALIDATED',
  'BLOCKED',
];

const STAGE_FILTERS: ScannerStageFilter[] = [
  'ALL',
  'LAUNCHPAD_PRE',
  'MIGRATED_FRESH',
  'SECONDARY_ACTIVE',
];

function fmtSignedPct(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`;
}

export function ScannerBoardSummaryAndFilters({
  data,
  stateFilter,
  stageFilter,
  onChangeState,
  onChangeStage,
  onOpenShadowReport,
}: {
  data: ScannerBoardResponse;
  stateFilter: ScannerStateFilter;
  stageFilter: ScannerStageFilter;
  onChangeState: (next: ScannerStateFilter) => void;
  onChangeStage: (next: ScannerStageFilter) => void;
  onOpenShadowReport: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <>
      <View
        style={[
          styles.statGrid,
          { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg },
        ]}
      >
        {[
          { label: t('scanner.stats.platinum'), val: data.summary.platinumCount, color: colors.primary },
          { label: t('scanner.stats.silver'), val: data.summary.silverCount, color: colors.emerald },
          { label: t('scanner.stats.cooling'), val: data.summary.coolingCount, color: colors.amber },
          { label: t('scanner.stats.blocked'), val: data.summary.blockedCount, color: colors.destructive },
        ].map((s) => (
          <View key={s.label} style={styles.statItem}>
            <Text numberOfLines={1} style={[styles.statLabel, { color: colors.mutedForeground }]}>
              {s.label}
            </Text>
            <Text style={[styles.statVal, tabularNumStyle, { color: s.color, fontFamily: fonts.mono }]}>
              {s.val}
            </Text>
          </View>
        ))}
      </View>

      <Pressable
        testID="scanner-shadow-bar"
        accessibilityRole="button"
        onPress={onOpenShadowReport}
        style={[
          styles.shadowBar,
          { backgroundColor: colors.surfaceLow, borderColor: colors.hairlinePrimary, borderRadius: radius.md },
        ]}
      >
        <Text style={[styles.shadowText, { color: colors.foreground }]}>
          {t('scanner.stats.shadowTitle')}
        </Text>
        <Text
          style={[
            styles.shadowText,
            tabularNumStyle,
            { color: colors.primary, fontFamily: fonts.mono },
          ]}
        >
          {data.shadowStats.evaluatedCount > 0
            ? `${t('scanner.stats.shadowCount', { count: data.shadowStats.evaluatedCount })} · MFE ${fmtSignedPct(data.shadowStats.avgMfePercent)} · MAE ${fmtSignedPct(data.shadowStats.avgMaePercent)} ›`
            : `${t('scanner.report.openCta')} ›`}
        </Text>
      </Pressable>

      {data.sources.length > 0 ? (
        <View testID="scanner-sources-row" style={styles.sourceRow}>
          {data.sources.map((src) => (
            <View
              key={src.source}
              style={[
                styles.sourceChip,
                {
                  backgroundColor: colors.surfaceLow,
                  borderColor: src.ok ? colors.hairline : colors.destructive,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <MaterialSymbol
                name={src.ok ? 'check_circle' : 'error'}
                size={12}
                color={src.ok ? colors.emerald : colors.destructive}
              />
              <Text
                style={[
                  styles.sourceChipText,
                  {
                    color: src.ok ? colors.mutedForeground : colors.destructive,
                    fontFamily: fonts.mono,
                  },
                ]}
              >
                {src.ok
                  ? t('scanner.sources.ok', { source: src.source, count: src.count })
                  : t('scanner.sources.err', {
                      source: src.source,
                      code: src.errorCode ?? 'ERROR',
                    })}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <View
        style={[
          styles.stageRail,
          { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
        ]}
      >
        {STAGE_FILTERS.map((st) => {
          const selected = stageFilter === st;
          return (
            <Pressable
              key={st}
              testID={`scanner-filter-stage-${st}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChangeStage(st)}
              style={[
                styles.stageRailBtn,
                {
                  backgroundColor: selected ? colors.surfaceHigh : 'transparent',
                  borderColor: selected ? colors.hairlinePrimary : 'transparent',
                  borderRadius: radius.sm,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.stageRailText,
                  { color: selected ? colors.primary : colors.mutedForeground },
                ]}
              >
                {t(`scanner.filters.stage.${st}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.filterWrap}>
        {STATE_FILTERS.map((f) => {
          const selected = stateFilter === f;
          return (
            <Pressable
              key={f}
              testID={`scanner-filter-state-${f}`}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onChangeState(f)}
              style={[
                styles.filterPill,
                {
                  backgroundColor: selected ? colors.primary : colors.surfaceLow,
                  borderColor: selected ? colors.primary : colors.hairline,
                  borderRadius: radius.pill,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterPillText,
                  { color: selected ? colors.primaryForeground : colors.mutedForeground },
                ]}
              >
                {t(`scanner.filters.state.${f}`)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}
