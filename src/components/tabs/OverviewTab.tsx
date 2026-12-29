import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  useWindowDimensions,
  StyleSheet,
} from 'react-native';
import {
  ArrowUpRight,
  ArrowDownRight,
  Plus,
  ChevronLeft,
  ChevronRight,
  Zap,
  ArrowUpDown,
  FileText,
  Layers,
} from 'lucide-react-native';
import { WalletCardVisual, CARD_ASPECT_RATIO } from '../WalletCardVisual';
import { Palette, Typography } from '../../theme/tokens';
import {
  Wallet,
  Transaction,
  RoutineBundle,
  AllocationPlan,
  CurrencyType,
  BillingCycleConfig,
  isTransferTransaction,
} from '../../types';
import { isRoutineLoggedOnDate } from '../../utils/routines';
import { AllocationPlanCard } from '../AllocationPlanCard';
import { CategoryIcon } from '../CategoryIcon';
import { formatCurrency, formatMonthYear, getPrevMonthKey, getNextMonthKey, roundCurrencyAmount } from '../../utils/formatters';
import {
  DEFAULT_BILLING_CYCLE,
  getCurrentPeriodKey,
  isTimestampInPeriod,
  formatCycleRangeShort,
  shiftPeriodKey,
} from '../../utils/billingCycle';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { AppHaptics } from '../../utils/haptics';
import { ScalePressable } from '../MotionPrimitives';

const CARD_DOT_SIZE = 6;
const CARD_DOT_GAP = 6;
const CARD_ACTIVE_PILL_WIDTH = 20;
const CARD_DOT_SLOT = CARD_DOT_SIZE + CARD_DOT_GAP;
const CARD_DOT_SHIFT = CARD_ACTIVE_PILL_WIDTH - CARD_DOT_SIZE;

interface RoutineCardProps {
  routine: RoutineBundle;
  todayStr: string;
  walletById: Map<string, Wallet>;
  privacyMode: boolean;
  isLast?: boolean;
  onRun: (routine: RoutineBundle) => void;
  onEdit?: (routine: RoutineBundle) => void;
}

