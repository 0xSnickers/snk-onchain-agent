import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { ActiveWatchChain, CreateWatchedWallet } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { getErrorMessage } from '@/core/http/apiError';
import { webGlass, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { readClipboardText } from '@/utils/platform';
import {
  WATCH_LABEL_MAX,
  WATCH_NOTE_MAX,
  normalizeOptionalText,
  resolveWatchApiErrorKey,
  validateWatchAddress,
  validateWatchMetadata,
} from '../utils/watchAddress';
import {
  WatchNetworkSegment,
  WatchSheetFooter,
  WatchSheetHeader,
} from './WatchWalletSheetChrome';
import { watchSheetStyles as styles } from './watchSheetStyles';

interface WatchWalletFormProps {
  chain: ActiveWatchChain;
  onChangeChain: (chain: ActiveWatchChain) => void;
  isSubmitting: boolean;
  serverError: unknown;
  onClearServerError: () => void;
  onSubmit: (input: CreateWatchedWallet) => void;
  onCancel: () => void;
}

export function WatchWalletForm({
  chain,
  onChangeChain,
  isSubmitting,
  serverError,
  onClearServerError,
  onSubmit,
  onCancel,
}: WatchWalletFormProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const [address, setAddress] = useState('');
  const [label, setLabel] = useState('');
  const [note, setNote] = useState('');
  const [validationKey, setValidationKey] = useState<string | null>(null);

  const serverErrorKey = resolveWatchApiErrorKey(serverError);
  const errorMessage = validationKey
    ? t(`watch.validation.${validationKey}`)
    : serverError
      ? serverErrorKey
        ? t(serverErrorKey)
        : getErrorMessage(serverError, t('watch.errors.generic'))
      : null;

  const handleSubmit = () => {
    const addrError = validateWatchAddress(chain, address);
    if (addrError) {
      setValidationKey(addrError);
      return;
    }
    const metaError = validateWatchMetadata(label, note);
    if (metaError) {
      setValidationKey(metaError);
      return;
    }
    setValidationKey(null);
    onSubmit({
      chain,
      address: address.trim(),
      label: normalizeOptionalText(label),
      note: normalizeOptionalText(note),
    });
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onCancel}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }, webGlass(12)]}>
        <Pressable
          testID="watch-add-backdrop"
          accessibilityRole="button"
          accessibilityLabel={t('watch.form.close')}
          onPress={onCancel}
          style={StyleSheet.absoluteFill}
        />

        <ScrollView
          testID="watch-add-form"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetContent}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceLow,
              borderColor: colors.hairlinePrimary,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
              paddingHorizontal: spacing.xl,
            },
            webGlow('0 -12px 48px rgba(183, 109, 255, 0.22)'),
          ]}
        >
          <WatchSheetHeader onCancel={onCancel} />

          <WatchNetworkSegment
            chain={chain}
            onSelectChain={(target) => {
              setValidationKey(null);
              onClearServerError();
              onChangeChain(target);
            }}
          />

          {/* Wallet Address Input */}
          <View style={styles.fieldBlock}>
            <View style={styles.fieldHeader}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                {t('watch.form.addressLabel')}
              </Text>
              <Text style={[styles.fieldHint, { color: colors.outline, fontFamily: fonts.mono }]}>
                {t('watch.form.addressHint')}
              </Text>
            </View>
            <View
              style={[
                styles.inputBox,
                {
                  backgroundColor: colors.surfaceLowest,
                  borderColor: validationKey ? colors.destructive : colors.hairline,
                  borderRadius: radius.lg,
                },
              ]}
            >
              <TextInput
                testID="watch-address-input"
                accessibilityLabel={t('watch.form.addressLabel')}
                value={address}
                onChangeText={(value) => {
                  setAddress(value);
                  if (validationKey) setValidationKey(null);
                  if (serverError) onClearServerError();
                }}
                placeholder={
                  chain === 'solana'
                    ? t('watch.form.addressPlaceholderSol')
                    : t('watch.form.addressPlaceholderBsc')
                }
                placeholderTextColor={colors.outline}
                autoCapitalize="none"
                autoCorrect={false}
                style={[styles.textInput, { color: colors.foreground, fontFamily: fonts.mono }]}
              />
              <Pressable
                testID="watch-paste-btn"
                accessibilityRole="button"
                onPress={async () => {
                  const clip = await readClipboardText();
                  if (clip) {
                    setAddress(clip.trim());
                    setValidationKey(null);
                    onClearServerError();
                  }
                }}
                style={[
                  styles.pasteBtn,
                  { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm },
                ]}
              >
                <MaterialSymbol name="content_paste" size={13} color={colors.primary} />
                <Text style={[styles.pasteText, { color: colors.primary, fontFamily: fonts.mono }]}>
                  {t('watch.form.paste')}
                </Text>
              </Pressable>
            </View>
          </View>

          {/* Custom Display Name */}
          <View style={styles.fieldBlock}>
            <View style={styles.fieldHeader}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                {t('watch.form.labelLabel')}
              </Text>
              <Text style={[styles.fieldHint, { color: colors.outline, fontFamily: fonts.mono }]}>
                {`${label.trim().length}/${WATCH_LABEL_MAX}`}
              </Text>
            </View>
            <View
              style={[
                styles.inputBox,
                {
                  backgroundColor: colors.surfaceLowest,
                  borderColor: colors.hairline,
                  borderRadius: radius.lg,
                },
              ]}
            >
              <TextInput
                testID="watch-label-input"
                accessibilityLabel={t('watch.form.labelLabel')}
                value={label}
                onChangeText={(value) => {
                  setLabel(value);
                  if (validationKey) setValidationKey(null);
                }}
                placeholder={t('watch.form.labelPlaceholder')}
                placeholderTextColor={colors.outline}
                style={[styles.textInput, { color: colors.foreground }]}
              />
            </View>
          </View>

          {/* Optional Note */}
          <View style={styles.fieldBlock}>
            <View style={styles.fieldHeader}>
              <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>
                {t('watch.form.noteLabel')}
              </Text>
              <Text style={[styles.fieldHint, { color: colors.outline, fontFamily: fonts.mono }]}>
                {`${note.trim().length}/${WATCH_NOTE_MAX}`}
              </Text>
            </View>
            <TextInput
              testID="watch-note-input"
              accessibilityLabel={t('watch.form.noteLabel')}
              value={note}
              onChangeText={(value) => {
                setNote(value);
                if (validationKey) setValidationKey(null);
              }}
              placeholder={t('watch.form.notePlaceholder')}
              placeholderTextColor={colors.outline}
              multiline
              style={[
                styles.multilineInput,
                {
                  backgroundColor: colors.surfaceLowest,
                  borderColor: colors.hairline,
                  borderRadius: radius.lg,
                  color: colors.foreground,
                },
              ]}
            />
          </View>

          {errorMessage ? (
            <View
              testID="watch-form-error"
              accessibilityRole="alert"
              style={[
                styles.errorBox,
                {
                  backgroundColor: colors.destructiveSoft,
                  borderColor: 'rgba(239, 68, 68, 0.35)',
                  borderRadius: radius.md,
                },
              ]}
            >
              <MaterialSymbol name="error" size={14} color={colors.destructive} />
              <Text style={[styles.errorText, { color: colors.destructive }]}>{errorMessage}</Text>
            </View>
          ) : null}

          <WatchSheetFooter isSubmitting={isSubmitting} onSubmit={handleSubmit} />
        </ScrollView>
      </View>
    </Modal>
  );
}
