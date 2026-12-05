import { VaultShell } from '@/components/layout/VaultShell';
import { MarketFeedView } from '@/features/market';

export default function MarketPage() {
  return (
    <VaultShell activeTab="market">
      <MarketFeedView />
    </VaultShell>
  );
}
