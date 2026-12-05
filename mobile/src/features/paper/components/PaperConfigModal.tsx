import { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import type { PaperStrategyConfig } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { tabularNumStyle, webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import type { PaperConfigPatch } from '../api/paperApi';

const webFixedOverlay: ViewStyle | null =
  Platform.OS === 'web'
    ? ({ position: 'fixed', top: 0, right: 0, bottom: 0, left: 0 } as unknown as ViewStyle)
    : null;

interface FieldSpec {
  key: keyof Omit<PaperConfigPatch, 'chain' | 'enabled' | 'strategyMode'>;
  label: string;
  unit: string;
  min: number;
  max: number;
}

const FIELDS: FieldSpec[] = [
  { key: 'maxPositionUsd', label: '单笔仓位上限', unit: 'USD', min: 15, max: 10_000 },
  { key: 'maxOpenPositions', label: '最大并发持仓', unit: '个', min: 1, max: 20 },
  { key: 'takeProfitPct', label: '分批止盈 TP1', unit: '%', min: 10, max: 500 },
  { key: 'trailingStopPct', label: '移动止盈回撤', unit: '%', min: 5, max: 50 },
  { key: 'stopLossPct', label: '硬止损线', unit: '%', min: 5, max: 60 },
  { key: 'dailyLossLimitPct', label: '单日亏损熔断', unit: '%', min: 1, max: 50 },
  { key: 'minRadarWallets', label: '雷达最少钱包数', unit: '个', min: 1, max: 10 },
  { key: 'maxHoldHours', label: '超时止损窗口', unit: 'h', min: 1, max: 72 },
];

function buildInitialDraft(config: PaperStrategyConfig): Record<string, string> {
  const next: Record<string, string> = {};
  for (const f of FIELDS) {
    next[f.key] = String(config[f.key]);
  }
  return next;
}

export function PaperConfigModal(props: {
  open: boolean;
  config: PaperStrategyConfig;
  saving: boolean;
  onClose: () => void;
  onSave: (patch: Omit<PaperConfigPatch, 'chain'>) => Promise<void>;
}) {
  if (!props.open) return null;
  return <PaperConfigModalContent {...props} />;
}

function PaperConfigModalContent({
  config,
  saving,
  onClose,
  onSave,
}: {
  open: boolean;
  config: PaperStrategyConfig;
  saving: boolean;
  onClose: () => void;
  onSave: (patch: Omit<PaperConfigPatch, 'chain'>) => Promise<void>;
}) {
  const { colors, fonts, radius } = useAppTheme();
  const [draft, setDraft] = useState<Record<string, string>>(() => buildInitialDraft(config));

  const handleSubmit = async () => {
    const patch: Omit<PaperConfigPatch, 'chain'> = {};
    for (const f of FIELDS) {
      const parsed = Number(draft[f.key]);
      if (Number.isFinite(parsed)) {
        const clamped = Math.min(f.max, Math.max(f.min, parsed));
        patch[f.key] = clamped;
      }
    }
    await onSave(patch);
    onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View
        style={[
          styles.backdrop,
          webFixedOverlay,
          { backgroundColor: colors.overlay },
          webGlass(12),
        ]}
      >
        <Pressable accessibilityRole="button" onPress={onClose} style={styles.backdropDismiss} />
        <View
          testID="paper-config-modal"
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderColor: colors.hairlinePrimary,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
            },
            webGlow('0 -10px 40px rgba(0, 0, 0, 0.65)'),
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.outlineVariant }]} />
          </View>

          <View style={[styles.header, { borderBottomColor: colors.hairline }]}>
            <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
              纸面策略参数配置
            </Text>
            <Pressable testID="paper-config-close" accessibilityRole="button" onPress={onClose} hitSlop={10}>
              <MaterialSymbol name="close" size={20} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            <View style={styles.grid}>
              {FIELDS.map((f) => (
                <View
                  key={f.key}
                  style={[
                    styles.fieldBox,
                    { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.md },
                  ]}
                >
                  <Text numberOfLines={1} style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                    {f.label} ({f.unit})
                  </Text>
                  <TextInput
                    testID={`paper-config-input-${f.key}`}
                    keyboardType="numeric"
                    value={draft[f.key] ?? ''}
                    onChangeText={(text) =>
                      setDraft((prev) => ({ ...prev, [f.key]: text.replace(/[^0-9.]/g, '') }))
                    }
                    style={[
                      styles.input,
                      tabularNumStyle,
                      {
                        color: colors.foreground,
                        borderColor: colors.hairline,
                        backgroundColor: colors.surface,
                        borderRadius: radius.sm,
                        fontFamily: fonts.mono,
                      },
                    ]}
                  />
                </View>
              ))}
            </View>

            <Pressable
              testID="paper-config-save"
              accessibilityRole="button"
              disabled={saving}
              onPress={() => void handleSubmit()}
              style={[
                styles.saveBtn,
                {
                  backgroundColor: colors.primary,
                  borderRadius: radius.pill,
                  opacity: saving ? 0.65 : 1,
                },
              ]}
            >
              <Text style={[styles.saveText, { color: colors.primaryForeground }]}>
                {saving ? '保存中…' : '保存参数'}
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  backdropDismiss: { flex: 1, width: '100%' },
  sheet: { width: '100%', maxWidth: 430, maxHeight: '85%', borderTopWidth: 1, overflow: 'hidden' },
  handleWrap: { alignItems: 'center', paddingTop: 10, paddingBottom: 4 },
  handle: { width: 36, height: 3.5, borderRadius: 999 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  title: { fontSize: 15, fontWeight: '700' },
  body: { padding: 14, gap: 14, paddingBottom: 28 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  fieldBox: { flexBasis: '47%', flexGrow: 1, minWidth: 130, borderWidth: 1, padding: 8, gap: 4 },
  fieldLabel: { fontSize: 10.5, fontWeight: '600' },
  input: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 5, fontSize: 12, fontWeight: '700' },
  saveBtn: { paddingVertical: 10, alignItems: 'center' },
  saveText: { fontSize: 13, fontWeight: '700' },
});
