import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { guardSafeguardConsoleStyles as styles } from './guardSafeguardConsoleStyles';
import { useTranslation } from 'react-i18next';
import type { SniperControls } from '@snk/contracts';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { ErrorPanel, LoadingPanel } from '@/components/ui/StateBanner';
import { useAgentConfigQuery, useWalletUiStore } from '@/features/wallet';
import { tabularNumStyle, webGlow } from '@/theme/cyberStyles';
import { useAppTheme } from '@/theme/useAppTheme';
import { useSaveSniperControlsMutation, useSniperBoardQuery } from '../hooks/useSniperData';
import { AppearancePreferencesCard } from './AppearancePreferencesCard';

const CAP_PRESETS = ['10', '20', '50'] as const;

function CyberSwitch({
  value,
  onToggle,
  label,
}: {
  value: boolean;
  onToggle: () => void;
  label: string;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      onPress={onToggle}
      style={[
        styles.switchTrack,
        { backgroundColor: value ? colors.primary : colors.surfaceHighest },
        value ? webGlow('0 0 10px rgba(221, 183, 255, 0.35)') : null,
      ]}
    >
      <View
        style={[
          styles.switchThumb,
          {
            backgroundColor: value ? colors.primaryForeground : colors.mutedForeground,
            alignSelf: value ? 'flex-end' : 'flex-start',
          },
        ]}
      />
    </Pressable>
  );
}

