import { VaultShell } from '@/components/layout/VaultShell';
import { ActivityLogView } from '@/features/activity';

export default function ActivityPage() {
  return (
    <VaultShell activeTab="activity">
      <ActivityLogView />
    </VaultShell>
  );
}
