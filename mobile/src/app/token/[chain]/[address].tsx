import { VaultShell } from '@/components/layout/VaultShell';
import { TokenDetailView } from '@/features/market';

export default function TokenDetailPage() {
  return (
    <VaultShell activeTab="market">
      <TokenDetailView />
    </VaultShell>
  );
}
