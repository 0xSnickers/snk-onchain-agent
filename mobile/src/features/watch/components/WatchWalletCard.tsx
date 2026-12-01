import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { UpdateWatchedWallet, WatchedWallet } from '@snk/contracts';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { getErrorMessage } from '@/core/http/apiError';
import { webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { formatRelativeTime, shortAddress } from '@/utils/format';
import { copyText, openExternalUrl } from '@/utils/platform';
import {
  explorerAddressUrl,
  normalizeOptionalText,
  resolveWatchApiErrorKey,
  sanitizeUntrustedText,
  validateWatchMetadata,
} from '../utils/watchAddress';
import {
  WatchAddressStrip,
  WatchCardDeleteConfirm,
  WatchCardEditForm,
  WatchWalletAvatar,
} from './WatchCardActions';
import { watchStyles as styles } from './watchStyles';

interface WatchWalletCardProps {
  wallet: WatchedWallet;
  index?: number;
  isUpdating: boolean;
  isDeleting: boolean;
  onUpdate: (
    id: string,
    input: UpdateWatchedWallet,
    callbacks: { onSuccess: () => void; onError: (error: unknown) => void },
  ) => void;
  onDelete: (id: string, callbacks: { onSuccess: () => void; onError: (error: unknown) => void }) => void;
  onNotify: (message: string) => void;
}

export function WatchWalletCard({
  wallet,
  index = 0,
  isUpdating,
  isDeleting,
  onUpdate,
  onDelete,
  onNotify,
}: WatchWalletCardProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();

  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [draftLabel, setDraftLabel] = useState(wallet.label ?? '');
  const [draftNote, setDraftNote] = useState(wallet.note ?? '');
  const [editError, setEditError] = useState<string | null>(null);

  const safeLabel = sanitizeUntrustedText(wallet.label);
  const safeNote = sanitizeUntrustedText(wallet.note);
  const displayTitle = safeLabel || shortAddress(wallet.address);
  const chainLabel = wallet.chain === 'solana' ? 'SOL' : wallet.chain.toUpperCase();
  const safeTwitter =
    typeof wallet.twitterUsername === 'string' &&
    /^[A-Za-z0-9_]{1,32}$/.test(wallet.twitterUsername)
      ? wallet.twitterUsername
      : null;

  const startEdit = () => {
    setConfirmingDelete(false);
    setDraftLabel(wallet.label ?? '');
    setDraftNote(wallet.note ?? '');
    setEditError(null);
    setEditing(true);
  };

  const handleCopyAddress = async () => {
    const ok = await copyText(wallet.address);
    onNotify(t(ok ? 'shell.copied' : 'shell.copyFailed'));
  };

  const handleSave = () => {
    const metaError = validateWatchMetadata(draftLabel, draftNote);
    if (metaError) {
      setEditError(t(`watch.validation.${metaError}`));
      return;
    }
    setEditError(null);
    onUpdate(
      wallet.id,
      { label: normalizeOptionalText(draftLabel), note: normalizeOptionalText(draftNote) },
      {
        onSuccess: () => {
          setEditing(false);
          onNotify(t('watch.toast.updated'));
        },
        onError: (err) => {
          const key = resolveWatchApiErrorKey(err);
          setEditError(key ? t(key) : getErrorMessage(err, t('watch.errors.generic')));
        },
      },
    );
  };

  return (
    <View
      testID={`watch-wallet-card-${wallet.id}`}
      style={[
        styles.spotlightCard,
        {
          backgroundColor: colors.surfaceLow,
          borderColor: confirmingDelete ? 'rgba(239, 68, 68, 0.45)' : colors.hairlinePrimary,
          borderRadius: radius.lg,
        },
        webGlow('0 6px 24px rgba(0, 0, 0, 0.32)'),
      ]}
    >
      <View style={styles.walletTopRow}>
        <View style={styles.walletTitleGroup}>
          <WatchWalletAvatar
            walletId={wallet.id}
            chain={wallet.chain}
            avatarUrl={wallet.avatarUrl}
            index={index}
            size={42}
            highlighted
          />
          <View style={styles.flexCol}>
            <View style={styles.walletNameRow}>
              <Text
                numberOfLines={1}
                style={[styles.walletName, { color: colors.foreground, fontFamily: fonts.heading }]}
              >
                {displayTitle}
              </Text>
              <View
                style={[
                  styles.chainTag,
                  {
                    backgroundColor: wallet.chain === 'solana' ? colors.primarySoft : colors.tertiarySoft,
                    borderRadius: radius.sm,
                  },
                ]}
              >
                <ChainIcon chain={wallet.chain === 'solana' ? 'solana' : 'bsc'} size={11} rounded />
                <Text
                  style={[
                    styles.chainTagText,
                    {
                      color: wallet.chain === 'solana' ? colors.primary : colors.tertiary,
                      fontFamily: fonts.mono,
                    },
                  ]}
                >
                  {chainLabel}
                </Text>
              </View>
            </View>
            <View style={styles.walletMetaRow}>
              {safeTwitter ? (
                <Pressable
                  testID={`watch-wallet-twitter-${wallet.id}`}
                  accessibilityRole="link"
                  onPress={async () => {
                    const ok = await openExternalUrl(`https://x.com/${safeTwitter}`);
                    if (!ok) onNotify(t('watch.toast.explorerFailed'));
                  }}
                >
                  <Text style={[styles.walletTwitter, { color: colors.primary, fontFamily: fonts.mono }]}>
                    @{safeTwitter}
                  </Text>
                </Pressable>
              ) : null}
              <Text style={[styles.walletMeta, { color: colors.outline, fontFamily: fonts.mono }]}>
                {safeTwitter ? '· ' : ''}
                {t('watch.card.addedAt', { time: formatRelativeTime(wallet.createdAt) })}
              </Text>
            </View>
          </View>
        </View>

        {!editing && !confirmingDelete ? (
          <View style={styles.headerIconActions}>
            <Pressable
              testID={`watch-edit-btn-${wallet.id}`}
              accessibilityRole="button"
              accessibilityLabel={t('watch.card.editBtn')}
              hitSlop={4}
              onPress={startEdit}
              style={[
                styles.squareIconBtn,
                {
                  backgroundColor: colors.surfaceHigh,
                  borderColor: colors.hairline,
                  borderRadius: radius.sm,
                },
              ]}
            >
              <MaterialSymbol name="tune" size={14} color={colors.secondary} />
            </Pressable>
            <Pressable
              testID={`watch-delete-btn-${wallet.id}`}
              accessibilityRole="button"
              accessibilityLabel={t('watch.card.deleteBtn')}
              hitSlop={4}
              onPress={() => {
                setEditing(false);
                setConfirmingDelete(true);
              }}
              style={[
                styles.squareIconBtn,
                {
                  backgroundColor: colors.destructiveSoft,
                  borderColor: 'rgba(239, 68, 68, 0.25)',
                  borderRadius: radius.sm,
                },
              ]}
            >
              <MaterialSymbol name="close" size={14} color={colors.destructive} />
            </Pressable>
          </View>
        ) : null}
      </View>

      <WatchAddressStrip
        address={wallet.address}
        onCopy={() => void handleCopyAddress()}
        onOpenExplorer={async () => {
          const ok = await openExternalUrl(explorerAddressUrl(wallet.chain, wallet.address));
          if (!ok) onNotify(t('watch.toast.explorerFailed'));
        }}
      />

      {safeNote && !editing ? (
        <View
          style={[
            styles.noteRow,
            {
              backgroundColor: colors.surfaceContainer,
              borderColor: colors.hairline,
              borderRadius: radius.sm,
            },
          ]}
        >
          <MaterialSymbol name="notes" size={13} color={colors.outline} />
          <Text style={[styles.noteText, { color: colors.mutedForeground }]}>{safeNote}</Text>
        </View>
      ) : null}

      {editing ? (
        <WatchCardEditForm
          walletId={wallet.id}
          draftLabel={draftLabel}
          draftNote={draftNote}
          editError={editError}
          isUpdating={isUpdating}
          onChangeLabel={(value) => {
            setDraftLabel(value);
            if (editError) setEditError(null);
          }}
          onChangeNote={(value) => {
            setDraftNote(value);
            if (editError) setEditError(null);
          }}
          onCancel={() => setEditing(false)}
          onSave={handleSave}
        />
      ) : null}

      {confirmingDelete ? (
        <WatchCardDeleteConfirm
          walletId={wallet.id}
          isDeleting={isDeleting}
          onCancel={() => setConfirmingDelete(false)}
          onConfirm={() =>
            onDelete(wallet.id, {
              onSuccess: () => {
                setConfirmingDelete(false);
                onNotify(t('watch.toast.deleted'));
              },
              onError: (err) => {
                const key = resolveWatchApiErrorKey(err);
                onNotify(key ? t(key) : getErrorMessage(err, t('watch.errors.generic')));
              },
            })
          }
        />
      ) : null}
    </View>
  );
}
