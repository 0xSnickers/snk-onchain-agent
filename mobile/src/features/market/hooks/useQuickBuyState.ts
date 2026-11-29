import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { MarketQuoteRequest, MarketSwapRequest } from '@snk/contracts';
import {
  buildWalletScopeForAddress,
  isHoldingsMatchingConnectedWallet,
  isWalletConnected,
  resolveConnectedAddressForChain,
  useWalletHoldingsQuery,
  useWalletStatusQuery,
  useWalletUiStore,
  type QuickBuyTarget,
} from '@/features/wallet';
import { safeTokenLabel, shortAddress } from '@/utils/format';
import { useMarketQuoteQuery, useMarketSwapMutation, useMarketTokenQuery } from './useMarketData';
import { isOfficialUsdtAddress } from '../utils/officialTokens';
import {
  compareDecimalStrings,
  formatQuickBuyError,
  formatQuoteFee,
  isPositiveDecimalAmount,
  presentSwapError,
  resolveLedgerPayBalance,
  sanitizeSwapImageUrl,
} from '../utils/quickBuyHelpers';

export const QUICK_BUY_SLIPPAGES = ['0.2%', '0.5%', '1.0%'] as const;
export type QuickBuySlippage = (typeof QUICK_BUY_SLIPPAGES)[number];

