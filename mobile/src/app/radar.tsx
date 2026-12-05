import { VaultShell } from '@/components/layout/VaultShell';
import { WatchRadarView } from '@/features/watch';

export default function RadarPage() {
  return (
    <VaultShell activeTab="radar">
      <WatchRadarView />
    </VaultShell>
  );
}
