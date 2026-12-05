import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ErrorPanel } from '@/components/ui/StateBanner';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useWalletUiStore } from '@/features/wallet';
import { webGlass, webGlow, webGradient } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { useQuickBuyState } from '../hooks/useQuickBuyState';
import { chainDisplayName } from '../utils/quickBuyHelpers';
import { QuickBuyControlsBar } from './QuickBuyControlsBar';
import { QuickBuySwapBox } from './QuickBuySwapBox';
import { QuickBuySwapStatus } from './QuickBuySwapStatus';
import { QuickBuyTargetStrip } from './QuickBuyTargetStrip';
import { QuickBuyTokenAddressBar } from './QuickBuyTokenAddressBar';

export function QuickBuySheet() {
  const target = useWalletUiStore((state) => state.quickBuyTarget);
  const scope = useWalletUiStore((state) => state.selectedWalletScope);
  const activeChain = useWalletUiStore((state) => state.activeChain);
  return target ? (
    <QuickBuyForm key={`${scope}:${activeChain}:${target.chain}:${target.address}`} />
  ) : null;
}

function QuickBuyForm() {
  const { t } = useTranslation();
  const { colors, fonts, radius, spacing } = useAppTheme();
  const vm = useQuickBuyState();

  if (!vm.target || !vm.effectiveTarget) return null;

  return (
    <Modal visible transparent animationType="slide" onRequestClose={vm.closeQuickBuy}>
      <View style={[styles.backdrop, { backgroundColor: colors.overlay }, webGlass(12)]}>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.sheetContent}
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceLow,
              borderColor: colors.hairlinePrimary,
              borderTopLeftRadius: radius.xxl,
              borderTopRightRadius: radius.xxl,
              paddingHorizontal: spacing.lg,
            },
            webGlow('0 -10px 40px rgba(0, 0, 0, 0.60)'),
          ]}
        >
          <View style={styles.handleWrap}>
            <View style={[styles.handle, { backgroundColor: colors.outlineVariant }]} />
          </View>

          <View style={styles.headerRow}>
            <View style={styles.headerTitleGroup}>
              <View style={[styles.boltBadge, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>
                <MaterialSymbol name="bolt" size={16} color={colors.primary} filled />
              </View>
              <Text
                testID="quickbuy-sheet-title"
                style={[styles.sheetTitle, { color: colors.foreground, fontFamily: fonts.heading }]}
              >
                {t('quickBuy.title')}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="close-quick-buy"
              onPress={vm.closeQuickBuy}
              style={[styles.circleBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
            >
              <MaterialSymbol name="close" size={16} color={colors.mutedForeground} />
            </Pressable>
          </View>

          <QuickBuyTargetStrip
            target={vm.effectiveTarget}
            decimals={vm.resolvedToken?.decimals ?? null}
            symbolMissing={vm.symbolMissing}
            isResolvedOnChain={Boolean(vm.resolvedToken)}
          />

          <QuickBuyTokenAddressBar
            chain={vm.activeChain}
            value={vm.addressInput}
            onChangeValue={vm.setAddressInput}
            onSubmitLookup={vm.handleLookupSubmit}
            onClear={vm.handleClearAddress}
            isLoading={vm.lookupLoading}
            resolvedToken={vm.resolvedToken}
            errorMessage={vm.lookupError}
          />

          {vm.chainMismatch ? (
            <View
              testID="quickbuy-chain-mismatch"
              style={[
                styles.mismatchBox,
                {
                  backgroundColor: colors.amberContainer,
                  borderColor: 'rgba(246, 190, 22, 0.35)',
                  borderRadius: radius.md,
                },
              ]}
            >
              <MaterialSymbol name="warning" size={13} color={colors.tertiary} />
              <Text style={[styles.mismatchText, { color: colors.tertiary }]}>
                {t('quickBuy.chainMismatch', {
                  activeChain: chainDisplayName(vm.activeChain),
                  targetChain: chainDisplayName(vm.target.chain),
                })}
              </Text>
            </View>
          ) : null}

          {vm.holdingsEnabled && vm.holdingsQuery.isError ? (
            <ErrorPanel error={vm.holdingsQuery.error} onRetry={() => void vm.holdingsQuery.refetch()} />
          ) : null}

          <QuickBuySwapBox
            workingChain={vm.activeChain}
            targetChain={vm.effectiveTarget.chain}
            tokenAddress={vm.effectiveTarget.address}
            symbol={vm.displaySymbol}
            imageUrl={vm.effectiveTarget.imageUrl}
            nativeTargetChain={vm.effectiveTarget.address.trim().toLowerCase() === 'native' ? vm.effectiveTarget.chain : null}
            payAsset={vm.payAsset}
            onChangePayAsset={vm.setPayAsset}
            amount={vm.amount}
            onChangeAmount={vm.setAmount}
            ledgerBalance={vm.ledgerBalance}
            ledgerBalanceSymbol={vm.ledgerBalanceSymbol}
            canMax={vm.canMax}
            insufficientBalance={vm.insufficientBalance}
            quote={vm.activeQuote}
            quoteLoading={vm.quoteLoading}
            quoteError={vm.quoteError}
            quoteDisabledReason={vm.quoteDisabledReason}
            onRetryQuote={vm.retryQuote}
          />

          <QuickBuyControlsBar
            chain={vm.activeChain}
            quote={vm.activeQuote}
            slippage={vm.slippage}
            onChangeSlippage={vm.setSlippage}
            feeDisplay={vm.feeDisplay}
          />

          <View style={styles.confirmBlock}>
            <Text style={[styles.boxLabel, { color: colors.mutedForeground }]}>
              {t('quickBuy.confirmInputLabel')}
            </Text>
            <TextInput
              testID="quickbuy-confirm-input"
              accessibilityLabel={t('quickBuy.confirmInputLabel')}
              value={vm.confirmPhrase}
              onChangeText={vm.setConfirmPhrase}
              placeholder={t('quickBuy.confirmPlaceholder', { amount: vm.trimmedAmount || '0', asset: vm.payAsset })}
              placeholderTextColor={colors.outline}
              style={[
                styles.phraseInput,
                {
                  backgroundColor: colors.surfaceContainer,
                  borderColor: colors.hairline,
                  color: colors.foreground,
                  borderRadius: radius.md,
                  fontFamily: fonts.mono,
                },
              ]}
            />
          </View>

          <Pressable
            testID="quickbuy-submit-btn"
            accessibilityRole="button"
            disabled={vm.submitDisabled}
            accessibilityState={{ disabled: vm.submitDisabled, busy: vm.isSubmitting }}
            onPress={vm.handleSubmit}
            style={[
              styles.submitBtn,
              {
                backgroundColor: vm.submitDisabled ? colors.surfaceHigh : colors.primary,
                borderRadius: radius.lg,
                opacity: vm.submitDisabled ? 0.5 : 1,
              },
              !vm.submitDisabled && webGradient('linear-gradient(90deg, #ddb7ff 0%, #c0c1ff 100%)'),
              !vm.submitDisabled && webGlow('0 6px 24px rgba(221, 183, 255, 0.34)'),
            ]}
          >
            <MaterialSymbol
              name="bolt"
              size={17}
              color={vm.submitDisabled ? colors.mutedForeground : colors.primaryForeground}
              filled
            />
            <Text
              style={[
                styles.submitText,
                {
                  color: vm.submitDisabled ? colors.mutedForeground : colors.primaryForeground,
                  fontFamily: fonts.heading,
                },
              ]}
            >
              {vm.isSubmitting
                ? t('quickBuy.submittingSwap')
                : t('quickBuy.submitSwap', { amount: vm.trimmedAmount || '0', asset: vm.payAsset })}
            </Text>
          </Pressable>

          <QuickBuySwapStatus result={vm.swapResult} error={vm.swapError} />
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheetContent: { gap: 7, paddingVertical: 10, paddingBottom: 16 },
  sheet: { flexGrow: 0, maxHeight: '92%', width: '100%', maxWidth: 430, borderTopWidth: 1 },
  handleWrap: { alignItems: 'center', marginTop: -2, marginBottom: 0 },
  handle: { width: 36, height: 3.5, borderRadius: 999 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerTitleGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  boltBadge: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  sheetTitle: { fontSize: 16.5, fontWeight: '700' },
  circleBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  mismatchBox: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, borderWidth: 1, paddingHorizontal: 9, paddingVertical: 6 },
  mismatchText: { fontSize: 10.5, lineHeight: 14, flex: 1 },
  boxLabel: { fontSize: 10, fontWeight: '600', letterSpacing: 0.4 },
  confirmBlock: { gap: 4 },
  phraseInput: { borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7, fontSize: 11.5 },
  submitBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 11 },
  submitText: { fontSize: 14.5, fontWeight: '700' },
});
