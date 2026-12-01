import { VaultShell } from '@/components/layout/VaultShell';
import { WatchConsoleView } from '@/features/watch';

export default function WatchPage() {
  return (
    <VaultShell activeTab="market">
      <WatchConsoleView />
    </VaultShell>
  );
}
