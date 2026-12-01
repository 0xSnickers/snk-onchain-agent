import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';

interface ReceiveAmountModalProps {
  visible: boolean;
  symbol: string;
  draftAmount: string;
  onChangeDraft: (val: string) => void;
  onClose: () => void;
  onApply: () => void;
}

export function ReceiveAmountModal({
  visible,
  symbol,
  draftAmount,
  onChangeDraft,
  onClose,
  onApply,
}: ReceiveAmountModalProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  const valid = !draftAmount.trim() || (/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(draftAmount.trim()) && Number(draftAmount) > 0);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }]}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceContainer,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
            },
          ]}
        >
          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
              {t('receive.modalTitle')}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('common.cancel')}
              hitSlop={6}
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
            >
              <MaterialSymbol name="close" size={18} color={colors.mutedForeground} />
            </Pressable>
          </View>
          <Text style={[styles.desc, { color: colors.mutedForeground }]}>{t('receive.modalDesc')}</Text>
          <View style={[styles.inputWrap, { backgroundColor: colors.surfaceHighest, borderRadius: radius.lg }]}>
            <TextInput
              accessibilityLabel={t('receive.modalTitle')}
              value={draftAmount}
              onChangeText={onChangeDraft}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={colors.outline}
              style={[styles.input, { color: colors.foreground, fontFamily: fonts.heading }]}
            />
            <View style={[styles.tagPill, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>
              <Text style={[styles.tagText, { color: colors.primary, fontFamily: fonts.mono }]}>{symbol}</Text>
            </View>
          </View>
          {!valid ? <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 12 }}>{t('receive.invalidAmount')}</Text> : null}
          <Pressable
            accessibilityRole="button"
            disabled={!valid}
            onPress={onApply}
            style={[styles.submit, { backgroundColor: colors.primary, borderRadius: radius.lg }]}
          >
            <Text style={[styles.submitText, { color: colors.primaryForeground }]}>
              {t('receive.modalApply')}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 430, padding: 20, gap: 13 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { fontSize: 17, fontWeight: '600' },
  closeBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  desc: { fontSize: 11.5, lineHeight: 17 },
  inputWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  input: { flex: 1, minWidth: 0, width: 0, fontSize: 24, fontWeight: '700' },
  tagPill: { paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { fontSize: 10, fontWeight: '700' },
  submit: { paddingVertical: 13, alignItems: 'center' },
  submitText: { fontSize: 14, fontWeight: '600' },
});
