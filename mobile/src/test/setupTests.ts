import {
  resetWalletUiPersistenceForTest,
  useWalletUiStore,
} from '@/features/wallet/store/walletUiStore';
import { usePreferencesStore } from '@/stores/preferencesStore';
import '@/i18n';

beforeEach(() => {
  usePreferencesStore.setState({ locale: 'zh-CN' });
  resetWalletUiPersistenceForTest();
});

afterEach(() => {
  useWalletUiStore.getState().clearToast();
  resetWalletUiPersistenceForTest();
});
