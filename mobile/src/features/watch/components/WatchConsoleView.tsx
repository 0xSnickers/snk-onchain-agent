import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import { useTranslation } from 'react-i18next';
import type { ActiveWatchChain, WatchActivityFilter } from '@snk/contracts';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { canGoBackToOnchainRoute } from '@/features/sniper/components/RadarChromeBlocks';
import { useWalletUiStore } from '@/features/wallet';
import {
  useCreateWatchedWalletMutation,
  useDeleteWatchedWalletMutation,
  useUpdateWatchedWalletMutation,
  useWatchActivityQuery,
  useWatchedWalletsQuery,
} from '../hooks/useWatchData';
import { formatLiveTradeToast, useWatchStream } from '../hooks/useWatchStream';
import { getTodayShanghaiDate } from '../utils/watchActivity';
import { WatchActivitySection } from './WatchActivitySection';
import {
  WatchConsoleHeader,
  WatchEmptyWalletsCard,
  WatchTrackedSectionHeader,
} from './WatchChromeBlocks';
import { WatchKolSelectorRail } from './WatchKolSelectorRail';
import { watchStyles as styles } from './watchStyles';
import { WatchWalletCard } from './WatchWalletCard';
import { WatchWalletForm } from './WatchWalletForm';

export function WatchConsoleView() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const routeParams = useLocalSearchParams<{ walletId?: string | string[] }>();
  const routeWalletId = Array.isArray(routeParams.walletId)
    ? routeParams.walletId[0]
    : routeParams.walletId;

  const activeChain = useWalletUiStore((state) => state.activeChain);
  const setActiveChain = useWalletUiStore((state) => state.setActiveChain);
  const showToast = useWalletUiStore((state) => state.showToast);

  const watchChain: ActiveWatchChain = activeChain === 'solana' ? 'solana' : 'bsc';
  const [formOpen, setFormOpen] = useState(false);
  const [direction, setDirection] = useState<WatchActivityFilter>('TRADE');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayShanghaiDate());
  const [selectedByChain, setSelectedByChain] = useState<Partial<Record<ActiveWatchChain, string>>>(
    {},
  );

  const walletsQuery = useWatchedWalletsQuery(watchChain);
  const items = useMemo(() => walletsQuery.data?.items ?? [], [walletsQuery.data?.items]);
  const limit = walletsQuery.data?.limit ?? 100;

  const selectedWallet = useMemo(() => {
    const preferredId = selectedByChain[watchChain] ?? routeWalletId;
    if (preferredId) {
      const found = items.find((wallet) => wallet.id === preferredId);
      if (found) return found;
    }
    return items[0] ?? null;
  }, [items, selectedByChain, watchChain, routeWalletId]);

  const selectedIndex = selectedWallet
    ? Math.max(
        0,
        items.findIndex((wallet) => wallet.id === selectedWallet.id),
      )
    : 0;

  const activityQuery = useWatchActivityQuery(
    watchChain,
    direction,
    selectedWallet?.id ?? null,
    selectedDate,
    !walletsQuery.isPending,
  );

  const createMutation = useCreateWatchedWalletMutation(watchChain);
  const updateMutation = useUpdateWatchedWalletMutation(watchChain);
  const deleteMutation = useDeleteWatchedWalletMutation(watchChain);

  useWatchStream({
    chain: watchChain,
    enabled: items.length > 0,
    onTrade: (update) => {
      const msg = formatLiveTradeToast(watchChain, update, t);
      if (msg) showToast(msg);
    },
  });

  const firstActivityPage = activityQuery.data?.pages[0];
  const activityItems = useMemo(
    () => activityQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [activityQuery.data],
  );

  const handleBack = () => {
    const navState = typeof navigation?.getState === 'function' ? navigation.getState() : undefined;
    if (
      canGoBackToOnchainRoute(navState) &&
      typeof router.canGoBack === 'function' &&
      router.canGoBack()
    ) {
      router.back();
      return;
    }
    router.replace('/market');
  };

  const openAddForm = () => {
    createMutation.reset();
    setFormOpen(true);
  };

  if (walletsQuery.isPending && !walletsQuery.data) {
    return (
      <View style={styles.container}>
        <LoadingPanel variant="page" testID="watch-page-loading" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <WatchConsoleHeader
        count={items.length}
        limit={limit}
        isSuccess={walletsQuery.isSuccess}
        onBack={handleBack}
      />

      <View testID="watch-wallets-section" style={styles.sectionBlock}>
        <WatchTrackedSectionHeader
          count={items.length}
          isSuccess={walletsQuery.isSuccess}
          onAdd={openAddForm}
        />

        {walletsQuery.isError ? (
          <ErrorPanel error={walletsQuery.error} onRetry={() => void walletsQuery.refetch()} />
        ) : items.length === 0 ? (
          <WatchEmptyWalletsCard onAdd={openAddForm} />
        ) : (
          <View testID="watch-wallet-list" style={styles.sectionBlock}>
            <WatchKolSelectorRail
              wallets={items}
              selectedWalletId={selectedWallet?.id ?? null}
              onSelectWallet={(walletId) =>
                setSelectedByChain((prev) => ({ ...prev, [watchChain]: walletId }))
              }
            />
            {selectedWallet ? (
              <WatchWalletCard
                key={selectedWallet.id}
                wallet={selectedWallet}
                index={selectedIndex}
                isUpdating={
                  updateMutation.isPending && updateMutation.variables?.id === selectedWallet.id
                }
                isDeleting={
                  deleteMutation.isPending && deleteMutation.variables === selectedWallet.id
                }
                onUpdate={(id, input, callbacks) =>
                  updateMutation.mutate({ id, input }, callbacks)
                }
                onDelete={(id, callbacks) => deleteMutation.mutate(id, callbacks)}
                onNotify={showToast}
              />
            ) : null}
          </View>
        )}
      </View>

      <WatchActivitySection
        chain={watchChain}
        selectedWallet={selectedWallet}
        direction={direction}
        date={selectedDate}
        onChangeDirection={setDirection}
        onChangeDate={setSelectedDate}
        firstPage={firstActivityPage}
        items={activityItems}
        isPending={activityQuery.isPending}
        isFetching={activityQuery.isFetching}
        isError={activityQuery.isError}
        error={activityQuery.error}
        hasNextPage={Boolean(activityQuery.hasNextPage)}
        isFetchingNextPage={activityQuery.isFetchingNextPage}
        isFetchNextPageError={activityQuery.isFetchNextPageError}
        onRefresh={() => void activityQuery.refetch()}
        onLoadMore={() => void activityQuery.fetchNextPage()}
        onNotify={showToast}
      />

      {formOpen ? (
        <WatchWalletForm
          chain={watchChain}
          onChangeChain={(next) => {
            createMutation.reset();
            setActiveChain(next);
          }}
          isSubmitting={createMutation.isPending}
          serverError={createMutation.error}
          onClearServerError={() => createMutation.reset()}
          onSubmit={(input) => {
            createMutation.mutate(input, {
              onSuccess: (created) => {
                const targetChain: ActiveWatchChain = created.chain === 'solana' ? 'solana' : 'bsc';
                setSelectedByChain((prev) => ({ ...prev, [targetChain]: created.id }));
                setFormOpen(false);
                showToast(t('watch.toast.added'));
              },
            });
          }}
          onCancel={() => {
            createMutation.reset();
            setFormOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}