function GuardControlsForm({
  initial,
  rpcConfigured,
  executionEnabled,
}: {
  initial: SniperControls;
  rpcConfigured: boolean | undefined;
  executionEnabled: boolean | undefined;
}) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const showToast = useWalletUiStore((state) => state.showToast);
  const saveMutation = useSaveSniperControlsMutation();

  const [armed, setArmed] = useState(initial.armed);
  const [maxUsd, setMaxUsd] = useState(String(initial.maxUsd));
  const [dailyUsdCap, setDailyUsdCap] = useState(String(initial.dailyUsdCap));
  const [minProgress, setMinProgress] = useState(String(initial.minProgress));
  const [minAgentWallets, setMinAgentWallets] = useState(String(initial.minAgentWallets));

  const submitControls = (nextArmed: boolean) => {
    saveMutation.mutate(
      {
        armed: nextArmed,
        maxUsd: Number(maxUsd) || 20,
        dailyUsdCap: Number(dailyUsdCap) || 60,
        minProgress: Math.min(70, Math.max(60, Number(minProgress) || 65)),
        minAgentWallets: Math.min(130, Math.max(100, Number(minAgentWallets) || 115)),
      },
      {
        onSuccess: () => showToast(t('radar.savedToast')),
        onError: (err) => showToast(err instanceof Error ? err.message : 'Save failed'),
      },
    );
  };

  return (
    <View style={styles.formStack}>
      {/* Master Switch Header Row */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <View style={[styles.shieldBox, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
            <MaterialSymbol name="shield" size={16} color={colors.primary} />
          </View>
          <View style={styles.flexText}>
            <Text style={[styles.consoleTitle, { color: colors.foreground, fontFamily: fonts.heading }]}>
              {t('radar.guardTitle')}
            </Text>
            <Text style={[styles.consoleSub, { color: colors.outline, fontFamily: fonts.mono }]}>
              {t('radar.guardSubtitle')}
            </Text>
          </View>
        </View>
        <CyberSwitch value={armed} onToggle={() => setArmed((prev) => !prev)} label={t('radar.masterArmed')} />
      </View>

      {/* Single Target Cap Config (agent_wallet_manager_1 style) */}
      <View style={styles.fieldGroup}>
        <View style={styles.headerRow}>
          <Text style={[styles.fieldLabel, { color: colors.mutedForeground }]}>{t('radar.maxSingleUsd')}</Text>
          <Text style={[styles.fieldHint, tabularNumStyle, { color: colors.primary, fontFamily: fonts.mono }]}>
            {maxUsd} USDT
          </Text>
        </View>
        <View style={styles.presetRow}>
          <View style={[styles.inputSuffixBox, { backgroundColor: colors.surfaceLow, borderRadius: radius.md }]}>
            <TextInput
              accessibilityLabel={t('radar.maxSingleUsd')}
              value={maxUsd}
              onChangeText={setMaxUsd}
              keyboardType="numeric"
              style={[styles.numInput, tabularNumStyle, { color: colors.foreground, fontFamily: fonts.mono }]}
            />
            <Text style={[styles.unitSuffix, { color: colors.outline, fontFamily: fonts.mono }]}>USDT</Text>
          </View>
          {CAP_PRESETS.map((val) => {
            const active = maxUsd === val;
            return (
              <Pressable
                key={val}
                onPress={() => setMaxUsd(val)}
                style={[
                  styles.presetBtn,
                  { borderRadius: radius.sm, backgroundColor: active ? colors.primary : colors.surfaceLow },
                ]}
              >
                <Text
                  style={[
                    styles.presetText,
                    { color: active ? colors.primaryForeground : colors.foreground, fontFamily: fonts.mono },
                  ]}
                >
                  {val}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* 2-Col Highlight Cards (Daily Cap + Min Progress) */}
      <View style={styles.twoColRow}>
        <View style={[styles.highlightBox, { backgroundColor: colors.surfaceLow, borderRadius: radius.md }]}>
          <View style={styles.flexText}>
            <Text style={[styles.miniLabel, { color: colors.outline }]}>{t('radar.dailyCapUsd')}</Text>
            <TextInput
              accessibilityLabel={t('radar.dailyCapUsd')}
              value={dailyUsdCap}
              onChangeText={setDailyUsdCap}
              keyboardType="numeric"
              style={[styles.miniInput, tabularNumStyle, { color: colors.secondary, fontFamily: fonts.mono }]}
            />
          </View>
          <MaterialSymbol name="verified" size={18} color={colors.secondary} />
        </View>

        <View style={[styles.highlightBox, { backgroundColor: colors.surfaceLow, borderRadius: radius.md }]}>
          <View style={styles.flexText}>
            <Text style={[styles.miniLabel, { color: colors.outline }]}>{t('radar.minProgress')}</Text>
            <TextInput
              accessibilityLabel={t('radar.minProgress')}
              value={minProgress}
              onChangeText={setMinProgress}
              keyboardType="numeric"
              style={[styles.miniInput, tabularNumStyle, { color: colors.destructive, fontFamily: fonts.mono }]}
            />
          </View>
          <MaterialSymbol name="gpp_bad" size={18} color={colors.destructive} />
        </View>
      </View>

      {/* AgentID Wallets & Protection Strip (matches Jito MEV strip in screen.png) */}
      <View style={[styles.protectionBox, { backgroundColor: colors.surfaceLow, borderRadius: radius.md }]}>
        <View style={styles.protectionLeft}>
          <MaterialSymbol name="lock" size={18} color={colors.tertiary} />
          <View style={styles.flexText}>
            <View style={styles.protTitleRow}>
              <Text style={[styles.protTitle, { color: colors.foreground, fontFamily: fonts.mono }]}>
                {t('radar.minAgentWallets')}
              </Text>
              <View style={[styles.protTag, { backgroundColor: colors.tertiarySoft, borderRadius: radius.sm }]}>
                <Text style={[styles.protTagText, { color: colors.tertiary }]}>
                  {rpcConfigured ? 'RPC READY' : 'SAFE'}
                </Text>
              </View>
            </View>
            <Text style={[styles.consoleSub, { color: colors.outline, fontFamily: fonts.mono }]}>
              EXECUTION: {executionEnabled ? 'ON' : 'OFF (SAFE)'}
            </Text>
          </View>
        </View>
        <TextInput
          accessibilityLabel={t('radar.minAgentWallets')}
          value={minAgentWallets}
          onChangeText={setMinAgentWallets}
          keyboardType="numeric"
          style={[
            styles.inlineAgentInput,
            tabularNumStyle,
            { color: colors.secondary, backgroundColor: colors.surfaceContainer, borderRadius: radius.sm, fontFamily: fonts.mono },
          ]}
        />
      </View>

      {/* Save & Emergency Disarm Row */}
      <View style={styles.actionRow}>
        <Pressable
          accessibilityRole="button"
          disabled={saveMutation.isPending}
          onPress={() => submitControls(armed)}
          style={[
            styles.saveBtn,
            { backgroundColor: colors.primary, borderRadius: radius.md },
            webGlow('0 0 16px rgba(221, 183, 255, 0.35)'),
          ]}
        >
          <MaterialSymbol name="sync_saved_locally" size={16} color={colors.primaryForeground} />
          <Text style={[styles.saveBtnText, { color: colors.primaryForeground }]}>{t('radar.saveControls')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          disabled={saveMutation.isPending}
          onPress={() => {
            setArmed(false);
            submitControls(false);
          }}
          style={[styles.disarmBtn, { backgroundColor: colors.surfaceLow, borderRadius: radius.md }]}
        >
          <Text style={[styles.disarmBtnText, { color: colors.destructive }]}>{t('radar.emergencyDisarm')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function GuardSafeguardConsole({
  showAppearanceControls = false,
}: {
  showAppearanceControls?: boolean;
}) {
  const { colors, radius } = useAppTheme();
  const boardQuery = useSniperBoardQuery();
  const configQuery = useAgentConfigQuery();

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.consoleCard,
          { backgroundColor: colors.surfaceHigh, borderRadius: radius.lg },
          webGlow('0 8px 30px rgba(0, 0, 0, 0.48)'),
        ]}
      >
        {boardQuery.isPending ? (
          <LoadingPanel />
        ) : boardQuery.isError ? (
          <ErrorPanel error={boardQuery.error} onRetry={() => void boardQuery.refetch()} />
        ) : (
          <GuardControlsForm
            key={boardQuery.data.fetchedAt}
            initial={boardQuery.data.controls}
            rpcConfigured={configQuery.data?.rpcConfigured}
            executionEnabled={configQuery.data?.executionEnabled}
          />
        )}
      </View>

      {showAppearanceControls ? <AppearancePreferencesCard /> : null}
    </View>
  );
}

