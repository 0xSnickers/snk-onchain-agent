import { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View, type TextStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { MaterialSymbol } from '@/components/ui/MaterialSymbol';
import { useAppTheme } from '@/theme/useAppTheme';
import {
  getTodayShanghaiDate,
  isValidShanghaiDate,
  shiftShanghaiDate,
} from '../utils/watchActivity';
import { watchActivityStyles as styles } from './watchActivityStyles';

const WEB_DATE_INPUT_STYLE: TextStyle | undefined =
  Platform.OS === 'web'
    ? ({
        outlineStyle: 'none',
        boxSizing: 'border-box',
        minWidth: 0,
      } as unknown as TextStyle)
    : undefined;

export interface WatchActivityDateBarProps {
  date: string;
  onChangeDate: (next: string) => void;
}

export function WatchActivityDateBar({ date, onChangeDate }: WatchActivityDateBarProps) {
  const { t } = useTranslation();
  const { colors, fonts, radius } = useAppTheme();
  const [editState, setEditState] = useState<{
    baseDate: string;
    value: string;
    invalid: boolean;
  } | null>(null);

  const activeEdit = editState && editState.baseDate === date ? editState : null;
  const draft = activeEdit ? activeEdit.value : date;
  const invalid = activeEdit ? activeEdit.invalid : false;

  const today = getTodayShanghaiDate();
  const isToday = date === today;
  const canNext = date < today;

  const commitDraft = (raw: string) => {
    const trimmed = raw.trim();
    if (isValidShanghaiDate(trimmed)) {
      setEditState(null);
      if (trimmed !== date) onChangeDate(trimmed);
      return;
    }
    setEditState({ baseDate: date, value: raw, invalid: true });
  };

  return (
    <View testID="watch-activity-date-bar" style={styles.dateBarWrap}>
      <View
        style={[
          styles.dateBar,
          {
            backgroundColor: colors.surfaceLowest,
            borderColor: invalid ? colors.destructive : colors.hairline,
            borderRadius: radius.md,
          },
        ]}
      >
        <View style={styles.dateLabelGroup}>
          <MaterialSymbol name="timer" size={14} color={colors.secondary} />
          <Text
            numberOfLines={1}
            style={[styles.dateTzTag, { color: colors.outline, fontFamily: fonts.mono }]}
          >
            {t('watch.activity.date.timezone')}
          </Text>
        </View>

        <View style={styles.dateControls}>
          <Pressable
            testID="watch-activity-date-prev"
            accessibilityRole="button"
            accessibilityLabel={t('watch.activity.date.prevDay')}
            onPress={() => onChangeDate(shiftShanghaiDate(date, -1))}
            style={[
              styles.dateNavBtn,
              { backgroundColor: colors.surfaceHigh, borderRadius: radius.sm },
            ]}
          >
            <MaterialSymbol
              name="chevron_right"
              size={15}
              color={colors.foreground}
              style={{ transform: [{ rotate: '180deg' }] }}
            />
          </Pressable>

          <TextInput
            testID="watch-activity-date-input"
            accessibilityLabel={t('watch.activity.date.label')}
            value={draft}
            maxLength={10}
            placeholder="YYYY-MM-DD"
            placeholderTextColor={colors.outline}
            onChangeText={(next) => {
              const trimmed = next.trim();
              if (trimmed.length === 10) {
                commitDraft(trimmed);
              } else {
                setEditState({ baseDate: date, value: next, invalid: false });
              }
            }}
            onSubmitEditing={() => commitDraft(draft)}
            onBlur={() => {
              if (draft.trim() !== date) commitDraft(draft);
            }}
            style={[
              styles.dateInput,
              WEB_DATE_INPUT_STYLE,
              {
                color: colors.foreground,
                fontFamily: fonts.mono,
                backgroundColor: colors.surfaceContainer,
                borderColor: colors.hairline,
                borderRadius: radius.sm,
              },
            ]}
          />

          <Pressable
            testID="watch-activity-date-next"
            accessibilityRole="button"
            accessibilityLabel={t('watch.activity.date.nextDay')}
            disabled={!canNext}
            onPress={() => {
              if (canNext) onChangeDate(shiftShanghaiDate(date, 1));
            }}
            style={[
              styles.dateNavBtn,
              {
                backgroundColor: colors.surfaceHigh,
                borderRadius: radius.sm,
                opacity: canNext ? 1 : 0.4,
              },
            ]}
          >
            <MaterialSymbol name="chevron_right" size={15} color={colors.foreground} />
          </Pressable>

          <Pressable
            testID="watch-activity-date-today"
            accessibilityRole="button"
            disabled={isToday}
            onPress={() => onChangeDate(today)}
            style={[
              styles.dateTodayBtn,
              {
                backgroundColor: isToday ? colors.primarySoft : colors.surfaceHigh,
                borderRadius: radius.sm,
                borderColor: isToday ? colors.hairlinePrimary : colors.hairline,
              },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.dateTodayText,
                { color: isToday ? colors.primary : colors.foreground },
              ]}
            >
              {t('watch.activity.date.today')}
            </Text>
          </Pressable>
        </View>
      </View>

      {invalid ? (
        <Text
          testID="watch-activity-date-error"
          style={[styles.dateErrorText, { color: colors.destructive }]}
        >
          {t('watch.activity.date.invalidDate')}
        </Text>
      ) : null}
    </View>
  );
}