const RoutineCard = React.memo<RoutineCardProps>(
  ({ routine, todayStr, walletById, privacyMode, isLast = false, onRun, onEdit }) => {
    const doneToday = isRoutineLoggedOnDate(routine, todayStr);
    const hasIncome = routine.items.some((it) => it.type === 'income');
    const hasExpense = routine.items.some((it) => it.type !== 'income');
    const isIncomeOnly = hasIncome && !hasExpense;
    const isMixed = hasIncome && hasExpense;
    const iconBg = doneToday
      ? Palette.tintIncome
      : isIncomeOnly
        ? '#EAF8ED'
        : Palette.tintExpense;
    const iconColor = doneToday
      ? Palette.accentTeal
      : isIncomeOnly
        ? Palette.success
        : Palette.primary;

    const breakdown = routine.items.reduce(
      (acc, it) => {
        const w = walletById.get(it.walletId);
        if (!w) return acc;
        const curr = w.currency;
        if (it.type === 'income') {
          acc.income[curr] = roundCurrencyAmount(acc.income[curr] + it.amount, curr);
        } else {
          acc.expense[curr] = roundCurrencyAmount(acc.expense[curr] + it.amount, curr);
        }
        return acc;
      },
      {
        income: { IDR: 0, USD: 0 } as Record<CurrencyType, number>,
        expense: { IDR: 0, USD: 0 } as Record<CurrencyType, number>,
      }
    );

    const fmtPair = (vals: Record<CurrencyType, number>) => {
      if (vals.IDR > 0 && vals.USD > 0) {
        return `${formatCurrency(vals.IDR, 'IDR', false)} + ${formatCurrency(vals.USD, 'USD', false)}`;
      }
      return vals.USD > 0
        ? formatCurrency(vals.USD, 'USD', false)
        : formatCurrency(vals.IDR, 'IDR', false);
    };

    const singleAmountLabel = privacyMode
      ? '••••••'
      : isIncomeOnly
        ? `+${fmtPair(breakdown.income)}`
        : fmtPair(breakdown.expense);

    const singleAmountColor = privacyMode
      ? Palette.ink
      : isIncomeOnly
        ? Palette.success
        : Palette.ink;

    const itemCountLabel = `${routine.items.length} ${routine.items.length === 1 ? 'item' : 'items'}`;

    return (
      <View>
        <TouchableOpacity
          style={styles.editorialRow}
          activeOpacity={0.62}
          onPress={() => {
            AppHaptics.light();
            onRun(routine);
          }}
          onLongPress={
            onEdit
              ? () => {
                  AppHaptics.medium();
                  onEdit(routine);
                }
              : undefined
          }
          accessibilityRole="button"
          accessibilityLabel={`${routine.name}, ${itemCountLabel}${doneToday ? ', done today' : ''}`}
          accessibilityHint={onEdit ? 'Tap to open, long press to edit' : 'Tap to open'}
        >
          <View style={[styles.editorialIconCircle, { backgroundColor: iconBg }]}>
            <CategoryIcon name={routine.icon || 'Bus'} size={18} color={iconColor} />
          </View>

          <View style={styles.editorialTextCol}>
            <Text style={styles.editorialTitle} numberOfLines={1}>
              {routine.name}
            </Text>
            <Text style={styles.editorialSubText} numberOfLines={1}>
              {itemCountLabel}
              {doneToday ? (
                <Text style={styles.editorialDoneInline}> · Done today</Text>
              ) : null}
            </Text>
          </View>

          <View style={styles.editorialRightCol}>
            {isMixed && !privacyMode ? (
              <View style={styles.editorialMixedCol}>
                <Text
                  style={[styles.editorialMixedVal, { color: Palette.success }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  +{fmtPair(breakdown.income)}
                </Text>
                <Text
                  style={[styles.editorialMixedVal, { color: Palette.ink }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                >
                  -{fmtPair(breakdown.expense)}
                </Text>
              </View>
            ) : (
              <Text
                style={[styles.editorialAmount, { color: singleAmountColor }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.78}
              >
                {singleAmountLabel}
              </Text>
            )}
            <ChevronRight size={15} color={Palette.mutedSoft} style={styles.editorialChevron} />
          </View>
        </TouchableOpacity>
        {!isLast ? <View style={styles.editorialInsetDivider} /> : null}
      </View>
    );
  }
);
RoutineCard.displayName = 'RoutineCard';

interface OverviewTabProps {
  wallets: Wallet[];
  transactions: Transaction[];
  dailyRoutines?: RoutineBundle[];
  allocationPlans?: AllocationPlan[];
  exchangeRate?: number;
  privacyMode: boolean;
  selectedMonth: string; // 'YYYY-MM' or 'all'
  billingCycle?: BillingCycleConfig;
  availableMonths?: string[];
  onSelectMonth: (month: string) => void;
  onOpenMonthPicker: () => void;
  onOpenCreateRoutine?: () => void;
  onOpenEditRoutine?: (routine: RoutineBundle) => void;
  onOpenRunRoutine?: (routine: RoutineBundle) => void;
  onCreateAllocationPlan?: () => void;
  onSelectAllocationPlan?: (plan: AllocationPlan) => void;
  onEditAllocationPlan?: (plan: AllocationPlan) => void;
  onOpenAccountDetail: (w: Wallet) => void;
  onOpenAddAccount: () => void;
  onImportStatement?: () => void;
  onOpenManageOrder?: () => void;
}

export const OverviewTab = React.memo<OverviewTabProps>(({
  wallets,
  transactions,
  dailyRoutines = [],
  allocationPlans = [],
  exchangeRate = 16000,
  privacyMode,
  selectedMonth,
  billingCycle = DEFAULT_BILLING_CYCLE,
  availableMonths = [],
  onSelectMonth,
  onOpenMonthPicker,
  onOpenCreateRoutine,
  onOpenEditRoutine,
  onOpenRunRoutine,
  onCreateAllocationPlan,
  onSelectAllocationPlan,
  onEditAllocationPlan,
  onOpenAccountDetail,
  onOpenAddAccount,
  onImportStatement,
  onOpenManageOrder,
}) => {
  const { width: windowWidth } = useWindowDimensions();
  const [cardScrollX] = useState(() => new Animated.Value(0));
  const handleCardScroll = useMemo(
    () =>
      Animated.event(
        [{ nativeEvent: { contentOffset: { x: cardScrollX } } }],
        { useNativeDriver: true }
      ),
    [cardScrollX]
  );

  useEffect(() => {
    if (wallets.length <= 1) {
      cardScrollX.setValue(0);
    }
  }, [wallets.length, cardScrollX]);

  const portraitCardWidth = Math.min(Math.max(182, Math.round(windowWidth * 0.50)), 210);
  const portraitCardHeight = Math.round(portraitCardWidth * CARD_ASPECT_RATIO);
  const addCardWidth = Math.round(portraitCardWidth * 0.62);
  const CAROUSEL_GAP = 12;
  const CAROUSEL_SIDE_PADDING = 20;
  const cardSnapInterval = portraitCardWidth + CAROUSEL_GAP;
  const totalCarouselWidth =
    CAROUSEL_SIDE_PADDING * 2 +
    wallets.length * portraitCardWidth +
    wallets.length * CAROUSEL_GAP +
    addCardWidth;
  const maxCardScrollX = Math.max(0, totalCarouselWidth - windowWidth);

  // Per-card scroll offset anchors so snap points and native-driver pagination dots
  // track every card accurately (including the last card's clamped scroll end).
  const dotAnchors = useMemo(() => {
    const count = wallets.length;
    if (count <= 1) return [0];
    const penultimateSnap = (count - 2) * cardSnapInterval;
    if (maxCardScrollX > penultimateSnap + 1) {
      return wallets.map((_, idx) =>
        idx === count - 1 ? maxCardScrollX : idx * cardSnapInterval
      );
    }
    const step = maxCardScrollX >= 1 ? maxCardScrollX / (count - 1) : cardSnapInterval;
    return wallets.map((_, idx) => idx * step);
  }, [wallets, cardSnapInterval, maxCardScrollX]);

  const dotOutputRange = useMemo(
    () => dotAnchors.map((_, idx) => idx * CARD_DOT_SLOT),
    [dotAnchors]
  );

  const safeRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 16000;

  const walletById = useMemo(() => {
    const map = new Map<string, Wallet>();
    wallets.forEach((w) => map.set(w.id, w));
    return map;
  }, [wallets]);

  // Unified IDR total balance across all accounts (auto-converting any legacy USD wallet)
  const activeTotalBalance = useMemo(() => {
    const sum = wallets.reduce((acc, w) => {
      return acc + (w.currency === 'USD' ? w.balance * safeRate : w.balance);
    }, 0);
    return roundCurrencyAmount(sum, 'IDR');
  }, [wallets, safeRate]);

  // Same period-key rule the finance hook uses, updated live so the stepper can be bounded
  const { todayStr } = useCurrentDate();

  // Keep user's routines in stable order (no jumping on tap)
  const sortedRoutines = dailyRoutines;
  const currentPeriodKey = useMemo(() => {
    const parts = todayStr.split('-');
    const nowDate =
      parts.length === 3
        ? new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
        : new Date();
    return getCurrentPeriodKey(billingCycle, nowDate);
  }, [todayStr, billingCycle]);

  // Deduplicate paired transfers (both same-currency and cross-currency) in O(N) via Set lookup
  const unifiedTransactions = useMemo(() => {
    const txIds = new Set<string>();
    for (let i = 0; i < transactions.length; i++) {
      txIds.add(transactions[i].id);
    }
    return transactions.filter((tx) => {
      if (
        tx.type === 'income' &&
        tx.transferPairId &&
        (isTransferTransaction(tx) || tx.merchantName.toLowerCase().startsWith('transfer '))
      ) {
        if (txIds.has(tx.transferPairId)) {
          return false;
        }
      }
      return true;
    });
  }, [transactions]);

  // Filter unified transactions for the selected period (respecting Payday Cycle)
  const monthTransactions = useMemo(() => {
    if (selectedMonth === 'all') return unifiedTransactions;
    return unifiedTransactions.filter((tx) =>
      isTimestampInPeriod(tx.timestamp, selectedMonth, billingCycle)
    );
  }, [unifiedTransactions, selectedMonth, billingCycle]);

  // Unified IDR monthly stats in the Hero Card (auto-converting any legacy USD tx via historical/live rate)
  const currentMonthlyStats = useMemo(() => {
    let rawIncome = 0;
    let rawExpense = 0;
    monthTransactions.forEach((tx) => {
      if (isTransferTransaction(tx)) return;
      const txRate = tx.exchangeRate && tx.exchangeRate > 0 ? tx.exchangeRate : safeRate;
      const amtIdr = tx.currency === 'USD' ? tx.amount * txRate : tx.amount;
      if (tx.type === 'income') rawIncome += amtIdr;
      if (tx.type === 'expense') rawExpense += amtIdr;
    });
    const income = roundCurrencyAmount(rawIncome, 'IDR');
    const expense = roundCurrencyAmount(rawExpense, 'IDR');
    const totalVolume = roundCurrencyAmount(income + expense, 'IDR');
    const net = roundCurrencyAmount(income - expense, 'IDR');
    return {
      income,
      expense,
      net,
      totalVolume,
    };
  }, [monthTransactions, safeRate]);

  // Stepper navigation logic (aligned with TrackerTab bounds & respects Payday Cycle)
  const { minPeriodKey, maxPeriodKey } = useMemo(() => {
    let minKey = shiftPeriodKey(currentPeriodKey, -11);
    let maxKey = currentPeriodKey;
    availableMonths.forEach((k) => {
      if (k && k !== 'all') {
        if (k < minKey) minKey = k;
        if (k > maxKey) maxKey = k;
      }
    });
    return { minPeriodKey: minKey, maxPeriodKey: maxKey };
  }, [availableMonths, currentPeriodKey]);

  const isNextDisabled = selectedMonth === 'all' || selectedMonth >= maxPeriodKey;
  const isPrevDisabled = selectedMonth !== 'all' && selectedMonth <= minPeriodKey;

  const handlePrevMonth = () => {
    if (isPrevDisabled) return;
    AppHaptics.selection();
    if (selectedMonth === 'all') {
      const target = shiftPeriodKey(currentPeriodKey, -1);
      onSelectMonth(target < minPeriodKey ? minPeriodKey : target);
      return;
    }
    onSelectMonth(getPrevMonthKey(selectedMonth));
  };

  const handleNextMonth = () => {
    if (isNextDisabled) return;
    AppHaptics.selection();
    onSelectMonth(getNextMonthKey(selectedMonth));
  };

  const periodTitle =
    selectedMonth === 'all'
      ? 'All Time'
      : formatMonthYear(selectedMonth);
  const compactPeriodTitle = useMemo(() => {
    if (selectedMonth === 'all') return 'All Time';
    const parts = periodTitle.split(' ');
    return parts.length === 2 ? `${parts[0].slice(0, 3)} ${parts[1]}` : periodTitle;
  }, [selectedMonth, periodTitle]);
  const cycleRangeSubtitle = formatCycleRangeShort(selectedMonth, billingCycle);
  const isNetPositive = currentMonthlyStats.net >= 0;
  const netColor = privacyMode
    ? Palette.muted
    : currentMonthlyStats.net > 0
      ? Palette.success
      : currentMonthlyStats.net < 0
        ? Palette.error
        : Palette.muted;

  return (
    <View style={styles.container}>
      {/* Unified Warm-White Editorial Total Balance Hero (Matches Portfolio & Tracker) */}
      <View style={styles.heroCard}>
        {/* Tier 1: Eyebrow + Borderless Inline Period Switcher */}
        <View style={styles.heroTopRow}>
          <Text style={styles.heroLabel}>Total Balance</Text>
          <View style={styles.heroPeriodNav}>
            <TouchableOpacity
              style={[styles.heroPeriodStepBtn, isPrevDisabled && styles.heroPeriodStepDisabled]}
              onPress={handlePrevMonth}
              activeOpacity={0.65}
              disabled={isPrevDisabled}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              accessibilityState={{ disabled: isPrevDisabled }}
            >
              <ChevronLeft size={14} color={Palette.muted} strokeWidth={2.2} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.heroPeriodLabelBtn}
              onPress={() => {
                AppHaptics.light();
                onOpenMonthPicker();
              }}
              activeOpacity={0.65}
              hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={`Select period, currently ${periodTitle}`}
            >
              <Text style={styles.heroPeriodText} numberOfLines={1}>
                {compactPeriodTitle}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.heroPeriodStepBtn, isNextDisabled && styles.heroPeriodStepDisabled]}
              onPress={handleNextMonth}
              activeOpacity={0.65}
              disabled={isNextDisabled}
              hitSlop={{ top: 10, bottom: 10, left: 6, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Next month"
              accessibilityState={{ disabled: isNextDisabled }}
            >
              <ChevronRight size={14} color={Palette.muted} strokeWidth={2.2} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Tier 2: Primary Balance Anchor */}
        <Text
          style={styles.heroAmount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.7}
        >
          {formatCurrency(activeTotalBalance, 'IDR', privacyMode)}
        </Text>

        {/* Tier 3: Plain Semantic Net Line + Optional Payday Cycle Range */}
        <View style={styles.heroDeltaRow}>
          {!privacyMode ? (
            isNetPositive ? (
              <ArrowUpRight size={14} color={netColor} strokeWidth={2.4} />
            ) : (
              <ArrowDownRight size={14} color={netColor} strokeWidth={2.4} />
            )
          ) : null}
          <Text style={[styles.heroDeltaText, { color: netColor }]} numberOfLines={1}>
            {privacyMode
              ? '••••••'
              : `Net ${currentMonthlyStats.net > 0 ? '+' : currentMonthlyStats.net < 0 ? '-' : ''}${formatCurrency(Math.abs(currentMonthlyStats.net), 'IDR', false)}`}
          </Text>
          {cycleRangeSubtitle ? (
            <Text style={styles.heroCycleText} numberOfLines={1}>
              · {cycleRangeSubtitle}
            </Text>
          ) : null}
        </View>

        {/* Tier 4: Symmetrical 50/50 Inflow | Outflow Hairline Split */}
        <View style={styles.heroSplitFooter}>
          <View style={styles.heroSplitCol}>
            <Text style={styles.heroSplitLabel} numberOfLines={1}>
              Inflow
            </Text>
            <Text
              style={[
                styles.heroSplitValue,
                { color: privacyMode ? Palette.ink : Palette.success },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {formatCurrency(currentMonthlyStats.income, 'IDR', privacyMode)}
            </Text>
          </View>

          <View style={styles.heroSplitDivider} />

          <View style={styles.heroSplitCol}>
            <Text style={styles.heroSplitLabel} numberOfLines={1}>
              Outflow
            </Text>
            <Text
              style={[
                styles.heroSplitValue,
                { color: privacyMode ? Palette.ink : Palette.error },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
            >
              {formatCurrency(currentMonthlyStats.expense, 'IDR', privacyMode)}
            </Text>
          </View>
        </View>

        {/* Ultra-Thin 3px Flow Proportion Hairline */}
        <View style={styles.dualFlowTrack}>
          {!privacyMode && currentMonthlyStats.totalVolume > 0 ? (
            <>
              {currentMonthlyStats.income > 0 ? (
                <View
                  style={[
                    styles.dualFlowSegment,
                    {
                      flex: currentMonthlyStats.income,
                      backgroundColor: Palette.success,
                    },
                  ]}
                />
              ) : null}
              {currentMonthlyStats.expense > 0 ? (
                <View
                  style={[
                    styles.dualFlowSegment,
                    {
                      flex: currentMonthlyStats.expense,
                      backgroundColor: Palette.error,
                    },
                  ]}
                />
              ) : null}
            </>
          ) : (
            <View style={styles.dualFlowNeutral} />
          )}
        </View>
      </View>

      {/* Cards Section — Single Source of Truth for All Accounts (tap card -> Detail & Pockets) */}
      <View style={styles.cardsHeaderRow}>
        <Text style={styles.sectionTitle}>Cards</Text>
        <View style={styles.cardsActionsRow}>
          {wallets.length > 1 && onOpenManageOrder ? (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onOpenManageOrder();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Reorder cards"
            >
              <ArrowUpDown size={14} color={Palette.muted} />
            </TouchableOpacity>
          ) : null}
          {onImportStatement ? (
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onImportStatement();
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Import e-Statement"
            >
              <FileText size={14} color={Palette.ink} />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.headerAddBtn}
            onPress={() => {
              AppHaptics.light();
              onOpenAddAccount();
            }}
            activeOpacity={0.82}
            accessibilityRole="button"
            accessibilityLabel="Add new account"
          >
            <Plus size={13} color={Palette.white} strokeWidth={2.5} />
            <Text style={styles.headerAddText}>Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.bluCarouselWrap}>
        {wallets.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyAddCard}
            onPress={onOpenAddAccount}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Add your first account"
          >
            <View style={styles.emptyAddIconCircle}>
              <Plus size={22} color={Palette.primary} />
            </View>
            <Text style={styles.emptyAddTitle}>Add Your First Account</Text>
            <Text style={styles.emptyAddDesc}>
              Create a bank, cash, or e-wallet account.
            </Text>
          </TouchableOpacity>
        ) : (
          <>
            <Animated.ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToOffsets={wallets.length > 1 ? dotAnchors : undefined}
              disableIntervalMomentum={false}
              directionalLockEnabled
              nestedScrollEnabled
              overScrollMode="never"
              scrollEventThrottle={16}
              style={styles.bleedScroll}
              contentContainerStyle={styles.bleedScrollContent}
              onScroll={handleCardScroll}
            >
              {wallets.map((w) => {
                const wName = w.name?.trim() || w.type;

                return (
                  <ScalePressable
                    key={w.id}
                    scaleTo={0.985}
                    activeOpacity={0.96}
                    pressDelay={120}
                    onPress={() => {
                      AppHaptics.light();
                      onOpenAccountDetail(w);
                    }}
                    contentStyle={styles.portraitCardShadow}
                    accessibilityRole="button"
                    accessibilityLabel={`${wName} card, ${w.type}`}
                  >
                    <WalletCardVisual
                      wallet={w}
                      width={portraitCardWidth}
                      privacyMode={privacyMode}
                    />
                  </ScalePressable>
                );
              })}

              <TouchableOpacity
                style={[
                  styles.portraitAddCard,
                  {
                    width: addCardWidth,
                    height: portraitCardHeight,
                  },
                ]}
                onPress={onOpenAddAccount}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Add new card account"
              >
                <View style={styles.addAccountIconCircle}>
                  <Plus size={20} color={Palette.primary} />
                </View>
                <Text style={styles.addAccountCardTitle} numberOfLines={1}>
                  Add Card
                </Text>
              </TouchableOpacity>
            </Animated.ScrollView>

            {wallets.length > 1 ? (
              <View style={styles.paginationDotsRow}>
                <View
                  style={[
                    styles.paginationTrack,
                    {
                      width:
                        CARD_ACTIVE_PILL_WIDTH + (wallets.length - 1) * CARD_DOT_SLOT,
                    },
                  ]}
                >
                  {wallets.map((w, idx) => {
                    if (idx === 0) {
                      return (
                        <View
                          key={w.id}
                          style={[styles.paginationDotIdle, { left: 0 }]}
                        />
                      );
                    }
                    const dotTranslateX = cardScrollX.interpolate({
                      inputRange: [dotAnchors[idx - 1], dotAnchors[idx]],
                      outputRange: [CARD_DOT_SHIFT, 0],
                      extrapolate: 'clamp',
                    });
                    return (
                      <Animated.View
                        key={w.id}
                        style={[
                          styles.paginationDotIdle,
                          {
                            left: idx * CARD_DOT_SLOT,
                            transform: [{ translateX: dotTranslateX }],
                          },
                        ]}
                      />
                    );
                  })}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.paginationActivePill,
                      {
                        transform: [
                          {
                            translateX: cardScrollX.interpolate({
                              inputRange: dotAnchors,
                              outputRange: dotOutputRange,
                              extrapolate: 'clamp',
                            }),
                          },
                        ],
                      },
                    ]}
                  />
                </View>
              </View>
            ) : null}
          </>
        )}
      </View>

      {/* Daily Routines (Clean Airy Rows) */}
      {onOpenCreateRoutine && onOpenRunRoutine ? (
        <View style={styles.editorialSection}>
          <View style={styles.editorialSectionHeader}>
            <Text style={styles.sectionTitle}>Daily Routines</Text>
            {sortedRoutines.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  AppHaptics.light();
                  onOpenCreateRoutine();
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Create new daily routine"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={styles.viewAllPlansLink}>+ New</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {sortedRoutines.length === 0 ? (
            <TouchableOpacity
              style={styles.editorialRow}
              activeOpacity={0.62}
              onPress={() => {
                AppHaptics.light();
                onOpenCreateRoutine();
              }}
              accessibilityRole="button"
              accessibilityLabel="Set up your first daily routine shortcut"
            >
              <View style={[styles.editorialIconCircle, { backgroundColor: Palette.tintExpense }]}>
                <Zap size={18} color={Palette.primary} />
              </View>
              <View style={styles.editorialTextCol}>
                <Text style={styles.editorialTitle} numberOfLines={1}>
                  Create a Routine
                </Text>
                <Text style={styles.editorialSubText} numberOfLines={1}>
                  Log recurring items in 1 tap
                </Text>
              </View>
              <ChevronRight size={15} color={Palette.mutedSoft} style={styles.editorialChevron} />
            </TouchableOpacity>
          ) : (
            <View>
              {sortedRoutines.map((routine, idx) => (
                <RoutineCard
                  key={routine.id}
                  routine={routine}
                  todayStr={todayStr}
                  walletById={walletById}
                  privacyMode={privacyMode}
                  isLast={idx === sortedRoutines.length - 1}
                  onRun={onOpenRunRoutine}
                  onEdit={onOpenEditRoutine}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}

      {/* Allocation Plans (Clean Airy Rows) */}
      {onCreateAllocationPlan && onSelectAllocationPlan && onEditAllocationPlan ? (
        <View style={styles.editorialSection}>
          <View style={styles.editorialSectionHeader}>
            <Text style={styles.sectionTitle}>Allocation Plans</Text>
            {allocationPlans.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  AppHaptics.light();
                  onCreateAllocationPlan();
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Create new allocation plan"
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Text style={styles.viewAllPlansLink}>+ New</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {allocationPlans.length === 0 ? (
            <TouchableOpacity
              style={styles.editorialRow}
              onPress={() => {
                AppHaptics.light();
                onCreateAllocationPlan();
              }}
              activeOpacity={0.62}
              accessibilityRole="button"
              accessibilityLabel="Create allocation plan"
            >
              <View style={[styles.editorialIconCircle, { backgroundColor: Palette.tintExpense }]}>
                <Layers size={18} color={Palette.primary} />
              </View>
              <View style={styles.editorialTextCol}>
                <Text style={styles.editorialTitle} numberOfLines={1}>
                  Create Allocation Plan
                </Text>
                <Text style={styles.editorialSubText} numberOfLines={1}>
                  Split income into buckets
                </Text>
              </View>
              <ChevronRight size={15} color={Palette.mutedSoft} style={styles.editorialChevron} />
            </TouchableOpacity>
          ) : (
            <View>
              {allocationPlans.map((plan, idx) => (
                <AllocationPlanCard
                  key={plan.id}
                  plan={plan}
                  activeCurrency="IDR"
                  privacyMode={privacyMode}
                  isLast={idx === allocationPlans.length - 1}
                  onPress={onSelectAllocationPlan}
                  onEdit={onEditAllocationPlan}
                />
              ))}
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
});

OverviewTab.displayName = 'OverviewTab';

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  heroCard: {
    backgroundColor: Palette.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 22,
    paddingVertical: 22,
    marginBottom: 22,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  heroLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  heroPeriodNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 0,
  },
  heroPeriodStepBtn: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPeriodStepDisabled: {
    opacity: 0.28,
  },
  heroPeriodLabelBtn: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroPeriodText: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '600',
    color: Palette.ink,
    includeFontPadding: false,
  },
  heroAmount: {
    ...Typography.display,
    fontSize: 29,
    lineHeight: 36,
    fontWeight: '700',
    color: Palette.ink,
    marginTop: 12,
    includeFontPadding: false,
  },
  heroDeltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 8,
  },
  heroDeltaText: {
    ...Typography.mono,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  heroCycleText: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    color: Palette.mutedSoft,
    marginLeft: 2,
    flexShrink: 1,
  },
  heroSplitFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 20,
    paddingTop: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  heroSplitCol: {
    flex: 1,
    minWidth: 0,
  },
  heroSplitDivider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
    backgroundColor: Palette.hairline,
    marginHorizontal: 16,
  },
  heroSplitLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginBottom: 5,
  },
  heroSplitValue: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  dualFlowTrack: {
    height: 3.5,
    borderRadius: 2,
    backgroundColor: Palette.surfaceSoft,
    flexDirection: 'row',
    overflow: 'hidden',
    marginTop: 16,
  },
  dualFlowSegment: {
    height: '100%',
  },
  dualFlowNeutral: {
    flex: 1,
    height: '100%',
    backgroundColor: Palette.hairline,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
  },
  viewAllPlansLink: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
  },
  addAccountIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  addAccountCardTitle: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '600',
    color: Palette.primary,
    textAlign: 'center',
  },
  emptyAddCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyAddIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FDF0ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyAddTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 4,
  },
  emptyAddDesc: {
    ...Typography.body,
    fontSize: 12,
    color: Palette.muted,
    textAlign: 'center',
  },
  editorialSection: {
    marginTop: 6,
    marginBottom: 18,
  },
  editorialSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  editorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    minHeight: 68,
  },
  editorialIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    flexShrink: 0,
  },
  editorialTextCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
    justifyContent: 'center',
  },
  editorialTitle: {
    ...Typography.subheading,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
  },
  editorialSubText: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 3,
  },
  editorialDoneInline: {
    color: Palette.success,
    fontWeight: '600',
  },
  editorialRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 0,
    maxWidth: '45%',
  },
  editorialAmount: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  editorialMixedCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
    flexShrink: 1,
  },
  editorialMixedVal: {
    ...Typography.mono,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  editorialChevron: {
    marginLeft: 6,
    flexShrink: 0,
  },
  editorialInsetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 54,
  },
  cardsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
    marginBottom: 12,
  },
  cardsActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: Palette.primary,
  },
  headerAddText: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
    color: Palette.white,
    includeFontPadding: false,
  },
  bluCarouselWrap: {
    marginBottom: 22,
  },
  bleedScroll: {
    marginHorizontal: -20,
  },
  bleedScrollContent: {
    paddingHorizontal: 20,
    gap: 12,
    paddingTop: 2,
    paddingBottom: 10,
  },
  portraitCardShadow: {
    borderRadius: 16,
    shadowColor: Palette.ink,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
    elevation: 4,
  },
  portraitAddCard: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 16,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  paginationDotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    paddingLeft: 2,
  },
  paginationTrack: {
    position: 'relative',
    height: CARD_DOT_SIZE,
  },
  paginationDotIdle: {
    position: 'absolute',
    top: 0,
    width: CARD_DOT_SIZE,
    height: CARD_DOT_SIZE,
    borderRadius: CARD_DOT_SIZE / 2,
    backgroundColor: Palette.hairline,
    zIndex: 1,
  },
  paginationActivePill: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: CARD_ACTIVE_PILL_WIDTH,
    height: CARD_DOT_SIZE,
    borderRadius: CARD_DOT_SIZE / 2,
    backgroundColor: Palette.primary,
    zIndex: 2,
  },
});
