import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  Animated,
  StyleSheet,
} from 'react-native';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Target,
  Plus,
  Building2,
  Banknote,
  Smartphone,
  CreditCard,
  TrendingUp,
  Layers,
  ArrowLeftRight,
  ArrowUpRight,
  ArrowDownLeft,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { resolveCardSkin } from '../../constants/cardSkins';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import {
  Transaction,
  Wallet,
  Pocket,
  CurrencyType,
  FilterType,
  BillingCycleConfig,
  CategoryIconContext,
} from '../../types';
import {
  formatCurrency,
  formatMonthShort,
  formatMonthYear,
  getNextMonthKey,
  getPrevMonthKey,
  roundCurrencyAmount,
} from '../../utils/formatters';
import {
  DEFAULT_BILLING_CYCLE,
  formatCycleRangeShort,
  getBillingCycleRange,
  getCurrentPeriodKey,
  getPeriodKeyForTimestamp,
  isTimestampInPeriod,
  shiftPeriodKey,
} from '../../utils/billingCycle';
import {
  isAnalyticsFlowTransaction,
  CategoryBreakdownItem,
} from '../../utils/analytics';
import { getDistinctCategoryColor } from '../../utils/colors';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { AppHaptics } from '../../utils/haptics';
import { CategoryIcon } from '../CategoryIcon';
import { DonutChart } from '../DonutChart';
import { TrendChart, TrendPoint } from '../TrendChart';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import {
  AnimatedChevron,
  AnimatedProgressBar,
  triggerSmoothLayout,
} from '../MotionPrimitives';
import { HistoryTab } from './HistoryTab';

export type TrackerSubTab = 'cashflow' | 'expense' | 'income';

function renderAccountTypeIcon(rawType: string | undefined, size: number, color: string) {
  const t = (rawType || '').toLowerCase();
  if (t === 'cash') return <Banknote size={size} color={color} />;
  if (t === 'e-wallet' || t === 'ewallet') return <Smartphone size={size} color={color} />;
  if (t === 'credit card') return <CreditCard size={size} color={color} />;
  if (t === 'investment') return <TrendingUp size={size} color={color} />;
  if (t === 'e-money' || t === 'emoney') return <ContactlessCardIcon size={size} color={color} />;
  return <Building2 size={size} color={color} />;
}

interface TrackerTabProps {
  transactions: Transaction[];
  allTransactions: Transaction[];
  activeCurrency: CurrencyType;
  exchangeRate?: number;
  privacyMode: boolean;
  selectedMonth: string;
  budgetMonthKey: string;
  monthlyBudget: number;
  billingCycle?: BillingCycleConfig;
  searchQuery: string;
  historyFilter: FilterType;
  historyCategory: string;
  historyMonth: string;
  historyLentFilter: 'all' | 'outstanding' | 'settled';
  historyWalletId: string;
  historyPocketId: string;
  historyPaymentMethod: string;
  historyDateFrom: string;
  historyDateTo: string;
  wallets: Wallet[];
  pockets: Pocket[];
  filterWallets: Wallet[];
  filterPockets: Pocket[];
  availablePaymentMethods: string[];
  outstandingLentCount: number;
  outstandingLentTotal: number;
  availableCategories: string[];
  availableExpenseCategories: string[];
  availableIncomeCategories: string[];
  availableMonths: string[];
  onSelectPeriod: (periodKey: string) => void;
  onOpenMonthPicker: () => void;
  onOpenSetBudget: () => void;
  onOpenAccountDetail?: (wallet: Wallet) => void;
  onChangeSearch: (query: string) => void;
  onClearSearch: () => void;
  onChangeFilter: (filter: FilterType) => void;
  onChangeCategory: (category: string) => void;
  onChangeMonth: (month: string) => void;
  onChangeLentFilter: (filter: 'all' | 'outstanding' | 'settled') => void;
  onChangeWalletId: (walletId: string) => void;
  onChangePocketId: (pocketId: string) => void;
  onChangePaymentMethod: (method: string) => void;
  onChangeDateFrom: (dateStr: string) => void;
  onChangeDateTo: (dateStr: string) => void;
  onResetAllFilters: () => void;
  onOpenManualModal: () => void;
  onSelectionModeChange: (active: boolean) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onDeleteTransactionsBatch: (ids: string[], onDeleted?: () => void) => void | Promise<void>;
  onBatchRenameMerchant: (
    ids: string[],
    newMerchantName: string,
    onRenamed?: () => void
  ) => Promise<boolean>;
  getCategoryIconName: (
    category: string,
    type?: Transaction['type'],
    context?: CategoryIconContext
  ) => string;
}

