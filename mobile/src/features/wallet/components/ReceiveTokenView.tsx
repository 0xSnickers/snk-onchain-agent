import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { QrMatrixGraphic } from '@/components/ui/SparklineBar';
import { EmptyPanel, ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { OFFICIAL_BSC_USDT_ADDRESS, OFFICIAL_SOLANA_USDT_MINT } from '@/components/ui/UsdtIcon';
import { webBlurOrb, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { shortAddress } from '@/utils/format';
import { copyText, shareText } from '@/utils/platform';
import { useWalletHoldingsQuery, useWalletStatusQuery } from '../hooks/useWalletData';
import { useWalletUiStore } from '../store/walletUiStore';
import { resolveEffectiveConnectState } from '../utils/bawConnect';
import {
  buildWalletScopeForAddress,
  isHoldingsMatchingConnectedWallet,
  resolveConnectedAddressForChain,
} from '../utils/connectedWallet';
import { ReceiveAmountModal } from './ReceiveAmountModal';
import { ReceiveDetailsCard } from './ReceiveDetailsCard';
import { receiveTokenStyles as styles } from './receiveTokenStyles';
import { WalletConnectPromptCard } from './WalletConnectPromptCard';

const BSC_ASSETS = ['BNB', 'USDT'] as const;
const SOLANA_ASSETS = ['SOL'] as const;

export function ReceiveTokenView() {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const showToast = useWalletUiStore((state) => state.showToast);

  const statusQuery = useWalletStatusQuery();
  const effectiveState = resolveEffectiveConnectState(statusQuery.data);
  const isConnected = effectiveState === 'CONNECTED';
  const connectedEntry = resolveConnectedAddressForChain(statusQuery.data, activeChain);
  const verifiedAddress = connectedEntry?.address ?? null;
  const connectedScope = verifiedAddress
    ? buildWalletScopeForAddress(activeChain, verifiedAddress)
    : undefined;

  const holdingsQuery = useWalletHoldingsQuery(Boolean(isConnected && verifiedAddress), {
    chain: activeChain,
    scope: connectedScope,
  });
  const matchedHoldings = isHoldingsMatchingConnectedWallet(
    holdingsQuery.data,
    statusQuery.data,
    activeChain,
  )
    ? holdingsQuery.data
    : undefined;

  const [assetIdx, setAssetIdx] = useState(0);
  const [requestedAmount, setRequestedAmount] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [draftAmount, setDraftAmount] = useState('');

  const assets = activeChain === 'solana' ? SOLANA_ASSETS : BSC_ASSETS;
  const symbol = assets[assetIdx % assets.length] ?? assets[0];
  const matchedAsset = matchedHoldings?.assets.find((item) => item.symbol.toUpperCase() === symbol);
  const tokenAddress =
    matchedAsset?.contractAddress ??
    (symbol === 'USDT'
      ? activeChain === 'solana'
        ? OFFICIAL_SOLANA_USDT_MINT
        : OFFICIAL_BSC_USDT_ADDRESS
      : null);
  const chainLabel = activeChain === 'solana' ? 'Solana' : 'BNB Chain';
  const chainTag = activeChain === 'solana' ? 'Solana (CT_501)' : 'BNB Chain (56)';
  // Amount is a human-readable request note, never an unsupported payment URI.
  const qrPayload = verifiedAddress ?? '';
  const sharePayload = [qrPayload, chainTag, requestedAmount ? `${requestedAmount} ${symbol}` : '']
    .filter(Boolean)
    .join('\n');

  if (statusQuery.isPending && !statusQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="receive-page-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.backHome')}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={[styles.backBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
          >
            <MaterialSymbol name="arrow_back" size={18} color={colors.foreground} />
          </Pressable>
          <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>
            {t('receive.title')}
          </Text>
          <View style={[styles.tagPill, { backgroundColor: colors.primarySoft, borderRadius: radius.pill }]}>
            <Text style={[styles.tagText, { color: colors.primary, fontFamily: fonts.mono }]}>{t('receive.badge')}</Text>
          </View>
        </View>
        <View style={[styles.multiBadge, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}>
          <ChainIcon chain={activeChain} size={11} rounded />
          <Text style={[styles.tagText, { color: colors.secondary }]}>{t('receive.multiChainBadge')}</Text>
        </View>
      </View>

      <View style={[styles.assetStrip, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
        <View style={styles.headerLeft}>
          <View style={styles.assetIconWrap}>
            <TokenAvatar
              testID="receive-asset-avatar"
              imageUrl={matchedAsset?.imageUrl}
              symbol={symbol}
              tokenAddress={tokenAddress}
              chain={activeChain}
              nativeChain={symbol === 'BNB' ? 'bsc' : symbol === 'SOL' ? 'solana' : null}
              size={34}
              fontSize={10.5}
              fontFamily="mono"
              fallbackText={symbol === 'USDT' ? '₮' : symbol.slice(0, 3)}
              fallbackBg={colors.surfaceHighest}
              fallbackColor={colors.tertiary}
            />
            <View style={[styles.miniChainBadge, { backgroundColor: colors.surfaceLowest }]}>
              <ChainIcon chain={activeChain} size={13} rounded />
            </View>
          </View>
          <View style={styles.assetNameRow}>
            <Text style={[styles.assetTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>{symbol}</Text>
            <View style={[styles.stdTag, { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm }]}>
              <Text style={[styles.stdTagText, { color: colors.mutedForeground }]}>
                {symbol === 'USDT' ? 'BEP20' : 'NATIVE'}
              </Text>
            </View>
            <View style={styles.chainHintRow}>
              <ChainIcon chain={activeChain} size={12} rounded />
              <Text style={[styles.chainHint, { color: colors.mutedForeground }]}>{chainLabel}</Text>
            </View>
          </View>
        </View>
        {assets.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setAssetIdx((prev) => (prev + 1) % assets.length)}
            style={[styles.switchBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.md }]}
          >
            <Text style={[styles.switchText, { color: colors.primary }]}>{t('receive.switchAsset')}</Text>
            <MaterialSymbol name="tune" size={13} color={colors.outline} />
          </Pressable>
        ) : null}
      </View>

      {statusQuery.isError ? (
        <ErrorPanel error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
      ) : !isConnected ? (
        <WalletConnectPromptCard
          testID="receive-unconnected-card"
          ctaTestID="receive-connect-cta"
          effectiveState={effectiveState}
          title={t('receive.unconnectedTitle')}
          description={t('receive.unconnectedBody')}
        />
      ) : !verifiedAddress ? (
        <EmptyPanel message={t('wallet.noChainAddressBody', { chain: chainLabel })} />
      ) : (
        <View
          style={[
            styles.qrCard,
            { backgroundColor: colors.surfaceLow, borderColor: colors.hairlinePrimary, borderRadius: radius.xl },
            webGlow('0 8px 28px rgba(0, 0, 0, 0.40)'),
          ]}
        >
          <View style={[styles.orbTL, webBlurOrb(44)]} pointerEvents="none" />
          <View style={[styles.orbBR, webBlurOrb(44)]} pointerEvents="none" />

          <View
            style={[
              styles.listenBadge,
              { backgroundColor: colors.surfaceHigh, borderColor: colors.hairlinePrimary, borderRadius: radius.pill },
            ]}
          >
            <View style={[styles.dot, { backgroundColor: colors.primary }]} />
            <Text style={[styles.listenText, { color: colors.foreground, fontFamily: fonts.mono }]}>
              {t('receive.vaultListen')}
            </Text>
          </View>

          <View style={[styles.qrFrame, { borderColor: colors.hairlinePrimary, borderRadius: radius.xl }]}>
            <QrMatrixGraphic value={qrPayload} size={164} variant="safevault" />
          </View>

          {requestedAmount ? (
            <Text style={[styles.reqTag, { color: colors.tertiary, fontFamily: fonts.mono }]}>
              {t('receive.requestedTag', { amount: requestedAmount, symbol })}
            </Text>
          ) : null}

          <View
            style={[
              styles.addrBar,
              { backgroundColor: 'rgba(31, 31, 40, 0.92)', borderColor: colors.hairline, borderRadius: radius.md },
            ]}
          >
            <View style={styles.addrLeft}>
              <MaterialSymbol name="account_balance_wallet" size={15} color={colors.outline} />
              <Text numberOfLines={1} style={[styles.addrText, { color: colors.foreground, fontFamily: fonts.mono }]}>
                {shortAddress(verifiedAddress)}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={async () => {
                const ok = await copyText(verifiedAddress);
                showToast(ok ? t('shell.copied') : t('shell.copyFailed'));
              }}
              style={[styles.copyChip, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}
            >
              <MaterialSymbol name="content_copy" size={13} color={colors.primary} />
              <Text style={[styles.copyChipText, { color: colors.primary, fontFamily: fonts.mono }]}>
                {t('receive.copyBtn')}
              </Text>
            </Pressable>
          </View>
        </View>
      )}

      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          disabled={!verifiedAddress}
          onPress={async () => {
            if (!verifiedAddress) return;
            const ok = await copyText(verifiedAddress);
            showToast(t(ok ? 'shell.copied' : 'shell.copyFailed'));
          }}
          style={[styles.actionBtn, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg, opacity: verifiedAddress ? 1 : 0.45 }]}
        >
          <MaterialSymbol name="copy_all" size={16} color={colors.primary} />
          <Text style={[styles.actionBtnText, { color: colors.foreground }]}>{t('receive.copyBtn')}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('receive.setAmountBtn')}
          disabled={!verifiedAddress}
          onPress={() => {
            setDraftAmount(requestedAmount);
            setModalOpen(true);
          }}
          style={[styles.actionBtn, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg, opacity: verifiedAddress ? 1 : 0.45 }]}
        >
          <MaterialSymbol name="request_quote" size={16} color={colors.secondary} />
          <Text style={[styles.actionBtnText, { color: colors.foreground }]}>{t('receive.setAmountBtn')}</Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('receive.shareBtn')}
          disabled={!verifiedAddress}
          onPress={async () => {
            if (!verifiedAddress) return;
            const ok = await shareText(t('receive.title'), sharePayload);
            if (!ok) showToast(t('shell.copyFailed'));
          }}
          style={[styles.actionBtn, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg, opacity: verifiedAddress ? 1 : 0.45 }]}
        >
          <MaterialSymbol name="share" size={16} color={colors.outline} />
          <Text style={[styles.actionBtnText, { color: colors.foreground }]}>{t('receive.shareBtn')}</Text>
        </Pressable>
      </View>

      <ReceiveDetailsCard activeChain={activeChain} />

      <ReceiveAmountModal
        visible={modalOpen}
        symbol={symbol}
        draftAmount={draftAmount}
        onChangeDraft={setDraftAmount}
        onClose={() => setModalOpen(false)}
        onApply={() => {
          if (draftAmount.trim() && !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(draftAmount.trim())) return;
          setRequestedAmount(draftAmount.trim());
          setModalOpen(false);
        }}
      />
    </View>
  );
}
