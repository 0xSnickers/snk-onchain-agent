import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { ChainIcon } from '@/components/ui/ChainIcon';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { TokenAvatar } from '@/components/ui/TokenAvatar';
import { tabularNumStyle, webGlow, webGradient } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { adaptiveDecimal, safeTokenLabel, usd } from '@/utils/format';
import { copyText, readClipboardText } from '@/utils/platform';
import { useWalletHoldingsQuery, useWalletStatusQuery } from '../hooks/useWalletData';
import { useWalletUiStore } from '../store/walletUiStore';
import { resolveEffectiveConnectState } from '../utils/bawConnect';
import {
  buildWalletScopeForAddress,
  isHoldingsMatchingConnectedWallet,
  isValidAddressForChain,
  resolveConnectedAddressForChain,
} from '../utils/connectedWallet';
import { sendTokenStyles as styles } from './sendTokenStyles';
import { SendAmountCard } from './SendAmountCard';
import { SendGasSlippageCard, type GasTierKey, type SlippageOption } from './SendGasSlippageCard';
import { WalletConnectPromptCard } from './WalletConnectPromptCard';

export function SendTokenView() {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const showToast = useWalletUiStore((state) => state.showToast);

  const statusQuery = useWalletStatusQuery();
  const effectiveState = resolveEffectiveConnectState(statusQuery.data);
  const isConnected = effectiveState === 'CONNECTED';
  const connectedAddress = resolveConnectedAddressForChain(statusQuery.data, activeChain)?.address;
  const connectedScope = connectedAddress ? buildWalletScopeForAddress(activeChain, connectedAddress) : undefined;
  const holdingsQuery = useWalletHoldingsQuery(Boolean(isConnected && connectedAddress), {
    chain: activeChain,
    scope: connectedScope,
  });
  const verifiedHoldings = isHoldingsMatchingConnectedWallet(holdingsQuery.data, statusQuery.data, activeChain)
    ? holdingsQuery.data
    : undefined;

  const assets = verifiedHoldings?.assets ?? [];
  const [assetIdx, setAssetIdx] = useState(0);
  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('');
  const [activeRatio, setActiveRatio] = useState<number | null>(null);
  const [gasTier, setGasTier] = useState<GasTierKey>('turbo');
  const [slippage, setSlippage] = useState<SlippageOption>('0.5%');

  const currentAsset = assets[assetIdx % Math.max(1, assets.length)] ?? null;
  const symbol = safeTokenLabel(currentAsset?.symbol, activeChain === 'solana' ? 'SOL' : 'BNB');
  const balanceNum = currentAsset ? Number(currentAsset.balance) : NaN;
  const bnbPrice = verifiedHoldings?.bnbPriceUsd ? Number(verifiedHoldings.bnbPriceUsd) : null;
  const amountNum = Number(amount);
  const estFiat = symbol === 'BNB' && bnbPrice && Number.isFinite(amountNum) ? usd((amountNum * bnbPrice).toFixed(6)) : '—';
  const recipientValid = isValidAddressForChain(activeChain, recipient);
  const recipientInvalidText = activeChain === 'solana' ? t('send.recipientInvalidSolana') : t('send.recipientInvalid');
  const recipientPlaceholder = activeChain === 'solana' ? t('send.recipientPlaceholderSolana') : t('send.recipientPlaceholder');
  const chainTitle = activeChain === 'solana' ? 'Solana Mainnet' : 'BSC / EVM Mainnet';

  const handleSubmit = async () => {
    if (!isConnected || !connectedAddress) return showToast(t('wallet.unconnectedTitle'));
    if (!recipientValid) return showToast(recipientInvalidText);
    if (!currentAsset || !/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(amount.trim()) || !Number.isFinite(amountNum) || amountNum <= 0 || amountNum > balanceNum) {
      return showToast(t('quickBuy.invalidAmount'));
    }
    const ok = await copyText(
      `TRANSFER_INTENT chain=${activeChain} from=${connectedAddress} asset_contract=${currentAsset.contractAddress ?? 'native'} asset=${symbol} amount=${amount.trim()} to=${recipient.trim()} gas=${gasTier} slippage=${slippage}`,
    );
    showToast(t(ok ? 'send.preparedToast' : 'shell.copyFailed'));
  };

  if (statusQuery.isPending && !statusQuery.data) {
    return <View style={styles.container}><LoadingPanel variant="page" testID="send-page-loading" /></View>;
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.backHome')}
            hitSlop={6}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={[styles.backBtn, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}
          >
            <MaterialSymbol name="arrow_back" size={18} color={colors.foreground} />
          </Pressable>
          <View>
            <Text style={[styles.title, { color: colors.foreground, fontFamily: fonts.heading }]}>{t('send.title')}</Text>
            <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>{t('send.subtitle')}</Text>
          </View>
        </View>
        <View style={[styles.routePill, { backgroundColor: colors.surfaceHigh, borderRadius: radius.pill }]}>
          <View style={[styles.dot, { backgroundColor: colors.tertiary }]} />
          <Text style={[styles.routeText, { color: colors.foreground, fontFamily: fonts.mono }]}>{t('send.routeBadge')}</Text>
          <MaterialSymbol name="auto_mode" size={13} color={colors.primary} />
        </View>
      </View>

      {statusQuery.isError ? (
        <ErrorPanel error={statusQuery.error} onRetry={() => void statusQuery.refetch()} />
      ) : !isConnected ? (
        <WalletConnectPromptCard
          testID="send-unconnected-card"
          ctaTestID="send-connect-cta"
          effectiveState={effectiveState}
          compact
        />
      ) : holdingsQuery.isPending ? (
        <LoadingPanel testID="send-holdings-loading" />
      ) : holdingsQuery.isError ? (
        <ErrorPanel error={holdingsQuery.error} onRetry={() => void holdingsQuery.refetch()} />
      ) : null}

      <View style={[styles.card, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
        <View style={styles.headerRow}>
          <Text style={[styles.labelCaps, { color: colors.mutedForeground }]}>{t('send.sourceAsset')}</Text>
          <View style={styles.inlineMeta}>
            <ChainIcon chain={activeChain} size={13} rounded />
            <Text style={[styles.chainLabel, { color: colors.secondary, fontFamily: fonts.mono }]}>{chainTitle}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (assets.length > 1) setAssetIdx((prev) => (prev + 1) % assets.length);
          }}
          style={[styles.assetSelectRow, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline, borderRadius: radius.md }]}
        >
          <View style={styles.headerLeft}>
            <View style={styles.tokenIconWrap}>
              <TokenAvatar
                testID="send-asset-avatar"
                imageUrl={currentAsset?.imageUrl}
                symbol={symbol}
                nativeChain={currentAsset?.kind === 'NATIVE' || !currentAsset ? activeChain : null}
                size={34}
                fontSize={10.5}
                fontFamily="mono"
                fallbackText={symbol.slice(0, 3)}
                fallbackBg={colors.surfaceHighest}
                fallbackColor={colors.primary}
              />
              <View style={[styles.chainDotTag, { backgroundColor: colors.surfaceLowest }]}>
                <ChainIcon chain={activeChain} size={13} rounded />
              </View>
            </View>
            <View style={styles.assetInfoCol}>
              <View style={styles.inlineMeta}>
                <Text style={[styles.assetName, { color: colors.foreground, fontFamily: fonts.heading }]}>{symbol}</Text>
                <Text style={[styles.chainMeta, { color: colors.mutedForeground }]}>
                  {safeTokenLabel(currentAsset?.name, chainTitle)}
                </Text>
                {assets.length > 1 ? <MaterialSymbol name="unfold_more" size={14} color={colors.outline} /> : null}
              </View>
              <Text style={[styles.balanceText, tabularNumStyle, { color: colors.mutedForeground, fontFamily: fonts.mono }]}>
                {t('send.available')}{' '}
                <Text style={{ color: colors.foreground }}>
                  {currentAsset ? `${adaptiveDecimal(currentAsset.balance)} ${symbol}` : '—'}
                </Text>
              </Text>
            </View>
          </View>
          {Number.isFinite(balanceNum) && balanceNum > 0 ? (
            <Pressable
              onPress={() => {
                setAmount(String(currentAsset?.balance ?? '0'));
                setActiveRatio(1);
              }}
              style={[styles.maxBtn, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}
            >
              <Text style={[styles.maxText, { color: colors.primary, fontFamily: fonts.mono }]}>MAX</Text>
            </Pressable>
          ) : null}
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: colors.surfaceLow, borderColor: colors.hairline, borderRadius: radius.lg }]}>
        <View style={styles.headerRow}>
          <Text style={[styles.labelCaps, { color: colors.mutedForeground }]}>{t('send.recipientLabel')}</Text>
          {recipient.trim().length > 0 ? (
            <View style={styles.inlineMeta}>
              <MaterialSymbol name={recipientValid ? 'verified' : 'warning'} size={12} color={recipientValid ? colors.tertiary : colors.destructive} />
              <Text style={[styles.chainLabel, { color: recipientValid ? colors.tertiary : colors.destructive, fontFamily: fonts.mono }]}>
                {recipientValid ? t('send.recipientVerified') : recipientInvalidText}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={[styles.inputBox, { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline, borderRadius: radius.md }]}>
          <MaterialSymbol name="alternate_email" size={16} color={colors.outline} />
          <TextInput
            accessibilityLabel={t('send.recipientLabel')}
            value={recipient}
            onChangeText={setRecipient}
            placeholder={recipientPlaceholder}
            placeholderTextColor={colors.outline}
            style={[styles.addrInput, { color: colors.foreground, fontFamily: fonts.mono }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('send.paste')}
            hitSlop={6}
            onPress={async () => {
              const clip = await readClipboardText();
              if (clip) setRecipient(clip.trim());
            }}
            style={styles.iconActionBtn}
          >
            <MaterialSymbol name="content_paste" size={16} color={colors.mutedForeground} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('connect.title')} onPress={() => router.push('/connect')} style={styles.iconActionBtn}>
            <MaterialSymbol name="qr_code_scanner" size={16} color={colors.mutedForeground} />
          </Pressable>
        </View>
      </View>

      <SendAmountCard
        amount={amount}
        symbol={symbol}
        bnbPrice={bnbPrice}
        estFiat={estFiat}
        balanceNum={balanceNum}
        activeRatio={activeRatio}
        onChangeAmount={(val) => {
          setAmount(val);
          setActiveRatio(null);
        }}
        onSelectRatio={(ratio) => {
          setActiveRatio(ratio);
          if (Number.isFinite(balanceNum) && balanceNum > 0) {
            setAmount((balanceNum * ratio).toFixed(6).replace(/\.?0+$/, ''));
          }
        }}
      />

      <SendGasSlippageCard gasTier={gasTier} onSelectGas={setGasTier} slippage={slippage} onSelectSlippage={setSlippage} amount={amount} symbol={symbol} estFiat={estFiat} />

      <Pressable
        accessibilityRole="button"
        disabled={!isConnected || !currentAsset}
        onPress={() => void handleSubmit()}
        style={[
          styles.submitBtn,
          { backgroundColor: colors.primary, borderRadius: radius.lg, opacity: !isConnected || !currentAsset ? 0.45 : 1 },
          webGradient('linear-gradient(90deg, #b76dff 0%, #ddb7ff 50%, #842bd2 100%)'),
          webGlow('0 4px 22px rgba(183, 109, 255, 0.42)'),
        ]}
      >
        <MaterialSymbol name="verified_user" size={19} color={colors.primaryForeground} />
        <Text style={[styles.submitText, { color: colors.primaryForeground, fontFamily: fonts.heading }]}>{t('send.submit')}</Text>
      </Pressable>

      <View style={styles.lockNoticeRow}>
        <MaterialSymbol name="lock" size={13} color={colors.outline} />
        <Text style={[styles.notice, { color: colors.mutedForeground }]}>{t('send.delegatedBanner')}</Text>
      </View>
    </View>
  );
}
