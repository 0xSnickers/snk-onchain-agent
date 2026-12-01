import { VaultShell } from '@/components/layout/VaultShell';
import { WalletDashboardView } from '@/features/wallet';

export default function WalletPage() {
  return (
    <VaultShell activeTab="wallet">
      <WalletDashboardView />
    </VaultShell>
  );
}
