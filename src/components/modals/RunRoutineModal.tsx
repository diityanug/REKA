import React, { useState, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Pencil,
  X,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import {
  RoutineBundle,
  Wallet,
  Pocket,
  TransactionType,
  CurrencyType,
  CategoryIconContext,
} from '../../types';
import { RunRoutineItemInput } from '../../services/database';
import {
  isRoutineLoggedOnDate,
  buildRoutineTimestamp,
} from '../../utils/routines';
import {
  formatCurrency,
  formatDate,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { CategoryIcon } from '../CategoryIcon';
import { BottomSheetModal } from '../BottomSheetModal';
import { DatePickerModal } from './DatePickerModal';
import { CustomAlertModal } from '../CustomAlertModal';

interface RunRoutineModalProps {
  visible: boolean;
  routine: RoutineBundle | null;
  wallets: Wallet[];
  pockets: Pocket[];
  privacyMode: boolean;
  getCategoryIconName: (
    category: string,
    type?: TransactionType,
    context?: CategoryIconContext
  ) => string;
  onRun: (
    routineId: string,
    targetDateStr: string,
    selectedItems: RunRoutineItemInput[]
  ) => Promise<boolean>;
  onEditRoutine: (routine: RoutineBundle) => void;
  onClose: () => void;
}

export const RunRoutineModal: React.FC<RunRoutineModalProps> = ({
  visible,
  routine,
  wallets,
  pockets,
  privacyMode,
  getCategoryIconName,
  onRun,
  onEditRoutine,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const { todayStr, yesterdayStr } = useCurrentDate();
  const currentRoutine = useLastDefined(routine);
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const [targetDate, setTargetDate] = useState<string>(todayStr);
  const [datePickerVisible, setDatePickerVisible] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [running, setRunning] = useState<boolean>(false);
  const runningRef = useRef<boolean>(false);

  const walletById = useMemo(() => {
    const map = new Map<string, Wallet>();
    wallets.forEach((w) => map.set(w.id, w));
    return map;
  }, [wallets]);

  const pocketById = useMemo(() => {
    const map = new Map<string, Pocket>();
    pockets.forEach((p) => map.set(p.id, p));
    return map;
  }, [pockets]);

  useSyncOnChange([visible, routine?.id], () => {
    if (!visible) {
      setDatePickerVisible(false);
      runningRef.current = false;
      setRunning(false);
      return;
    }
    setTargetDate(todayStr);
    setDatePickerVisible(false);
    runningRef.current = false;
    setRunning(false);
    if (routine) {
      const validIds = new Set<string>();
      routine.items.forEach((it) => {
        if (walletById.has(it.walletId)) {
          validIds.add(it.id);
        }
      });
      setSelectedIds(validIds);
    }
  });

  const validItemIds = useMemo(() => {
    if (!currentRoutine) return [];
    return currentRoutine.items
      .filter((it) => walletById.has(it.walletId))
      .map((it) => it.id);
  }, [currentRoutine, walletById]);

  const checkedItems = useMemo(() => {
    if (!currentRoutine) return [];
    return currentRoutine.items.filter(
      (it) => selectedIds.has(it.id) && walletById.has(it.walletId)
    );
  }, [currentRoutine, selectedIds, walletById]);

  const totalsByCurrency = useMemo(() => {
    const totals: Record<CurrencyType, number> = { IDR: 0, USD: 0 };
    checkedItems.forEach((it) => {
      const w = walletById.get(it.walletId);
      if (!w) return;
      totals[w.currency] = roundCurrencyAmount(totals[w.currency] + it.amount, w.currency);
    });
    return totals;
  }, [checkedItems, walletById]);

  if (!currentRoutine) return null;

  const alreadyLoggedOnDate = isRoutineLoggedOnDate(currentRoutine, targetDate);
  const isCustomDate = targetDate !== todayStr && targetDate !== yesterdayStr;
  const allValidSelected =
    validItemIds.length > 0 && validItemIds.every((id) => selectedIds.has(id));

  const toggleItem = (id: string) => {
    AppHaptics.selection();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleAll = () => {
    AppHaptics.selection();
    if (allValidSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(validItemIds));
    }
  };

  const executeRun = async () => {
    if (running || runningRef.current || checkedItems.length === 0) return;
    runningRef.current = true;
    setRunning(true);
    try {
      const payload: RunRoutineItemInput[] = checkedItems.map((it, idx) => {
        const pocketStillValid =
          it.pocketId &&
          pocketById.get(it.pocketId)?.walletId === it.walletId;
        return {
          merchantName: it.merchantName,
          amount: it.amount,
          type: it.type,
          category: it.category,
          walletId: it.walletId,
          pocketId: pocketStillValid ? it.pocketId : undefined,
          paymentMethod: it.paymentMethod,
          notes: it.notes,
          timestamp: buildRoutineTimestamp(targetDate, idx),
        };
      });
      const ok = await onRun(currentRoutine.id, targetDate, payload);
      if (ok) {
        onClose();
      }
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  };

  const handlePressLog = () => {
    if (running || runningRef.current || checkedItems.length === 0) return;

    // Consistent negative-balance confirmation across all touched accounts
    const deltaByWallet = new Map<string, number>();
    checkedItems.forEach((it) => {
      const sign = it.type === 'expense' ? -1 : 1;
      deltaByWallet.set(it.walletId, (deltaByWallet.get(it.walletId) || 0) + sign * it.amount);
    });

    const negativeWarnings: string[] = [];
    for (const [wId, delta] of deltaByWallet.entries()) {
      const w = walletById.get(wId);
      if (!w || delta >= 0) continue;
      const projected = roundCurrencyAmount(w.balance + delta, w.currency);
      if (projected < -0.005) {
        negativeWarnings.push(
          `"${w.name}" → ${formatCurrency(projected, w.currency, privacyMode)}`
        );
      }
    }

    if (negativeWarnings.length > 0) {
      showAlert(
        'Balance Will Go Negative',
        `This will bring ${negativeWarnings.join(', ')} below zero.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Continue',
            style: 'destructive',
            onPress: executeRun,
          },
        ],
        'warning'
      );
      return;
    }

    executeRun();
  };

  const targetDateLabel =
    targetDate === todayStr
      ? 'today'
      : targetDate === yesterdayStr
        ? 'yesterday'
        : formatDate(targetDate);

  return (
    <BottomSheetModal visible={visible} onClose={onClose}>
      {/* Sheet Header: Drag handle + Routine identity + Edit & Close actions */}
      <View style={styles.sheetHeader}>
        <View style={styles.headerTopBar}>
          <View
            style={styles.dragHandle}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onEditRoutine(currentRoutine);
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Edit routine"
            >
              <Pencil size={15} color={Palette.ink} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onClose();
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={16} color={Palette.muted} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.routineIdentityRow}>
          <View style={styles.routineHeroIcon}>
            <CategoryIcon
              name={currentRoutine.icon || 'Bus'}
              size={20}
              color={Palette.primary}
            />
          </View>
          <View style={styles.routineIdentityText}>
            <Text style={styles.routineTitle} numberOfLines={2}>
              {currentRoutine.name}
            </Text>
            <Text style={styles.routineSubtitle} numberOfLines={1}>
              {currentRoutine.items.length}{' '}
              {currentRoutine.items.length === 1 ? 'item' : 'items'}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Date Segmented Control */}
        <View style={styles.dateSelectorCard}>
          <TouchableOpacity
            style={[styles.dateSegmentBtn, targetDate === todayStr && styles.dateSegmentBtnActive]}
            onPress={() => {
              AppHaptics.selection();
              setTargetDate(todayStr);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ selected: targetDate === todayStr }}
          >
            <Text
              style={[
                styles.dateSegmentText,
                targetDate === todayStr && styles.dateSegmentTextActive,
              ]}
            >
              Today
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.dateSegmentBtn,
              targetDate === yesterdayStr && styles.dateSegmentBtnActive,
            ]}
            onPress={() => {
              AppHaptics.selection();
              setTargetDate(yesterdayStr);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ selected: targetDate === yesterdayStr }}
          >
            <Text
              style={[
                styles.dateSegmentText,
                targetDate === yesterdayStr && styles.dateSegmentTextActive,
              ]}
            >
              Yesterday
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.dateSegmentBtn, isCustomDate && styles.dateSegmentBtnActive]}
            onPress={() => {
              AppHaptics.light();
              setDatePickerVisible(true);
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityState={{ selected: isCustomDate }}
          >
            <Calendar
              size={12}
              color={isCustomDate ? Palette.white : Palette.ink}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[styles.dateSegmentText, isCustomDate && styles.dateSegmentTextActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {isCustomDate ? formatDate(targetDate) : 'Pick Date'}
            </Text>
          </TouchableOpacity>
        </View>

        {/* Concise Duplicate-Date Notice */}
        {alreadyLoggedOnDate ? (
          <View style={styles.alreadyDoneRow}>
            <CheckCircle2 size={14} color={Palette.success} />
            <Text style={styles.alreadyDoneText}>
              Already done {targetDateLabel === 'today' || targetDateLabel === 'yesterday' ? targetDateLabel : `on ${targetDateLabel}`}
            </Text>
          </View>
        ) : null}

        {/* Checklist Header */}
        <View style={styles.checklistHeaderRow}>
          <Text style={styles.sectionLabel}>
            Items ({checkedItems.length}/{currentRoutine.items.length})
          </Text>
          {validItemIds.length > 1 ? (
            <TouchableOpacity
              onPress={handleToggleAll}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel={allValidSelected ? 'Deselect all items' : 'Select all items'}
            >
              <Text style={styles.toggleAllText}>
                {allValidSelected ? 'Deselect all' : 'Select all'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Clean Single-Leading-Icon Checklist Rows */}
        <View style={styles.listCard}>
          {currentRoutine.items.map((item, idx) => {
            const wallet = walletById.get(item.walletId);
            const pocket = item.pocketId ? pocketById.get(item.pocketId) : undefined;
            const isMissingWallet = !wallet;
            const checked = !isMissingWallet && selectedIds.has(item.id);
            const isLast = idx === currentRoutine.items.length - 1;
            const isIncome = item.type === 'income';

            return (
              <TouchableOpacity
                key={item.id}
                style={[
                  styles.itemRow,
                  !isLast && styles.itemRowBorder,
                  !checked && styles.itemRowUnchecked,
                ]}
                onPress={() => {
                  if (isMissingWallet) return;
                  toggleItem(item.id);
                }}
                disabled={isMissingWallet}
                activeOpacity={0.75}
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled: isMissingWallet }}
                accessibilityLabel={`${item.merchantName}, ${wallet ? formatCurrency(item.amount, wallet.currency, privacyMode) : 'account removed'}`}
              >
                <View
                  style={[
                    styles.rowIconBox,
                    { backgroundColor: isIncome ? Palette.tintIncome : Palette.surfaceSoft },
                  ]}
                >
                  <CategoryIcon
                    name={getCategoryIconName(item.category, item.type, {
                      merchantName: item.merchantName,
                      notes: item.notes,
                    })}
                    size={17}
                    color={isIncome ? Palette.success : Palette.primary}
                  />
                </View>

                <View style={styles.rowCenter}>
                  <View style={styles.rowTopLine}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {item.merchantName}
                    </Text>
                    <Text
                      style={[
                        styles.rowAmount,
                        { color: isIncome ? Palette.success : Palette.ink },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {privacyMode ? '' : isIncome ? '+ ' : '- '}
                      {formatCurrency(item.amount, wallet?.currency || 'IDR', privacyMode)}
                    </Text>
                  </View>

                  {isMissingWallet ? (
                    <View style={styles.missingRow}>
                      <AlertCircle size={11} color={Palette.error} />
                      <Text style={styles.missingText}>Account removed</Text>
                    </View>
                  ) : (
                    <Text style={styles.rowMeta} numberOfLines={1}>
                      {wallet.name}
                      {pocket && pocket.walletId === wallet.id ? ` · ${pocket.name}` : ''}
                      {' · '}
                      {item.paymentMethod}
                    </Text>
                  )}

                  {item.notes ? (
                    <Text style={styles.rowNote} numberOfLines={1}>
                      {item.notes}
                    </Text>
                  ) : null}
                </View>

                <View style={[styles.checkCircle, checked && styles.checkCircleActive]}>
                  {checked ? <Check size={12} color={Palette.white} strokeWidth={3} /> : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Footer CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={styles.footerTotalRow}>
          <Text style={styles.footerTotalLabel}>Total</Text>
          <Text
            style={styles.footerTotalValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {totalsByCurrency.IDR > 0 && totalsByCurrency.USD > 0
              ? `${formatCurrency(totalsByCurrency.IDR, 'IDR', privacyMode)} + ${formatCurrency(totalsByCurrency.USD, 'USD', privacyMode)}`
              : totalsByCurrency.USD > 0
                ? formatCurrency(totalsByCurrency.USD, 'USD', privacyMode)
                : formatCurrency(totalsByCurrency.IDR, 'IDR', privacyMode)}
          </Text>
        </View>

        <TouchableOpacity
          style={[
            styles.logBtn,
            (checkedItems.length === 0 || running) && styles.logBtnDisabled,
          ]}
          onPress={handlePressLog}
          disabled={checkedItems.length === 0 || running}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`Record ${checkedItems.length} routine items`}
          accessibilityState={{ disabled: checkedItems.length === 0 || running, busy: running }}
        >
          {running ? (
            <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
          ) : null}
          <Text style={styles.logBtnText}>
            {running
              ? 'Recording...'
              : checkedItems.length === 0
                ? 'Select an item'
                : `Record ${checkedItems.length} ${checkedItems.length === 1 ? 'item' : 'items'}`}
          </Text>
        </TouchableOpacity>
      </View>

      <DatePickerModal
        visible={datePickerVisible}
        selectedDate={targetDate}
        onSelectDate={(d: string) => {
          setTargetDate(d);
          setDatePickerVisible(false);
        }}
        onClose={() => setDatePickerVisible(false)}
      />

      <CustomAlertModal
        visible={alertConfig.visible}
        alertId={alertConfig.id}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        type={alertConfig.type}
        onClose={hideAlert}
      />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheetHeader: {
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
    marginBottom: 8,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
  },
  headerActions: {
    position: 'absolute',
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routineIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  routineHeroIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: `${Palette.primary}1F`,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  routineIdentityText: {
    flex: 1,
    minWidth: 0,
  },
  routineTitle: {
    ...Typography.heading,
    fontSize: 18,
    lineHeight: 23,
    color: Palette.ink,
  },
  routineSubtitle: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    marginTop: 2,
  },
  scroll: {
    maxHeight: 420,
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 2,
    paddingBottom: 14,
  },
  sectionLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  dateSelectorCard: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 4,
    gap: 4,
    marginBottom: 12,
  },
  dateSegmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    paddingHorizontal: 6,
    borderRadius: 9,
  },
  dateSegmentBtnActive: {
    backgroundColor: Palette.surfaceDark,
  },
  dateSegmentText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  dateSegmentTextActive: {
    color: Palette.white,
  },
  alreadyDoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: Palette.tintIncome,
    borderWidth: 1,
    borderColor: Palette.tintIncomeBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginBottom: 12,
  },
  alreadyDoneText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.success,
  },
  checklistHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  toggleAllText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
    marginBottom: 8,
  },
  listCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  itemRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  itemRowUnchecked: {
    opacity: 0.45,
  },
  rowIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowCenter: {
    flex: 1,
    minWidth: 0,
  },
  rowTopLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  rowTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
    minWidth: 0,
  },
  rowAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '600',
    letterSpacing: -0.2,
    flexShrink: 0,
  },
  rowMeta: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 3,
  },
  rowNote: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.mutedSoft,
    marginTop: 2,
  },
  missingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  missingText: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.error,
    fontWeight: '600',
  },
  checkCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  checkCircleActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  footer: {
    backgroundColor: Palette.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  footerTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  footerTotalLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.muted,
  },
  footerTotalValue: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  logBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 14,
    paddingVertical: 14,
  },
  logBtnDisabled: {
    backgroundColor: Palette.mutedSoft,
  },
  logBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