export const TrackerTab = React.memo<TrackerTabProps>(({
  transactions,
  allTransactions,
  activeCurrency,
  exchangeRate = 16000,
  privacyMode,
  selectedMonth,
  budgetMonthKey,
  monthlyBudget,
  billingCycle = DEFAULT_BILLING_CYCLE,
  searchQuery,
  historyFilter,
  historyCategory,
  historyMonth,
  historyLentFilter,
  historyWalletId,
  historyPocketId,
  historyPaymentMethod,
  historyDateFrom,
  historyDateTo,
  wallets,
  pockets,
  filterWallets,
  filterPockets,
  availablePaymentMethods,
  outstandingLentCount,
  outstandingLentTotal,
  availableCategories,
  availableExpenseCategories,
  availableIncomeCategories,
  availableMonths,
  onSelectPeriod,
  onOpenMonthPicker,
  onOpenSetBudget,
  onOpenAccountDetail,
  onChangeSearch,
  onClearSearch,
  onChangeFilter,
  onChangeCategory,
  onChangeMonth,
  onChangeLentFilter,
  onChangeWalletId,
  onChangePocketId,
  onChangePaymentMethod,
  onChangeDateFrom,
  onChangeDateTo,
  onResetAllFilters,
  onOpenManualModal,
  onSelectionModeChange,
  onSelectTransaction,
  onDeleteTransactionsBatch,
  onBatchRenameMerchant,
  getCategoryIconName,
}) => {
  const [subTab, setSubTab] = useState<TrackerSubTab>('cashflow');
  const [cashflowRange, setCashflowRange] = useState<'weeks' | '6m'>('weeks');
  const [focusedCategory, setFocusedCategory] = useState<string | null>(null);
  const [showAllBreakdown, setShowAllBreakdown] = useState<boolean>(false);
  const [inspectedTrend, setInspectedTrend] = useState<{
    scopeKey: string;
    periodKey: string;
  } | null>(null);

  const handleSwitchSubTab = (nextTab: TrackerSubTab) => {
    if (subTab === nextTab) return;
    AppHaptics.selection();
    setFocusedCategory(null);
    setShowAllBreakdown(false);
    setSubTab(nextTab);
  };

  useEffect(() => {
    setFocusedCategory(null);
    setShowAllBreakdown(false);
  }, [activeCurrency, selectedMonth, historyWalletId]);

  const { todayStr } = useCurrentDate();
  const nowDate = useMemo(() => {
    const parts = todayStr.split('-');
    return parts.length === 3
      ? new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
      : new Date();
  }, [todayStr]);

  const currentPeriodKey = useMemo(
    () => getCurrentPeriodKey(billingCycle, nowDate),
    [billingCycle, nowDate]
  );

  const safeRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 16000;
  const toBaseIdr = (tx: Transaction) => {
    if (tx.currency !== 'USD') return tx.amount;
    const rate = tx.exchangeRate && tx.exchangeRate > 0 ? tx.exchangeRate : safeRate;
    return tx.amount * rate;
  };

  // All wallets appear in the unified Account dropdown picker
  const currencyWallets = wallets;

  const activeWalletId = useMemo(() => {
    if (historyWalletId === 'all') return 'all';
    return currencyWallets.some((w) => w.id === historyWalletId) ? historyWalletId : 'all';
  }, [historyWalletId, currencyWallets]);

  const selectedWallet = useMemo(
    () => (activeWalletId === 'all' ? null : currencyWallets.find((w) => w.id === activeWalletId) || null),
    [activeWalletId, currencyWallets]
  );

  const selectedWalletPocketsCount = useMemo(
    () =>
      selectedWallet
        ? pockets.filter((p) => p.walletId === selectedWallet.id).length
        : 0,
    [selectedWallet, pockets]
  );

  // Transactions scoped optionally to a specific account (all normalized to IDR in analytics)
  const scopedTransactions = useMemo(() => {
    if (activeWalletId === 'all') return allTransactions;
    return allTransactions.filter((tx) => tx.walletId === activeWalletId);
  }, [allTransactions, activeWalletId]);

  const periodTransactions = useMemo(() => {
    if (selectedMonth === 'all') return scopedTransactions;
    return scopedTransactions.filter((tx) =>
      isTimestampInPeriod(tx.timestamp, selectedMonth, billingCycle)
    );
  }, [scopedTransactions, selectedMonth, billingCycle]);

  const flowTotals = useMemo(() => {
    let rawIncome = 0;
    let rawExpense = 0;
    periodTransactions.forEach((tx) => {
      if (!isAnalyticsFlowTransaction(tx)) return;
      const amt = toBaseIdr(tx);
      if (tx.type === 'income') rawIncome += amt;
      if (tx.type === 'expense') rawExpense += amt;
    });
    const income = roundCurrencyAmount(rawIncome, 'IDR');
    const expense = roundCurrencyAmount(rawExpense, 'IDR');
    const net = roundCurrencyAmount(income - expense, 'IDR');
    return { income, expense, net };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodTransactions, safeRate]);

  // Paired 6-period vertical bar chart for Cashflow sub-tab
  const trendData = useMemo<TrendPoint[]>(() => {
    const keys: string[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      keys.push(shiftPeriodKey(budgetMonthKey, -i));
    }
    return keys.map((key) => {
      let inc = 0;
      let exp = 0;
      scopedTransactions.forEach((tx) => {
        if (!isAnalyticsFlowTransaction(tx)) return;
        if (isTimestampInPeriod(tx.timestamp, key, billingCycle)) {
          const amt = toBaseIdr(tx);
          if (tx.type === 'income') inc += amt;
          if (tx.type === 'expense') exp += amt;
        }
      });
      const roundedInc = roundCurrencyAmount(inc, 'IDR');
      const roundedExp = roundCurrencyAmount(exp, 'IDR');
      const shortLbl = formatMonthShort(key).split(' ')[0] || key;
      const rangeSuffix = formatCycleRangeShort(key, billingCycle);
      return {
        periodKey: key,
        label: shortLbl,
        fullLabel: rangeSuffix ? `${formatMonthYear(key)} (${rangeSuffix})` : formatMonthYear(key),
        income: roundedInc,
        expense: roundedExp,
        net: roundCurrencyAmount(roundedInc - roundedExp, 'IDR'),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scopedTransactions, budgetMonthKey, billingCycle, safeRate]);

  // Weekly buckets inside the active period (1-7, 8-14, 15-21, 22-28, 29-31 or payday cycle weeks)
  const weeklyTrendData = useMemo<TrendPoint[]>(() => {
    if (selectedMonth === 'all') return [];
    const range = getBillingCycleRange(selectedMonth, billingCycle);
    const startMs = range.start.getTime();
    const endMs = range.end.getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const buckets: {
      label: string;
      fullLabel: string;
      income: number;
      expense: number;
    }[] = [];

    for (let offset = 0; offset < range.totalDays; offset += 7) {
      const endOffset = Math.min(offset + 6, range.totalDays - 1);
      const bStart = new Date(
        range.start.getFullYear(),
        range.start.getMonth(),
        range.start.getDate() + offset
      );
      const bEnd = new Date(
        range.start.getFullYear(),
        range.start.getMonth(),
        range.start.getDate() + endOffset
      );
      const startD = bStart.getDate();
      const endD = bEnd.getDate();
      const label = startD === endD ? `${startD}` : `${startD}-${endD}`;
      const startMon =
        formatMonthShort(
          `${bStart.getFullYear()}-${String(bStart.getMonth() + 1).padStart(2, '0')}`
        ).split(' ')[0] || '';
      const endMon =
        formatMonthShort(
          `${bEnd.getFullYear()}-${String(bEnd.getMonth() + 1).padStart(2, '0')}`
        ).split(' ')[0] || '';
      const fullLabel =
        startMon === endMon
          ? startD === endD
            ? `${startD} ${startMon}`
            : `${startD}–${endD} ${startMon}`
          : `${startD} ${startMon}–${endD} ${endMon}`;
      buckets.push({
        label,
        fullLabel,
        income: 0,
        expense: 0,
      });
    }

    const startMidnightUtc = Date.UTC(
      range.start.getFullYear(),
      range.start.getMonth(),
      range.start.getDate()
    );
    periodTransactions.forEach((tx) => {
      if (!isAnalyticsFlowTransaction(tx)) return;
      const rawTs = (tx.timestamp || '').trim();
      let d: Date;
      if (/^\d{4}-\d{2}-\d{2}$/.test(rawTs)) {
        const [y, m, day] = rawTs.split('-').map(Number);
        d = new Date(y, m - 1, day, 12, 0, 0, 0);
      } else {
        d = new Date(rawTs);
      }
      const ms = d.getTime();
      if (isNaN(ms) || ms < startMs || ms > endMs) return;
      const txMidnightUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
      const dayIdx = Math.floor((txMidnightUtc - startMidnightUtc) / dayMs);
      const bucketIdx = Math.min(Math.max(0, Math.floor(dayIdx / 7)), buckets.length - 1);
      const amt = toBaseIdr(tx);
      if (tx.type === 'income') buckets[bucketIdx].income += amt;
      if (tx.type === 'expense') buckets[bucketIdx].expense += amt;
    });

    return buckets.map((b, i) => {
      const inc = roundCurrencyAmount(b.income, 'IDR');
      const exp = roundCurrencyAmount(b.expense, 'IDR');
      return {
        periodKey: `${selectedMonth}-w${i + 1}`,
        label: b.label,
        fullLabel: b.fullLabel,
        income: inc,
        expense: exp,
        net: roundCurrencyAmount(inc - exp, 'IDR'),
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedMonth, billingCycle, periodTransactions, safeRate]);

  const effectiveCashflowRange: 'weeks' | '6m' =
    selectedMonth === 'all' ? '6m' : cashflowRange;
  const activeTrendSeries =
    effectiveCashflowRange === 'weeks' ? weeklyTrendData : trendData;
  const trendScopeKey = `${activeCurrency}|${activeWalletId}|${selectedMonth}|${budgetMonthKey}|${effectiveCashflowRange}`;
  const inspectedTrendIndex = useMemo(() => {
    if (!inspectedTrend || inspectedTrend.scopeKey !== trendScopeKey) return -1;
    return activeTrendSeries.findIndex((pt) => pt.periodKey === inspectedTrend.periodKey);
  }, [inspectedTrend, trendScopeKey, activeTrendSeries]);
  const inspectedTrendPoint =
    inspectedTrendIndex >= 0 ? activeTrendSeries[inspectedTrendIndex] : null;
  const activeCashflow = inspectedTrendPoint
    ? {
        income: inspectedTrendPoint.income,
        expense: inspectedTrendPoint.expense,
        net: inspectedTrendPoint.net,
      }
    : flowTotals;
  const highlightedTrendIndex =
    inspectedTrendIndex >= 0
      ? inspectedTrendIndex
      : effectiveCashflowRange === '6m' && selectedMonth !== 'all'
        ? Math.max(0, activeTrendSeries.length - 1)
        : -1;

  const handleSelectTrendBar = (idx: number) => {
    const pt = activeTrendSeries[idx];
    if (!pt) return;
    if (inspectedTrendPoint && inspectedTrendPoint.periodKey === pt.periodKey) {
      setInspectedTrend(null);
    } else if (
      effectiveCashflowRange === '6m' &&
      selectedMonth !== 'all' &&
      idx === activeTrendSeries.length - 1
    ) {
      setInspectedTrend(null);
    } else {
      setInspectedTrend({ scopeKey: trendScopeKey, periodKey: pt.periodKey });
    }
  };

  // Donut breakdown helper for Expenses / Income sub-tabs
  const buildBreakdown = useMemo(() => {
    const build = (type: 'expense' | 'income'): CategoryBreakdownItem[] => {
      const map: Record<string, { amount: number; count: number }> = {};
      let total = 0;
      periodTransactions.forEach((tx) => {
        if (tx.type !== type || !isAnalyticsFlowTransaction(tx)) return;
        if (!map[tx.category]) {
          map[tx.category] = { amount: 0, count: 0 };
        }
        const amt = toBaseIdr(tx);
        map[tx.category].amount += amt;
        map[tx.category].count += 1;
        total += amt;
      });
      return Object.entries(map)
        .sort((a, b) => b[1].amount - a[1].amount)
        .map(([cat, data], index) => ({
          category: cat,
          amount: roundCurrencyAmount(data.amount, 'IDR'),
          count: data.count,
          percentage: total > 0 ? (data.amount / total) * 100 : 0,
          color: getDistinctCategoryColor(index),
        }));
    };
    return {
      expense: build('expense'),
      income: build('income'),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodTransactions, safeRate]);

  const activeBreakdown = subTab === 'income' ? buildBreakdown.income : buildBreakdown.expense;
  const activeBreakdownTotal = subTab === 'income' ? flowTotals.income : flowTotals.expense;
  const donutSlices = useMemo(
    () =>
      activeBreakdown.map((item) => ({
        label: item.category,
        value: item.amount,
        percentage: item.percentage,
        color: item.color,
      })),
    [activeBreakdown]
  );

  // Compact monthly budget spent (all accounts normalized to IDR for budgetMonthKey)
  const budgetSpent = useMemo(() => {
    if (activeWalletId !== 'all') return 0;
    let total = 0;
    allTransactions.forEach((tx) => {
      if (tx.type !== 'expense' || !isAnalyticsFlowTransaction(tx)) return;
      if (isTimestampInPeriod(tx.timestamp, budgetMonthKey, billingCycle)) {
        total += toBaseIdr(tx);
      }
    });
    return roundCurrencyAmount(total, 'IDR');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allTransactions, activeWalletId, budgetMonthKey, billingCycle, safeRate]);

  const budgetPct = monthlyBudget > 0 ? Math.min((budgetSpent / monthlyBudget) * 100, 100) : 0;
  const isOverBudget = monthlyBudget > 0 && budgetSpent > monthlyBudget;

  // Period stepper bounds
  const { minPeriodKey, maxPeriodKey } = useMemo(() => {
    let minKey = shiftPeriodKey(currentPeriodKey, -11);
    let maxKey = currentPeriodKey;
    allTransactions.forEach((tx) => {
      const k = getPeriodKeyForTimestamp(tx.timestamp, billingCycle);
      if (k && k < minKey) minKey = k;
      if (k && k > maxKey) maxKey = k;
    });
    return { minPeriodKey: minKey, maxPeriodKey: maxKey };
  }, [allTransactions, billingCycle, currentPeriodKey]);

  const isPrevDisabled = selectedMonth !== 'all' && selectedMonth <= minPeriodKey;
  const isNextDisabled = selectedMonth === 'all' || selectedMonth >= maxPeriodKey;
  const cycleRangeSubtitle = formatCycleRangeShort(selectedMonth, billingCycle);
  const periodTitle = selectedMonth === 'all' ? 'All Time' : formatMonthYear(selectedMonth);

  const handleSelectAccount = (walletId: string) => {
    if (walletId === activeWalletId) return;
    setFocusedCategory(null);
    setShowAllBreakdown(false);
    setInspectedTrend(null);
    onChangeWalletId(walletId);
    onChangePocketId('all');
  };

  // Synced with Home & Portfolio: uses resolveCardSkin + account-type icons, name-only rows
  const accountDropdownOptions = useMemo<AnchoredDropdownOption[]>(
    () => [
      {
        value: 'all',
        label: 'All Accounts',
        icon: <Layers size={13} color={Palette.primary} />,
        iconBg: Palette.surfaceSoft,
      },
      ...currencyWallets.map((w) => {
        const skin = resolveCardSkin(w);
        const iconBg = skin.gradient[0] || w.color || Palette.primary;
        const iconColor = skin.isDarkBackground ? Palette.white : skin.primaryText;
        return {
          value: w.id,
          label: w.name?.trim() || w.type,
          icon: renderAccountTypeIcon(w.type, 13, iconColor),
          iconBg,
        };
      }),
    ],
    [currencyWallets]
  );

  const handlePrevPeriod = () => {
    if (isPrevDisabled) return;
    AppHaptics.selection();
    setFocusedCategory(null);
    setShowAllBreakdown(false);
    setInspectedTrend(null);
    const target = selectedMonth === 'all' ? shiftPeriodKey(currentPeriodKey, -1) : getPrevMonthKey(selectedMonth);
    onSelectPeriod(target);
  };

  const handleNextPeriod = () => {
    if (isNextDisabled) return;
    AppHaptics.selection();
    setFocusedCategory(null);
    setShowAllBreakdown(false);
    setInspectedTrend(null);
    onSelectPeriod(getNextMonthKey(selectedMonth));
  };

  const trackerHeader = useMemo(() => {
    const focusedItem = focusedCategory
      ? activeBreakdown.find((item) => item.category === focusedCategory) || null
      : null;
    const visibleBreakdown = showAllBreakdown ? activeBreakdown : activeBreakdown.slice(0, 5);
    const hasMoreCategories = activeBreakdown.length > 5;
    const selectedLabel = selectedWallet
      ? selectedWallet.name?.trim() || selectedWallet.type
      : 'All Accounts';
    const selectedSkin = selectedWallet ? resolveCardSkin(selectedWallet) : null;
    const selectedBg = selectedSkin
      ? selectedSkin.gradient[0] || selectedWallet?.color || Palette.primary
      : Palette.white;
    const selectedFg = selectedSkin
      ? selectedSkin.isDarkBackground
        ? Palette.white
        : selectedSkin.primaryText
      : Palette.ink;
    const selectedBorder = selectedSkin
      ? selectedSkin.borderColor || selectedBg
      : Palette.hairline;
    const compactPeriodLabel =
      selectedMonth === 'all' ? 'All Time' : formatMonthShort(selectedMonth);
    const hasCustomBillingCycle = billingCycle.startDay > 1;

    const tabSpecs = [
      {
        key: 'cashflow' as const,
        label: 'Cashflow',
        Icon: ArrowLeftRight,
        activeColor: Palette.accentBlue,
      },
      {
        key: 'expense' as const,
        label: 'Expenses',
        Icon: ArrowUpRight,
        activeColor: Palette.error,
      },
      {
        key: 'income' as const,
        label: 'Income',
        Icon: ArrowDownLeft,
        activeColor: Palette.success,
      },
    ];

    const hasFlowActivity =
      activeCashflow.income > 0 || activeCashflow.expense > 0;
    const netColor =
      privacyMode || !hasFlowActivity
        ? Palette.muted
        : activeCashflow.net >= 0
          ? Palette.success
          : Palette.error;
    const NetIcon = activeCashflow.net >= 0 ? ArrowUpRight : ArrowDownLeft;

    return (
      <View style={styles.trackerHeaderWrap}>
        {/* Title */}
        <View style={styles.headerRow}>
          <Text style={styles.headerTitle}>Tracker</Text>
        </View>

        {/* Compact Single-Row Filter Pills (Account | Fixed-Width Period) */}
        <View style={[styles.filterPillRow, !hasCustomBillingCycle && styles.filterPillRowBottom]}>
          <View style={styles.accountPillWrap}>
            <AnchoredDropdown
              value={activeWalletId}
              options={accountDropdownOptions}
              onSelect={handleSelectAccount}
              accessibilityLabel={`Account filter: ${selectedLabel}. Tap to change`}
              triggerStyle={[
                styles.accountPill,
                selectedWallet && {
                  backgroundColor: selectedBg,
                  borderColor: selectedBorder,
                },
              ]}
              minMenuWidth={188}
              menuRadius={14}
              maxHeight={280}
              compact
              detached
              renderTriggerContent={(_selected, isOpen, chevronRotate) => (
                <>
                  {selectedWallet ? (
                    renderAccountTypeIcon(selectedWallet.type, 14, selectedFg)
                  ) : (
                    <Layers size={14} color={Palette.primary} />
                  )}
                  <Text
                    style={[
                      styles.accountPillText,
                      selectedWallet && { color: selectedFg },
                    ]}
                    numberOfLines={1}
                  >
                    {selectedLabel}
                  </Text>
                  <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                    <ChevronDown
                      size={15}
                      color={
                        selectedWallet
                          ? selectedFg
                          : isOpen
                            ? Palette.primary
                            : Palette.muted
                      }
                    />
                  </Animated.View>
                </>
              )}
            />
          </View>

          <View style={styles.periodPill}>
            <TouchableOpacity
              style={[styles.periodPillStep, isPrevDisabled && styles.stepperBtnDisabled]}
              onPress={handlePrevPeriod}
              disabled={isPrevDisabled}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 2 }}
              accessibilityRole="button"
              accessibilityLabel="Previous period"
              accessibilityState={{ disabled: isPrevDisabled }}
            >
              <ChevronLeft size={16} color={Palette.ink} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.periodPillCenter}
              onPress={() => {
                AppHaptics.light();
                onOpenMonthPicker();
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 2 }}
              accessibilityRole="button"
              accessibilityLabel={`Selected period ${periodTitle}. Tap to change`}
            >
              <Text style={styles.periodPillText} numberOfLines={1}>
                {compactPeriodLabel}
              </Text>
              <Calendar size={14} color={Palette.primary} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.periodPillStep, isNextDisabled && styles.stepperBtnDisabled]}
              onPress={handleNextPeriod}
              disabled={isNextDisabled}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 2, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Next period"
              accessibilityState={{ disabled: isNextDisabled }}
            >
              <ChevronRight size={16} color={Palette.ink} />
            </TouchableOpacity>
          </View>
        </View>

        {hasCustomBillingCycle ? (
          <View style={styles.cycleRangeRow}>
            <Text style={styles.cycleRangeCaption} numberOfLines={1}>
              {selectedMonth !== 'all' && cycleRangeSubtitle
                ? `Cycle: ${cycleRangeSubtitle}`
                : 'All periods'}
            </Text>
          </View>
        ) : null}

        {/* Main Tracker Card: Icon-Circle Tabs + Fixed-Stage Content */}
        <View style={styles.trackerCard}>
          <View style={styles.iconTabRow}>
            {tabSpecs.map(({ key, label, Icon, activeColor }) => {
              const active = subTab === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={styles.iconTabBtn}
                  onPress={() => handleSwitchSubTab(key)}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <View
                    style={[
                      styles.iconTabCircle,
                      active && { backgroundColor: activeColor },
                    ]}
                  >
                    <Icon
                      size={14}
                      color={active ? Palette.white : Palette.muted}
                      strokeWidth={active ? 2.4 : 2}
                    />
                  </View>
                  <Text
                    style={[
                      styles.iconTabLabel,
                      active && styles.iconTabLabelActive,
                    ]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    {label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={styles.trackerBodyStage}>
            {subTab === 'cashflow' ? (
              <View>
                {/* Minimal Fixed-Height Chart Range Bar */}
                <View style={styles.cfChartMetaRow}>
                  <Text style={styles.cfChartCaption} numberOfLines={1}>
                    {inspectedTrendPoint
                      ? inspectedTrendPoint.fullLabel
                      : effectiveCashflowRange === 'weeks'
                        ? 'Weekly activity'
                        : 'Last 6 periods'}
                  </Text>
                  {selectedMonth !== 'all' ? (
                    <View style={styles.rangeMiniToggle}>
                      {(['weeks', '6m'] as const).map((rangeKey, idx) => {
                        const active = effectiveCashflowRange === rangeKey;
                        return (
                          <React.Fragment key={rangeKey}>
                            {idx > 0 ? (
                              <Text style={styles.rangeMiniSep} accessibilityElementsHidden>
                                |
                              </Text>
                            ) : null}
                            <TouchableOpacity
                              style={styles.rangeMiniBtn}
                              onPress={() => {
                                if (effectiveCashflowRange === rangeKey) return;
                                AppHaptics.selection();
                                setInspectedTrend(null);
                                setCashflowRange(rangeKey);
                              }}
                              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                              activeOpacity={0.7}
                              accessibilityRole="button"
                              accessibilityState={{ selected: active }}
                            >
                              <Text
                                style={[
                                  styles.rangeMiniText,
                                  active && styles.rangeMiniTextActive,
                                ]}
                              >
                                {rangeKey === 'weeks' ? 'Weeks' : '6M'}
                              </Text>
                            </TouchableOpacity>
                          </React.Fragment>
                        );
                      })}
                    </View>
                  ) : null}
                </View>

                {/* Paired Bar Chart First (Expenses left = primary, Income right = teal) */}
                <TrendChart
                  data={activeTrendSeries}
                  currency="IDR"
                  privacyMode={privacyMode}
                  embedded
                  hideHeader
                  barOrder="exp-inc"
                  allowNoHighlight
                  emptyText={
                    effectiveCashflowRange === 'weeks'
                      ? 'No income or expenses in this period.'
                      : 'Record income or expenses across months to view trends.'
                  }
                  selectedIndex={highlightedTrendIndex}
                  onSelectIndex={handleSelectTrendBar}
                />

                {/* 2-Column Totals Below Chart (Colors Match Bars) */}
                <View style={styles.cfBottomSplit}>
                  <View style={styles.cfBottomCol}>
                    <Text
                      style={[styles.cfBottomAmount, { color: Palette.primary }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.68}
                    >
                      {formatCurrency(activeCashflow.expense, 'IDR', privacyMode)}
                    </Text>
                    <Text style={styles.cfBottomLabel}>Expenses</Text>
                  </View>

                  <View style={styles.cfBottomDivider} />

                  <View style={styles.cfBottomCol}>
                    <Text
                      style={[styles.cfBottomAmount, { color: Palette.accentTeal }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.68}
                    >
                      {formatCurrency(activeCashflow.income, 'IDR', privacyMode)}
                    </Text>
                    <Text style={styles.cfBottomLabel}>Income</Text>
                  </View>
                </View>

                {/* Compact Net Cashflow Line */}
                <View style={styles.cfNetFooter}>
                  <View style={styles.cfNetLeft}>
                    {!privacyMode && hasFlowActivity ? (
                      <View
                        style={[
                          styles.cfNetBadge,
                          {
                            backgroundColor:
                              activeCashflow.net >= 0
                                ? Palette.tintIncome
                                : Palette.tintExpense,
                          },
                        ]}
                      >
                        <NetIcon size={11} color={netColor} strokeWidth={2.5} />
                      </View>
                    ) : null}
                    <Text
                      style={[styles.cfNetText, { color: netColor }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      Net{' '}
                      {!privacyMode && hasFlowActivity
                        ? activeCashflow.net >= 0
                          ? '+'
                          : '-'
                        : ''}
                      {formatCurrency(
                        Math.abs(activeCashflow.net),
                        'IDR',
                        privacyMode
                      )}
                    </Text>
                  </View>
                  {inspectedTrendPoint ? (
                    <TouchableOpacity
                      onPress={() => {
                        AppHaptics.selection();
                        setInspectedTrend(null);
                      }}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel="Reset to full period"
                    >
                      <Text style={styles.cfResetLink}>Reset</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>
            ) : (
              <View>
                {activeBreakdown.length === 0 ? (
                  <View style={styles.emptyChartBox}>
                    <Text style={styles.emptyChartText}>
                      {subTab === 'income'
                        ? 'No income in this period.'
                        : 'No expenses in this period.'}
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.donutWrap}>
                      <DonutChart
                        data={donutSlices}
                        size={190}
                        strokeWidth={22}
                        privacyMode={privacyMode}
                        selectedLabel={focusedItem ? focusedItem.category : null}
                        onPressCenter={() => {
                          if (focusedCategory) {
                            AppHaptics.selection();
                            setFocusedCategory(null);
                          }
                        }}
                        centerTitle={
                          focusedItem
                            ? focusedItem.category
                            : subTab === 'income'
                              ? 'Income'
                              : 'Expenses'
                        }
                        centerValue={formatCurrency(
                          focusedItem ? focusedItem.amount : activeBreakdownTotal,
                          'IDR',
                          privacyMode
                        )}
                        centerSubtitle={
                          focusedItem
                            ? privacyMode
                              ? '••%'
                              : `${focusedItem.percentage.toFixed(1)}%`
                            : privacyMode
                              ? '•• categories'
                              : `${activeBreakdown.length} ${
                                  activeBreakdown.length === 1 ? 'category' : 'categories'
                                }`
                        }
                      />
                    </View>

                    <View style={styles.breakdownList}>
                      {visibleBreakdown.map((item, idx) => {
                        const isFocused = focusedItem?.category === item.category;
                        const isLast = idx === visibleBreakdown.length - 1;
                        return (
                          <TouchableOpacity
                            key={item.category}
                            style={[
                              styles.categoryRow,
                              !isLast && styles.categoryRowBorder,
                              isFocused && { backgroundColor: `${item.color}10` },
                              focusedItem && !isFocused && { opacity: 0.55 },
                            ]}
                            disabled={privacyMode}
                            onPress={() => {
                              AppHaptics.selection();
                              setFocusedCategory((prev) =>
                                prev === item.category ? null : item.category
                              );
                            }}
                            activeOpacity={0.78}
                          >
                            <View
                              style={[
                                styles.catIconBox,
                                { backgroundColor: `${item.color}18` },
                              ]}
                            >
                              <CategoryIcon
                                name={getCategoryIconName(
                                  item.category,
                                  subTab === 'income' ? 'income' : 'expense'
                                )}
                                size={16}
                                color={item.color}
                              />
                            </View>
                            <View style={styles.catTextCol}>
                              <Text style={styles.catName} numberOfLines={1}>
                                {item.category}
                              </Text>
                              <Text style={styles.catMeta}>
                                {privacyMode
                                  ? '•• tx'
                                  : `${item.count} tx · ${item.percentage.toFixed(1)}%`}
                              </Text>
                            </View>
                            <Text
                              style={styles.catAmount}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.75}
                            >
                              {formatCurrency(item.amount, 'IDR', privacyMode)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {hasMoreCategories ? (
                      <TouchableOpacity
                        style={styles.expandBtn}
                        onPress={() => {
                          AppHaptics.selection();
                          triggerSmoothLayout();
                          setShowAllBreakdown((prev) => !prev);
                        }}
                        activeOpacity={0.75}
                      >
                        <Text style={styles.expandBtnText}>
                          {showAllBreakdown
                            ? 'Show less'
                            : `Show all (${activeBreakdown.length})`}
                        </Text>
                        <AnimatedChevron
                          open={showAllBreakdown}
                          size={15}
                          color={Palette.primary}
                        />
                      </TouchableOpacity>
                    ) : null}
                  </>
                )}
              </View>
            )}
          </View>
        </View>

        {/* Consistent Context Card Slot: Monthly Budget (All Accounts) or Linked Account Card (Specific Account) */}
        {activeWalletId === 'all' ? (
          <TouchableOpacity
            style={styles.budgetCard}
            onPress={() => {
              AppHaptics.light();
              onOpenSetBudget();
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Manage monthly budget"
          >
            {monthlyBudget > 0 ? (
              <>
                <View style={styles.budgetTopRow}>
                  <View style={styles.budgetTitleRow}>
                    <View
                      style={[
                        styles.budgetIconCircle,
                        {
                          backgroundColor: isOverBudget
                            ? Palette.tintExpense
                            : Palette.tintIncome,
                        },
                      ]}
                    >
                      <Target
                        size={16}
                        color={isOverBudget ? Palette.error : Palette.accentTeal}
                      />
                    </View>
                    <View style={styles.budgetTitleTextCol}>
                      <Text style={styles.budgetTitle} numberOfLines={1}>
                        Budget
                      </Text>
                      <Text style={styles.budgetPeriodSub} numberOfLines={1}>
                        {formatMonthYear(budgetMonthKey)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.budgetEditPill}>
                    <Text style={styles.budgetEditLink}>Edit</Text>
                  </View>
                </View>
                <AnimatedProgressBar
                  percentage={privacyMode ? 0 : budgetPct}
                  fillColor={isOverBudget ? Palette.error : Palette.accentTeal}
                  trackColor={Palette.surfaceSoft}
                  height={6}
                  borderRadius={3}
                  style={{ marginTop: 12, marginBottom: 9 }}
                />
                <View style={styles.budgetBottomRow}>
                  <View style={styles.budgetAmountsRow}>
                    <Text
                      style={[styles.budgetValue, isOverBudget && { color: Palette.error }]}
                      numberOfLines={1}
                    >
                      {formatCurrency(budgetSpent, 'IDR', privacyMode)}
                    </Text>
                    <Text style={styles.budgetLimit} numberOfLines={1}>
                      / {formatCurrency(monthlyBudget, 'IDR', privacyMode)}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.budgetPctText,
                      { color: isOverBudget ? Palette.error : Palette.accentTeal },
                    ]}
                    numberOfLines={1}
                  >
                    {privacyMode ? '••%' : `${Math.round(budgetPct)}%`}
                  </Text>
                </View>
              </>
            ) : (
              <View style={styles.budgetEmptyRow}>
                <View style={styles.budgetTitleRow}>
                  <View
                    style={[
                      styles.budgetIconCircle,
                      { backgroundColor: Palette.surfaceSoft },
                    ]}
                  >
                    <Target size={16} color={Palette.primary} />
                  </View>
                  <View style={styles.budgetTitleTextCol}>
                    <Text style={styles.budgetTitle} numberOfLines={1}>
                      Set Monthly Budget
                    </Text>
                    <Text style={styles.budgetPeriodSub} numberOfLines={1}>
                      {formatMonthYear(budgetMonthKey)}
                    </Text>
                  </View>
                </View>
                <View style={styles.budgetAddCircle}>
                  <Plus size={15} color={Palette.primary} strokeWidth={2.5} />
                </View>
              </View>
            )}
          </TouchableOpacity>
        ) : selectedWallet ? (
          <TouchableOpacity
            style={styles.budgetCard}
            onPress={() => {
              if (!onOpenAccountDetail) return;
              AppHaptics.light();
              onOpenAccountDetail(selectedWallet);
            }}
            disabled={!onOpenAccountDetail}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel={`Open ${selectedLabel} account details`}
          >
            <View style={styles.budgetTopRow}>
              <View style={styles.budgetTitleRow}>
                <View
                  style={[
                    styles.budgetIconCircle,
                    { backgroundColor: selectedBg },
                  ]}
                >
                  {renderAccountTypeIcon(selectedWallet.type, 16, selectedFg)}
                </View>
                <View style={styles.budgetTitleTextCol}>
                  <Text style={styles.budgetTitle} numberOfLines={1}>
                    {selectedLabel}
                  </Text>
                  <Text style={styles.budgetPeriodSub} numberOfLines={1}>
                    {selectedWalletPocketsCount > 0
                      ? `${selectedWallet.type} · ${selectedWalletPocketsCount} ${
                          selectedWalletPocketsCount === 1 ? 'pocket' : 'pockets'
                        }`
                      : `${selectedWallet.type} · ${selectedWallet.currency}`}
                  </Text>
                </View>
              </View>
              {onOpenAccountDetail ? (
                <View style={styles.accountDetailPill}>
                  <Text style={styles.budgetEditLink}>Details</Text>
                  <ChevronRight size={13} color={Palette.primary} strokeWidth={2.4} />
                </View>
              ) : null}
            </View>
            <View style={styles.accountBalanceFooter}>
              <Text style={styles.accountBalanceCaption}>Current Balance</Text>
              <Text
                style={styles.accountBalanceValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
              >
                {formatCurrency(selectedWallet.balance, selectedWallet.currency, privacyMode)}
              </Text>
            </View>
          </TouchableOpacity>
        ) : null}
      </View>
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeCurrency,
    currencyWallets,
    activeWalletId,
    selectedWallet,
    selectedWalletPocketsCount,
    billingCycle.startDay,
    isPrevDisabled,
    isNextDisabled,
    periodTitle,
    selectedMonth,
    cycleRangeSubtitle,
    subTab,
    effectiveCashflowRange,
    flowTotals,
    activeCashflow,
    inspectedTrendPoint,
    highlightedTrendIndex,
    activeTrendSeries,
    activeBreakdown,
    activeBreakdownTotal,
    donutSlices,
    focusedCategory,
    showAllBreakdown,
    privacyMode,
    monthlyBudget,
    budgetSpent,
    budgetPct,
    isOverBudget,
    budgetMonthKey,
    getCategoryIconName,
    onOpenMonthPicker,
    onOpenSetBudget,
    onOpenAccountDetail,
  ]);

  return (
    <>
      <HistoryTab
        transactions={transactions}
        allTransactions={allTransactions}
        activeCurrency={activeCurrency}
        privacyMode={privacyMode}
        searchQuery={searchQuery}
        historyFilter={historyFilter}
        historyCategory={historyCategory}
        historyMonth={historyMonth}
        historyLentFilter={historyLentFilter}
        historyWalletId={historyWalletId}
        historyPocketId={historyPocketId}
        historyPaymentMethod={historyPaymentMethod}
        historyDateFrom={historyDateFrom}
        historyDateTo={historyDateTo}
        wallets={wallets}
        pockets={pockets}
        filterWallets={filterWallets}
        filterPockets={filterPockets}
        billingCycle={billingCycle}
        availablePaymentMethods={availablePaymentMethods}
        outstandingLentCount={outstandingLentCount}
        outstandingLentTotal={outstandingLentTotal}
        availableCategories={availableCategories}
        availableExpenseCategories={availableExpenseCategories}
        availableIncomeCategories={availableIncomeCategories}
        availableMonths={availableMonths}
        onChangeSearch={onChangeSearch}
        onClearSearch={onClearSearch}
        onChangeFilter={onChangeFilter}
        onChangeCategory={onChangeCategory}
        onChangeMonth={onChangeMonth}
        onChangeLentFilter={onChangeLentFilter}
        onChangeWalletId={onChangeWalletId}
        onChangePocketId={onChangePocketId}
        onChangePaymentMethod={onChangePaymentMethod}
        onChangeDateFrom={onChangeDateFrom}
        onChangeDateTo={onChangeDateTo}
        onOpenMonthPicker={onOpenMonthPicker}
        onResetAllFilters={onResetAllFilters}
        onOpenManualModal={onOpenManualModal}
        onSelectionModeChange={onSelectionModeChange}
        onSelectTransaction={onSelectTransaction}
        onDeleteTransactionsBatch={onDeleteTransactionsBatch}
        onBatchRenameMerchant={onBatchRenameMerchant}
        getCategoryIconName={getCategoryIconName}
        topHeader={trackerHeader}
      />
    </>
  );
});

TrackerTab.displayName = 'TrackerTab';

const styles = StyleSheet.create({
  trackerHeaderWrap: {
    marginBottom: 8,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerTitle: {
    ...Typography.editorialTitle,
    fontSize: 24,
    color: Palette.ink,
  },
  filterPillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  filterPillRowBottom: {
    marginBottom: 12,
  },
  accountPillWrap: {
    flex: 1,
    minWidth: 0,
  },
  accountPill: {
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: Palette.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 13,
  },
  accountPillText: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    minWidth: 0,
    includeFontPadding: false,
  },
  periodPill: {
    width: 148,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 4,
    flexShrink: 0,
  },
  periodPillStep: {
    width: 26,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperBtnDisabled: {
    opacity: 0.3,
  },
  periodPillCenter: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 2,
  },
  periodPillText: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '700',
    color: Palette.ink,
    includeFontPadding: false,
  },
  cycleRangeRow: {
    height: 20,
    justifyContent: 'center',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  cycleRangeCaption: {
    ...Typography.caption,
    fontSize: 11,
    lineHeight: 15,
    color: Palette.muted,
  },
  trackerCard: {
    backgroundColor: Palette.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 16,
    marginBottom: 12,
  },
  trackerBodyStage: {
    minHeight: 282,
  },
  iconTabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  iconTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 2,
  },
  iconTabCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconTabLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.muted,
    flexShrink: 1,
  },
  iconTabLabelActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  cfChartMetaRow: {
    height: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 2,
    paddingHorizontal: 2,
  },
  cfChartCaption: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '600',
    color: Palette.muted,
    flex: 1,
  },
  rangeMiniToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  rangeMiniBtn: {
    paddingVertical: 2,
    paddingHorizontal: 1,
  },
  rangeMiniSep: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.mutedSoft,
    opacity: 0.45,
    includeFontPadding: false,
  },
  rangeMiniText: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '500',
    color: Palette.mutedSoft,
    includeFontPadding: false,
  },
  rangeMiniTextActive: {
    color: Palette.accentBlue,
    fontWeight: '700',
  },
  cfBottomSplit: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairlineSoft,
  },
  cfBottomCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  cfBottomDivider: {
    width: StyleSheet.hairlineWidth,
    height: 32,
    backgroundColor: Palette.hairline,
    marginHorizontal: 14,
  },
  cfBottomAmount: {
    ...Typography.mono,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '700',
  },
  cfBottomLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 2,
  },
  cfNetFooter: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairlineSoft,
  },
  cfNetLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    minWidth: 0,
  },
  cfNetBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cfNetText: {
    ...Typography.mono,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  cfResetLink: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: Palette.primary,
  },
  emptyChartBox: {
    height: 282,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyChartText: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
  },
  donutWrap: {
    height: 204,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakdownList: {
    marginTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 4,
  },
  categoryRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairlineSoft,
  },
  catIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catTextCol: {
    flex: 1,
    minWidth: 0,
  },
  catName: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  catMeta: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  catAmount: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.ink,
    maxWidth: '40%',
  },
  expandBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingTop: 10,
  },
  expandBtnText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.primary,
  },
  budgetCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 16,
  },
  budgetTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  budgetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    minWidth: 0,
  },
  budgetIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  budgetTitleTextCol: {
    flex: 1,
    minWidth: 0,
  },
  budgetTitle: {
    ...Typography.body,
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '700',
    color: Palette.ink,
  },
  budgetPeriodSub: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 15,
    color: Palette.muted,
    marginTop: 1,
  },
  budgetEditPill: {
    backgroundColor: Palette.surfaceSoft,
    paddingHorizontal: 12,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  budgetEditLink: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '700',
    color: Palette.primary,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  budgetBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  budgetAmountsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  budgetValue: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.ink,
  },
  budgetLimit: {
    ...Typography.mono,
    fontSize: 11.5,
    color: Palette.muted,
    flexShrink: 1,
  },
  budgetPctText: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '700',
    flexShrink: 0,
  },
  budgetEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  budgetAddCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  accountDetailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: Palette.surfaceSoft,
    paddingLeft: 11,
    paddingRight: 8,
    height: 28,
    borderRadius: 14,
    flexShrink: 0,
  },
  accountBalanceFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairlineSoft,
  },
  accountBalanceCaption: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '500',
    color: Palette.muted,
  },
  accountBalanceValue: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    textAlign: 'right',
    flexShrink: 1,
  },
});