export function useQuickBuyState() {
  const { t } = useTranslation();
  const activeChain = useWalletUiStore((state) => state.activeChain);
  const target = useWalletUiStore((state) => state.quickBuyTarget);
  const closeQuickBuy = useWalletUiStore((state) => state.closeQuickBuy);
  const showToast = useWalletUiStore((state) => state.showToast);

  const [payAsset, setPayAssetState] = useState<'BNB' | 'SOL' | 'USDT'>(
    activeChain === 'solana' ? 'SOL' : 'BNB',
  );
  const [amount, setAmountState] = useState('');
  const [debouncedAmount, setDebouncedAmount] = useState('');
  const [slippage, setSlippageState] = useState<QuickBuySlippage>('0.5%');
  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [lookupAddress, setLookupAddress] = useState('');

  const swapMutation = useMarketSwapMutation();
  const { reset: resetSwapMutation } = swapMutation;

  const setAmount = (next: string) => {
    setAmountState(next);
    resetSwapMutation();
  };
  const setSlippage = (next: QuickBuySlippage) => {
    setSlippageState(next);
    resetSwapMutation();
  };

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedAmount(amount), 120);
    return () => clearTimeout(timer);
  }, [amount]);

  useEffect(() => {
    const trimmed = addressInput.trim();
    if (trimmed.length >= 32 && !/\s/.test(trimmed) && trimmed !== lookupAddress) {
      const timer = setTimeout(() => {
        setLookupAddress(trimmed);
        resetSwapMutation();
      }, 220);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [addressInput, lookupAddress, resetSwapMutation]);

  const handleAddressChange = (next: string) => {
    setAddressInput(next);
    if (!next.trim()) {
      setLookupAddress('');
      resetSwapMutation();
    }
  };

  const statusQuery = useWalletStatusQuery();
  const isConnected = isWalletConnected(statusQuery.data);
  const connectedAddress = resolveConnectedAddressForChain(statusQuery.data, activeChain)?.address;
  const connectedScope = connectedAddress ? buildWalletScopeForAddress(activeChain, connectedAddress) : undefined;
  const holdingsEnabled = Boolean(activeChain === 'bsc' && isConnected && connectedAddress);
  const holdingsQuery = useWalletHoldingsQuery(holdingsEnabled, { chain: activeChain, scope: connectedScope });
  const verifiedHoldings = isHoldingsMatchingConnectedWallet(holdingsQuery.data, statusQuery.data, activeChain)
    ? holdingsQuery.data
    : undefined;
  const tokenQuery = useMarketTokenQuery(activeChain, lookupAddress, lookupAddress.length > 0);
  const resolvedToken = lookupAddress.length > 0 && tokenQuery.isSuccess ? tokenQuery.data : null;
  const lookupLoading = lookupAddress.length > 0 && tokenQuery.isFetching;
  const lookupFailed = lookupAddress.length > 0 && tokenQuery.isError;
  const lookupError = lookupFailed ? formatQuickBuyError(tokenQuery.error, activeChain, t) : null;

  const targetChain = resolvedToken ? resolvedToken.chain : (target?.chain ?? activeChain);
  const chainMismatch = !resolvedToken && Boolean(target) && activeChain !== targetChain;
  const targetAddr = (target?.address ?? '').trim();
  const needsEnrich =
    Boolean(target) && !chainMismatch && !lookupAddress && !sanitizeSwapImageUrl(target?.imageUrl) &&
    targetAddr.length > 0 && targetAddr.toLowerCase() !== 'native' && !isOfficialUsdtAddress(targetAddr, target?.chain);
  const autoEnrichAddr = needsEnrich ? targetAddr : '';
  const enrichTokenQuery = useMarketTokenQuery(activeChain, autoEnrichAddr, autoEnrichAddr.length > 0);
  const enrichedImageUrl =
    autoEnrichAddr && enrichTokenQuery.isSuccess ? sanitizeSwapImageUrl(enrichTokenQuery.data.imageUrl) : null;

  const effectiveAddress = resolvedToken ? resolvedToken.address : (target?.address ?? '');
  const isNativeTarget = effectiveAddress.trim().toLowerCase() === 'native';
  const isOfficialUsdtTarget = isOfficialUsdtAddress(effectiveAddress, targetChain);
  const effectivePayAsset: 'BNB' | 'SOL' | 'USDT' =
    targetChain === 'solana' ? 'SOL' : isOfficialUsdtTarget && payAsset === 'USDT' ? 'BNB' : payAsset;
  const setPayAsset = (next: 'BNB' | 'SOL' | 'USDT') => {
    setPayAssetState(isOfficialUsdtTarget && next === 'USDT' ? 'BNB' : next);
    resetSwapMutation();
  };
  const trimmedAmount = amount.trim();
  const trimmedDebouncedAmount = debouncedAmount.trim();
  const amountValid = isPositiveDecimalAmount(trimmedAmount);
  const debouncedAmountValid = isPositiveDecimalAmount(trimmedDebouncedAmount);
  const validPayAsset =
    targetChain === 'solana'
      ? effectivePayAsset === 'SOL'
      : effectivePayAsset === 'BNB' || (effectivePayAsset === 'USDT' && !isOfficialUsdtTarget);
  const canQuote =
    Boolean(target) && !chainMismatch && !lookupLoading && !lookupFailed &&
    debouncedAmountValid && validPayAsset && effectiveAddress.trim().length > 0 && !isNativeTarget;

  const slippageValue = slippage.replace('%', '') as '0.2' | '0.5' | '1.0';
  const quoteRequest: MarketQuoteRequest | null = canQuote
    ? {
        chain: targetChain,
        tokenAddress: effectiveAddress,
        payAsset: effectivePayAsset,
        amount: trimmedDebouncedAmount,
        slippage: slippageValue,
      }
    : null;
  const quoteQuery = useMarketQuoteQuery(quoteRequest, canQuote);

  const symbolMissing = resolvedToken
    ? !resolvedToken.symbol?.trim()
    : !(target?.symbol ?? '').trim();
  const displaySymbol = resolvedToken
    ? symbolMissing
      ? shortAddress(resolvedToken.address)
      : safeTokenLabel(resolvedToken.symbol, shortAddress(resolvedToken.address))
    : safeTokenLabel(target?.symbol, shortAddress(target?.address));

  const effectiveTarget: QuickBuyTarget | null = target
    ? resolvedToken
      ? {
          chain: resolvedToken.chain,
          address: resolvedToken.address,
          symbol: displaySymbol,
          name: resolvedToken.name ?? shortAddress(resolvedToken.address),
          priceUsd: null,
          changePercent: null,
          volumeUsd: null,
          imageUrl: sanitizeSwapImageUrl(resolvedToken.imageUrl),
        }
      : {
          ...target,
          imageUrl: sanitizeSwapImageUrl(target.imageUrl) ?? enrichedImageUrl,
        }
    : null;

  const { balance: ledgerBalance, symbol: ledgerBalanceSymbol, canMax } = resolveLedgerPayBalance(
    activeChain,
    effectivePayAsset,
    verifiedHoldings,
    Boolean(verifiedHoldings),
  );
  const insufficientBalance = Boolean(
    amountValid && ledgerBalance != null && compareDecimalStrings(trimmedAmount, ledgerBalance) === 1,
  );

  const activeQuote =
    canQuote && amountValid && trimmedAmount === trimmedDebouncedAmount && quoteQuery.isSuccess
      ? quoteQuery.data
      : null;
  const quoteDisabledReason = chainMismatch
    ? t('quickBuy.chainMismatchBlocked')
    : lookupFailed
      ? t('quickBuy.quoteWaitingToken')
      : isNativeTarget
        ? t('quickBuy.quoteUnavailable')
        : trimmedAmount.length === 0
          ? t('quickBuy.quoteEnterAmount')
          : !amountValid
            ? t('quickBuy.invalidAmount')
            : null;
  const quoteError =
    canQuote && !quoteQuery.isFetching && quoteQuery.isError
      ? formatQuickBuyError(quoteQuery.error, targetChain, t)
      : null;
  const quoteLoading = Boolean(
    lookupLoading ||
      (canQuote &&
        amountValid &&
        (trimmedAmount !== trimmedDebouncedAmount || quoteQuery.isFetching || quoteQuery.isPending)),
  );
  const expectedPhrase = `确认兑换 ${trimmedAmount || '0'} ${effectivePayAsset}`;
  const feeDisplay = formatQuoteFee(activeQuote, displaySymbol, t);
  const submitDisabled = Boolean(
    !effectiveTarget ||
      chainMismatch ||
      lookupFailed ||
      lookupLoading ||
      isNativeTarget ||
      !amountValid ||
      insufficientBalance ||
      swapMutation.isPending,
  );

  const handleLookupSubmit = () => {
    const trimmed = addressInput.trim();
    if (!trimmed) return;
    resetSwapMutation();
    if (trimmed === lookupAddress) {
      void tokenQuery.refetch();
      return;
    }
    setLookupAddress(trimmed);
  };

  const handleClearAddress = () => {
    setAddressInput('');
    setLookupAddress('');
    resetSwapMutation();
  };

  const handleSubmit = () => {
    if (!effectiveTarget || swapMutation.isPending) return;
    if (chainMismatch) {
      showToast(t('quickBuy.chainMismatchBlocked'));
      return;
    }
    if (lookupFailed) {
      showToast(t('quickBuy.tokenLookupBlocked'));
      return;
    }
    if (!amountValid) {
      showToast(t('quickBuy.invalidAmount'));
      return;
    }
    if (insufficientBalance) {
      showToast(
        t('quickBuy.insufficientBalanceShort', {
          balance: ledgerBalance ?? '0',
          asset: effectivePayAsset,
        }),
      );
      return;
    }
    if (confirmPhrase !== expectedPhrase) {
      showToast(t('quickBuy.confirmMismatch', { amount: trimmedAmount, asset: effectivePayAsset }));
      return;
    }
    const payload: MarketSwapRequest = {
      chain: effectiveTarget.chain,
      tokenAddress: effectiveTarget.address,
      payAsset: effectivePayAsset,
      amount: trimmedAmount,
      slippage: slippageValue,
      confirmationText: confirmPhrase,
      ...(activeQuote?.fetchedAt ? { quoteFetchedAt: activeQuote.fetchedAt } : {}),
    };
    swapMutation.mutate(payload, {
      onSuccess: () => setConfirmPhrase(''),
    });
  };

  return {
    activeChain, target, effectiveTarget, closeQuickBuy, holdingsEnabled, holdingsQuery,
    payAsset: effectivePayAsset, setPayAsset, amount, setAmount, trimmedAmount,
    slippage, setSlippage, confirmPhrase, setConfirmPhrase, addressInput,
    setAddressInput: handleAddressChange, resolvedToken, lookupLoading, lookupError,
    handleLookupSubmit, handleClearAddress, chainMismatch, symbolMissing, displaySymbol,
    ledgerBalance, ledgerBalanceSymbol, canMax, insufficientBalance, activeQuote,
    quoteLoading, quoteError, quoteDisabledReason, feeDisplay, submitDisabled,
    isSubmitting: swapMutation.isPending,
    swapResult: swapMutation.isSuccess ? swapMutation.data : null,
    swapError: swapMutation.isError ? presentSwapError(swapMutation.error, targetChain, t) : null,
    retryQuote: () => void quoteQuery.refetch(),
    handleSubmit,
  };
}
