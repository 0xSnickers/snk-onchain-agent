import { VaultShell } from '@/components/layout/VaultShell';
import { SendTokenView } from '@/features/wallet';

export default function SendPage() {
  return (
    <VaultShell activeTab="wallet">
      <SendTokenView />
    </VaultShell>
  );
}
