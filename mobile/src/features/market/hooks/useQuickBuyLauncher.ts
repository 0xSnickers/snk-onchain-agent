import { useCallback } from 'react';
import { useWalletUiStore } from '@/features/wallet/store/walletUiStore';
import { createOfficialUsdtTarget } from '../utils/officialTokens';

/**
 * 统一的默认「兑换」唤起逻辑（供底栏中心 FAB 与主页「兑换」快捷键共用）。
 * 无指定代币时始终按当前链打开原生币 → 官方 USDT 交易对，不复用上次 MEME，也不拉取行情首条代币。
 */
export function useQuickBuyLauncher() {
  const openSwapPreview = useCallback(() => {
    const { activeChain, quickBuyTarget, openQuickBuy } = useWalletUiStore.getState();
    if (quickBuyTarget) return;
    openQuickBuy(createOfficialUsdtTarget(activeChain));
  }, []);

  return { openSwapPreview, isOpening: false };
}
