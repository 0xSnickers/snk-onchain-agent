import { Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ScannerSignalDetails } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import { scannerStyles as styles } from './scannerStyles';

export function ScannerSignalDetailsPanel({
  tokenAddress,
  details,
}: {
  tokenAddress: string;
  details: ScannerSignalDetails;
}) {
  const { t } = useTranslation();
  const { colors, fonts } = useAppTheme();

  return (
    <View
      testID={`scanner-details-${tokenAddress}`}
      style={[styles.detailBox, { borderTopColor: colors.hairline }]}
    >
      <View style={styles.detailSection}>
        <Text style={[styles.detailHeading, { color: colors.foreground }]}>
          {t('scanner.card.gatesTitle')}
        </Text>
        {details.gates.map((gate) => (
          <View key={gate.code} style={styles.gateRow}>
            <MaterialSymbol
              name={
                gate.status === 'PASS'
                  ? 'check_circle'
                  : gate.status === 'FAIL'
                    ? 'gpp_bad'
                    : 'warning'
              }
              size={13}
              color={
                gate.status === 'PASS'
                  ? colors.emerald
                  : gate.status === 'FAIL'
                    ? colors.destructive
                    : colors.amber
              }
            />
            <Text style={[styles.detailItem, { color: colors.mutedForeground }]}>
              [{gate.status}] {gate.detail}
            </Text>
          </View>
        ))}
      </View>

      {details.reasons.length > 0 ? (
        <View style={styles.detailSection}>
          <Text style={[styles.detailHeading, { color: colors.emerald }]}>
            {t('scanner.card.reasonsTitle')}
          </Text>
          {details.reasons.map((r) => (
            <Text key={r} style={[styles.detailItem, { color: colors.foreground }]}>
              • {r}
            </Text>
          ))}
        </View>
      ) : null}

      {details.conflicts.length > 0 || details.degradedReasons.length > 0 ? (
        <View style={styles.detailSection}>
          <Text style={[styles.detailHeading, { color: colors.amber }]}>
            {t('scanner.card.conflictsTitle')}
          </Text>
          {[...details.conflicts, ...details.degradedReasons].map((c) => (
            <Text key={c} style={[styles.detailItem, { color: colors.amber, fontFamily: fonts.mono }]}>
              • {c}
            </Text>
          ))}
        </View>
      ) : null}

      <View style={styles.detailSection}>
        <Text style={[styles.detailHeading, { color: colors.destructive }]}>
          {t('scanner.card.invalidationTitle')}
        </Text>
        {details.invalidationRules.map((rule) => (
          <Text key={rule} style={[styles.detailItem, { color: colors.mutedForeground }]}>
            • {rule}
          </Text>
        ))}
      </View>
    </View>
  );
}
