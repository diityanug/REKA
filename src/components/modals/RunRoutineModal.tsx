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
  Edit3,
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
  formatCurrencyNumberForInput,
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
import { AmountInputModal } from './AmountInputModal';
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
  const [amountOverrides, setAmountOverrides] = useState<Record<string, number>>({});
  const [overrideItemId, setOverrideItemId] = useState<string | null>(null);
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
      setOverrideItemId(null);
      runningRef.current = false;
      setRunning(false);
      return;
    }
    setTargetDate(todayStr);
    setDatePickerVisible(false);
    setAmountOverrides({});
    setOverrideItemId(null);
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

  const totalsSplit = useMemo(() => {
    const income: Record<CurrencyType, number> = { IDR: 0, USD: 0 };
    const expense: Record<CurrencyType, number> = { IDR: 0, USD: 0 };
    checkedItems.forEach((it) => {
      const w = walletById.get(it.walletId);
      if (!w) return;
      const amt = amountOverrides[it.id] ?? it.amount;
      const bucket = it.type === 'income' ? income : expense;
      bucket[w.currency] = roundCurrencyAmount(bucket[w.currency] + amt, w.currency);
    });
    return { income, expense };
  }, [checkedItems, walletById, amountOverrides]);

  const activeOverrideItem = useMemo(() => {
    if (!overrideItemId || !currentRoutine) return null;
    return currentRoutine.items.find((it) => it.id === overrideItemId) || null;
  }, [overrideItemId, currentRoutine]);
  const lastOverrideItem = useLastDefined(activeOverrideItem);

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
        const effectiveAmount = amountOverrides[it.id] ?? it.amount;
        return {
          merchantName: it.merchantName,
          amount: effectiveAmount,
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

    // Validate pocket balances & unallocated pocket reserves upfront (matching DB applyBalanceDeltasBatch),
    // then confirm if an unreserved account balance will go negative.
    const deltaByWallet = new Map<string, number>();
    const deltaByPocket = new Map<string, number>();
    const pocketDeltaByWallet = new Map<string, number>();

    checkedItems.forEach((it) => {
      const sign = it.type === 'expense' ? -1 : 1;
      const effectiveAmount = amountOverrides[it.id] ?? it.amount;
      const signedAmt = sign * effectiveAmount;
      deltaByWallet.set(it.walletId, (deltaByWallet.get(it.walletId) || 0) + signedAmt);

      const validPocket =
        it.pocketId && pocketById.get(it.pocketId)?.walletId === it.walletId
          ? pocketById.get(it.pocketId)
          : undefined;
      if (validPocket) {
        deltaByPocket.set(validPocket.id, (deltaByPocket.get(validPocket.id) || 0) + signedAmt);
        pocketDeltaByWallet.set(
          it.walletId,
          (pocketDeltaByWallet.get(it.walletId) || 0) + signedAmt
        );
      }
    });

    for (const [pId, pDelta] of deltaByPocket.entries()) {
      const p = pocketById.get(pId);
      const w = p ? walletById.get(p.walletId) : undefined;
      if (!p || !w || pDelta >= 0) continue;
      const projectedPocket = roundCurrencyAmount(p.balance + pDelta, w.currency);
      if (projectedPocket < -0.005) {
        showAlert(
          'Not Enough Pocket Balance',
          `"${p.name}" only has ${formatCurrency(p.balance, w.currency, privacyMode)} available.`,
          undefined,
          'warning'
        );
        return;
      }
    }

    const negativeWarnings: string[] = [];
    for (const [wId, delta] of deltaByWallet.entries()) {
      const w = walletById.get(wId);
      if (!w) continue;
      const currentAllocated = pockets
        .filter((p) => p.walletId === wId)
        .reduce((sum, p) => sum + p.balance, 0);
      const projectedAllocated = roundCurrencyAmount(
        Math.max(0, currentAllocated + (pocketDeltaByWallet.get(wId) || 0)),
        w.currency
      );
      const projected = roundCurrencyAmount(w.balance + delta, w.currency);
      if (projectedAllocated > 0 && projected < projectedAllocated - 0.005) {
        const unallocated = Math.max(0, roundCurrencyAmount(w.balance - currentAllocated, w.currency));
        showAlert(
          'Not Enough Unallocated Funds',
          `Only ${formatCurrency(unallocated, w.currency, privacyMode)} is unallocated in "${w.name}" because ${formatCurrency(projectedAllocated, w.currency, privacyMode)} is reserved in pockets.`,
          undefined,
          'warning'
        );
        return;
      }
      if (delta < 0 && projected < -0.005) {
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

  const fmtCurrencyPair = (vals: Record<CurrencyType, number>) => {
    if (vals.IDR > 0 && vals.USD > 0) {
      return `${formatCurrency(vals.IDR, 'IDR', false)} + ${formatCurrency(vals.USD, 'USD', false)}`;
    }
    return vals.USD > 0
      ? formatCurrency(vals.USD, 'USD', false)
      : formatCurrency(vals.IDR, 'IDR', false);
  };
  const hasIncomeTotals = totalsSplit.income.IDR > 0 || totalsSplit.income.USD > 0;
  const hasExpenseTotals = totalsSplit.expense.IDR > 0 || totalsSplit.expense.USD > 0;
  const isIncomeOnlySelection = hasIncomeTotals && !hasExpenseTotals;

  const formattedTotal = privacyMode
    ? '••••••'
    : hasIncomeTotals && hasExpenseTotals
      ? `+${fmtCurrencyPair(totalsSplit.income)} · -${fmtCurrencyPair(totalsSplit.expense)}`
      : isIncomeOnlySelection
        ? `+${fmtCurrencyPair(totalsSplit.income)}`
        : fmtCurrencyPair(totalsSplit.expense);

  const primaryCtaLabel = running
    ? 'Logging...'
    : checkedItems.length === 0
      ? 'Select an item'
      : `Log ${checkedItems.length} ${checkedItems.length === 1 ? 'Item' : 'Items'}`;

  const overrideWallet = lastOverrideItem ? walletById.get(lastOverrideItem.walletId) : undefined;
  const overrideCurrency: CurrencyType = overrideWallet?.currency || 'IDR';

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={styles.sheetSurface}
    >
      {/* Slim Editorial Header — saves vertical space for the checklist */}
      <View style={styles.sheetHeader}>
        <View style={styles.dragHandleWrap}>
          <View
            style={styles.dragHandle}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </View>

        <View style={styles.identityBar}>
          <View style={styles.routineIconCircle}>
            <CategoryIcon
              name={currentRoutine.icon || 'Bus'}
              size={17}
              color={Palette.primary}
            />
          </View>

          <View style={styles.identityTitleCol}>
            <Text style={styles.routineTitle} numberOfLines={1}>
              {currentRoutine.name}
            </Text>
            <View style={styles.metaInlineRow}>
              <Text style={styles.routineMeta} numberOfLines={1}>
                {checkedItems.length} of {currentRoutine.items.length} selected
              </Text>
              {alreadyLoggedOnDate ? (
                <View style={styles.doneInline}>
                  <CheckCircle2 size={11.5} color={Palette.success} strokeWidth={2.2} />
                  <Text style={styles.doneInlineText} numberOfLines={1}>
                    Done {targetDateLabel}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onEditRoutine(currentRoutine);
              }}
              activeOpacity={0.72}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Edit routine"
            >
              <Edit3 size={15} color={Palette.ink} strokeWidth={1.9} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onClose();
              }}
              activeOpacity={0.72}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={16} color={Palette.muted} strokeWidth={2} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Inline Date Switcher + Select All */}
        <View style={styles.controlsStrip}>
          <View style={styles.dateInlineRow}>
            <TouchableOpacity
              onPress={() => {
                AppHaptics.selection();
                setTargetDate(todayStr);
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: targetDate === todayStr }}
            >
              <Text
                style={[
                  styles.dateLinkText,
                  targetDate === todayStr && styles.dateLinkTextActive,
                ]}
              >
                Today
              </Text>
            </TouchableOpacity>

            <Text style={styles.inlineSep} accessibilityElementsHidden>
              |
            </Text>

            <TouchableOpacity
              onPress={() => {
                AppHaptics.selection();
                setTargetDate(yesterdayStr);
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: targetDate === yesterdayStr }}
            >
              <Text
                style={[
                  styles.dateLinkText,
                  targetDate === yesterdayStr && styles.dateLinkTextActive,
                ]}
              >
                Yesterday
              </Text>
            </TouchableOpacity>

            <Text style={styles.inlineSep} accessibilityElementsHidden>
              |
            </Text>

            <TouchableOpacity
              style={styles.pickDateInlineBtn}
              onPress={() => {
                AppHaptics.light();
                setDatePickerVisible(true);
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: isCustomDate }}
            >
              <Calendar
                size={12}
                color={isCustomDate ? Palette.primary : Palette.muted}
                strokeWidth={1.9}
              />
              <Text
                style={[
                  styles.dateLinkText,
                  isCustomDate && styles.dateLinkTextActive,
                ]}
                numberOfLines={1}
              >
                {isCustomDate ? formatDate(targetDate) : 'Pick Date'}
              </Text>
            </TouchableOpacity>
          </View>

          {validItemIds.length > 1 ? (
            <TouchableOpacity
              onPress={handleToggleAll}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={allValidSelected ? 'Deselect all items' : 'Select all items'}
            >
              <Text style={styles.toggleAllText}>
                {allValidSelected ? 'Clear' : 'All'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>

      {/* Open Editorial Checklist Rows */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {currentRoutine.items.map((item, idx) => {
          const wallet = walletById.get(item.walletId);
          const pocket = item.pocketId ? pocketById.get(item.pocketId) : undefined;
          const isMissingWallet = !wallet;
          const checked = !isMissingWallet && selectedIds.has(item.id);
          const isLast = idx === currentRoutine.items.length - 1;
          const isIncome = item.type === 'income';
          const effectiveAmount = amountOverrides[item.id] ?? item.amount;
          const isOverridden =
            amountOverrides[item.id] !== undefined && amountOverrides[item.id] !== item.amount;

          // Keep contextual icon resolution aligned across all consumers
          const resolvedIconName = getCategoryIconName(item.category, item.type, {
            merchantName: item.merchantName,
            notes: item.notes,
          });

          return (
            <View key={item.id}>
              <View style={[styles.itemRow, !checked && styles.itemRowUnchecked]}>
                <TouchableOpacity
                  style={styles.itemToggleArea}
                  onPress={() => {
                    if (isMissingWallet) return;
                    toggleItem(item.id);
                  }}
                  disabled={isMissingWallet}
                  activeOpacity={0.68}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked, disabled: isMissingWallet }}
                  accessibilityLabel={`${item.merchantName}, ${wallet ? formatCurrency(effectiveAmount, wallet.currency, privacyMode) : 'account removed'}`}
                >
                  <View style={[styles.checkCircle, checked && styles.checkCircleActive]}>
                    {checked ? <Check size={11} color={Palette.white} strokeWidth={2.6} /> : null}
                  </View>

                  <View style={styles.rowCenter}>
                    <Text style={styles.rowTitle} numberOfLines={1}>
                      {item.merchantName}
                    </Text>

                    {isMissingWallet ? (
                      <View style={styles.missingRow}>
                        <AlertCircle size={11} color={Palette.error} />
                        <Text style={styles.missingText}>Account removed</Text>
                      </View>
                    ) : (
                      <View style={styles.rowMetaLine}>
                        <CategoryIcon
                          name={resolvedIconName}
                          size={11}
                          color={isIncome ? Palette.success : Palette.mutedSoft}
                        />
                        <Text style={styles.rowMeta} numberOfLines={1}>
                          {wallet.name}
                          {pocket && pocket.walletId === wallet.id ? ` · ${pocket.name}` : ''}
                          {' · '}
                          {item.category}
                        </Text>
                      </View>
                    )}

                    {item.notes ? (
                      <Text style={styles.rowNote} numberOfLines={1}>
                        {item.notes}
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.rowAmountTap}
                  onPress={() => {
                    if (isMissingWallet) return;
                    AppHaptics.light();
                    setOverrideItemId(item.id);
                  }}
                  disabled={isMissingWallet}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 6, right: 4 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Adjust amount for ${item.merchantName}`}
                >
                  <Text
                    style={[
                      styles.rowAmount,
                      { color: isIncome ? Palette.success : Palette.ink },
                      isOverridden && styles.rowAmountOverridden,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {privacyMode ? '' : isIncome ? '+ ' : '- '}
                    {formatCurrency(effectiveAmount, wallet?.currency || 'IDR', privacyMode)}
                  </Text>
                  {isOverridden ? (
                    <Text style={styles.overrideTag}>edited</Text>
                  ) : null}
                </TouchableOpacity>
              </View>

              {!isLast ? <View style={styles.insetDivider} /> : null}
            </View>
          );
        })}
      </ScrollView>

      {/* Compact Footer: Live Total Strip + Clean CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={styles.footerTotalRow}>
          <Text style={styles.footerTotalLabel}>Total</Text>
          <Text
            style={[
              styles.footerTotalValue,
              !privacyMode && isIncomeOnlySelection && { color: Palette.success },
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {formattedTotal}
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
          <Text style={styles.logBtnText} numberOfLines={1}>
            {primaryCtaLabel}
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

      <AmountInputModal
        visible={Boolean(overrideItemId && activeOverrideItem)}
        title={lastOverrideItem?.merchantName || 'Adjust Amount'}
        subtitle="Applies to this log only"
        initialAmount={
          lastOverrideItem
            ? formatCurrencyNumberForInput(
                amountOverrides[lastOverrideItem.id] ?? lastOverrideItem.amount,
                overrideCurrency
              )
            : ''
        }
        privacyMode={privacyMode}
        currency={overrideCurrency}
        onConfirm={(_str, num) => {
          if (overrideItemId && num > 0) {
            setAmountOverrides((prev) => ({ ...prev, [overrideItemId]: num }));
            setSelectedIds((prev) => {
              const next = new Set(prev);
              next.add(overrideItemId);
              return next;
            });
          }
          setOverrideItemId(null);
        }}
        onClose={() => setOverrideItemId(null)}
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
  sheetSurface: {
    backgroundColor: Palette.canvas,
  },
  sheetHeader: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  dragHandleWrap: {
    alignItems: 'center',
    marginBottom: 10,
  },
  dragHandle: {
    width: 34,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
  },
  identityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  routineIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  identityTitleCol: {
    flex: 1,
    minWidth: 0,
  },
  routineTitle: {
    ...Typography.editorialTitle,
    fontSize: 17.5,
    lineHeight: 22,
    fontWeight: '500',
    color: Palette.ink,
  },
  metaInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 1,
  },
  routineMeta: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.muted,
  },
  doneInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  doneInlineText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '500',
    color: Palette.success,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    gap: 12,
  },
  dateInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexShrink: 1,
  },
  dateLinkText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
  },
  dateLinkTextActive: {
    color: Palette.primary,
    fontWeight: '500',
  },
  inlineSep: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.hairline,
  },
  pickDateInlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  toggleAllText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '500',
    color: Palette.primary,
  },
  scroll: {
    maxHeight: 420,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingVertical: 10,
  },
  itemRowUnchecked: {
    opacity: 0.42,
  },
  itemToggleArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
    paddingRight: 10,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: Palette.hairline,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  checkCircleActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  rowCenter: {
    flex: 1,
    minWidth: 0,
  },
  rowTitle: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    color: Palette.ink,
  },
  rowMetaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  rowMeta: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: Palette.muted,
    flexShrink: 1,
  },
  missingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  missingText: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '500',
    color: Palette.error,
  },
  rowNote: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '400',
    color: Palette.mutedSoft,
    marginTop: 1,
  },
  rowAmountTap: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    maxWidth: '42%',
    flexShrink: 0,
  },
  rowAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  rowAmountOverridden: {
    color: Palette.primary,
  },
  overrideTag: {
    ...Typography.caption,
    fontSize: 10.5,
    fontWeight: '400',
    color: Palette.primary,
    marginTop: 1,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 32,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  footerTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 12,
  },
  footerTotalLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
  },
  footerTotalValue: {
    ...Typography.mono,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    flexShrink: 1,
  },
  logBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 13,
    minHeight: 46,
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  logBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  logBtnText: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.white,
  },
});
