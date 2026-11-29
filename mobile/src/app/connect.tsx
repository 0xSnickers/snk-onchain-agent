import { VaultShell } from '@/components/layout/VaultShell';
import { SessionConnectView } from '@/features/wallet';

export default function ConnectPage() {
  return (
    <VaultShell activeTab="wallet">
      <SessionConnectView />
    </VaultShell>
  );
}
