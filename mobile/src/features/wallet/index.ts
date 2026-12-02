export { walletApi, type HealthResult } from './api/walletApi';
export {
  useAgentConfigQuery,
  useHealthQuery,
  useMarketNativePricesQuery,
  useWalletHoldingsQuery,
  useWalletIdentityQuery,
  useWalletSigninMutation,
  useWalletSignoutMutation,
  useWalletStatusQuery,
  walletKeys,
} from './hooks/useWalletData';
export { useWalletUiStore, type QuickBuyTarget } from './store/walletUiStore';
export {
  buildWalletScopeForAddress,
  isHoldingsMatchingConnectedWallet,
  isValidAddressForChain,
  isWalletConnected,
  resolveConnectedAddresses,
  resolveConnectedAddressForChain,
} from './utils/connectedWallet';
export { resolveEffectiveConnectState, chainBadgeForId } from './utils/bawConnect';
export { WalletDashboardView } from './components/WalletDashboardView';
export { WalletConnectPromptCard } from './components/WalletConnectPromptCard';
export { SendTokenView } from './components/SendTokenView';
export { ReceiveTokenView } from './components/ReceiveTokenView';
export { SessionConnectView } from './components/SessionConnectView';
