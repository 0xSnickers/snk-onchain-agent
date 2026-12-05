import { VaultShell } from '@/components/layout/VaultShell';
import { ScannerBoardView } from '@/features/scanner';

export default function ScannerPage() {
  return (
    <VaultShell activeTab="scanner">
      <ScannerBoardView />
    </VaultShell>
  );
}
