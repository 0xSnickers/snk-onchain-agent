import { VaultShell } from '@/components/layout/VaultShell';
import { ReceiveTokenView } from '@/features/wallet';

export default function ReceivePage() {
  return (
    <VaultShell activeTab="wallet">
      <ReceiveTokenView />
    </VaultShell>
  );
}
