import { useState } from 'react';
import { Image, Pressable, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { WatchChain } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import { watchStyles as styles } from './watchStyles';

export function WatchAddressStrip({
  address,
  onCopy,
  onOpenExplorer,
}: {
  address: string;
  onCopy: () => void;
  onOpenExplorer: () => void;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  return (
    <View
      style={[
        styles.addressBox,
        {
          backgroundColor: colors.surfaceLowest,
          borderColor: colors.hairline,
          borderRadius: radius.md,
        },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('watch.card.copyAddress')}
        onPress={onCopy}
        style={styles.addressPressWrap}
      >
        <Text
          numberOfLines={1}
          ellipsizeMode="middle"
          selectable
          style={[styles.addressText, { color: colors.mutedForeground, fontFamily: fonts.mono }]}
        >
          {address}
        </Text>
      </Pressable>
      <View style={styles.iconBtnGroup}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('watch.card.copyAddress')}
          hitSlop={4}
          onPress={onCopy}
          style={[styles.miniActionBtn, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}
        >
          <MaterialSymbol name="content_copy" size={12} color={colors.primary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('watch.card.openExplorer')}
          hitSlop={4}
          onPress={onOpenExplorer}
          style={[styles.miniActionBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm }]}
        >
          <MaterialSymbol name="open_in_new" size={12} color={colors.secondary} />
        </Pressable>
      </View>
    </View>
  );
}

export function WatchWalletAvatar({
  walletId,
  chain,
  avatarUrl,
  index,
  size = 36,
  highlighted = false,
}: {
  walletId: string;
  chain: WatchChain;
  avatarUrl?: string | null;
  index: number;
  size?: number;
  highlighted?: boolean;
}) {
  const { colors, fonts, radius } = useAppTheme();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const uri =
    typeof avatarUrl === 'string' &&
    avatarUrl !== failedUrl &&
    /^https:\/\/[^/\s]+/i.test(avatarUrl)
      ? avatarUrl
      : null;

  return (
    <View
      style={[
        styles.walletAvatar,
        {
          width: size,
          height: size,
          backgroundColor: chain === 'solana' ? colors.primarySoft : colors.tertiarySoft,
          borderRadius: size <= 24 ? radius.pill : radius.md,
          borderWidth: highlighted ? 1.5 : 1,
          borderColor: highlighted ? colors.primary : colors.hairline,
        },
      ]}
    >
      {uri ? (
        <Image
          testID={`watch-wallet-avatar-img-${walletId}`}
          source={{ uri }}
          onError={() => setFailedUrl(uri)}
          style={styles.walletAvatarImg}
        />
      ) : (
        <Text
          style={[
            styles.walletIndexText,
            {
              fontSize: size <= 24 ? 9 : size <= 32 ? 10.5 : 12,
              color: chain === 'solana' ? colors.primary : colors.tertiary,
              fontFamily: fonts.mono,
            },
          ]}
        >
          {String(index + 1).padStart(2, '0')}
        </Text>
      )}
    </View>
  );
}

export function WatchCardEditForm({
  walletId,
  draftLabel,
  draftNote,
  editError,
  isUpdating,
  onChangeLabel,
  onChangeNote,
  onCancel,
  onSave,
}: {
  walletId: string;
  draftLabel: string;
  draftNote: string;
  editError: string | null;
  isUpdating: boolean;
  onChangeLabel: (value: string) => void;
  onChangeNote: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useAppTheme();

  return (
    <View style={styles.fieldGroup}>
      <Text style={[styles.walletMeta, { color: colors.outline }]}>{t('watch.edit.addressLocked')}</Text>
      <View
        style={[
          styles.inputRow,
          {
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        <TextInput
          testID={`watch-edit-label-${walletId}`}
          accessibilityLabel={t('watch.form.labelLabel')}
          value={draftLabel}
          onChangeText={onChangeLabel}
          placeholder={t('watch.form.labelPlaceholder')}
          placeholderTextColor={colors.outline}
          style={[styles.textInput, { color: colors.foreground }]}
        />
      </View>
      <TextInput
        testID={`watch-edit-note-${walletId}`}
        accessibilityLabel={t('watch.form.noteLabel')}
        value={draftNote}
        onChangeText={onChangeNote}
        placeholder={t('watch.form.notePlaceholder')}
        placeholderTextColor={colors.outline}
        multiline
        style={[
          styles.multilineInput,
          {
            backgroundColor: colors.surfaceContainer,
            borderColor: colors.hairline,
            borderRadius: radius.md,
            color: colors.foreground,
          },
        ]}
      />
      {editError ? (
        <Text style={[styles.errorText, { color: colors.destructive }]}>{editError}</Text>
      ) : null}
      <View style={styles.formActions}>
        <Pressable
          accessibilityRole="button"
          onPress={onCancel}
          style={[
            styles.secondaryBtn,
            { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.md },
          ]}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.mutedForeground }]}>
            {t('watch.edit.cancel')}
          </Text>
        </Pressable>
        <Pressable
          testID={`watch-edit-save-${walletId}`}
          accessibilityRole="button"
          disabled={isUpdating}
          onPress={onSave}
          style={[styles.primaryBtn, { backgroundColor: colors.primary, borderRadius: radius.md }]}
        >
          <Text style={[styles.primaryBtnText, { color: colors.primaryForeground }]}>
            {isUpdating ? t('watch.edit.saving') : t('watch.edit.save')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function WatchCardDeleteConfirm({
  walletId,
  isDeleting,
  onCancel,
  onConfirm,
}: {
  walletId: string;
  isDeleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useAppTheme();

  return (
    <View
      testID={`watch-delete-confirm-${walletId}`}
      style={[
        styles.confirmBox,
        {
          backgroundColor: 'rgba(239, 68, 68, 0.10)',
          borderColor: 'rgba(239, 68, 68, 0.35)',
          borderRadius: radius.md,
        },
      ]}
    >
      <Text style={[styles.confirmText, { color: colors.destructive }]}>
        {t('watch.card.confirmDeleteText')}
      </Text>
      <View style={styles.formActions}>
        <Pressable
          accessibilityRole="button"
          onPress={onCancel}
          style={[
            styles.secondaryBtn,
            { backgroundColor: colors.surfaceHigh, borderColor: colors.hairline, borderRadius: radius.md },
          ]}
        >
          <Text style={[styles.secondaryBtnText, { color: colors.mutedForeground }]}>
            {t('watch.card.cancelDeleteBtn')}
          </Text>
        </Pressable>
        <Pressable
          testID={`watch-delete-confirm-btn-${walletId}`}
          accessibilityRole="button"
          disabled={isDeleting}
          onPress={onConfirm}
          style={[styles.primaryBtn, { backgroundColor: colors.destructive, borderRadius: radius.md }]}
        >
          <Text style={[styles.primaryBtnText, { color: '#ffffff' }]}>
            {isDeleting ? t('watch.card.deleting') : t('watch.card.confirmDeleteBtn')}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
