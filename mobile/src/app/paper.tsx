import { VaultShell } from '@/components/layout/VaultShell';
import { PaperBoardView } from '@/features/paper';

export default function PaperTradingPage() {
  return (
    <VaultShell activeTab="scanner">
      <PaperBoardView />
    </VaultShell>
  );
}
