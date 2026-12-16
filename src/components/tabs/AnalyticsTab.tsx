import React, { useState, useMemo, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import {
  ChevronLeft,
  ChevronRight,
  Receipt,
  TrendingUp,
  TrendingDown,
  Calendar,
  Target,
  Plus,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import {
  Transaction,
  TransactionType,
  CurrencyType,
  CategoryBudgetsMap,
  BillingCycleConfig,
} from '../../types';
import {
  formatCurrency,
  formatMonthYear,
  formatMonthShort,
  getDateStrFromTimestamp,
  getPrevMonthKey,
  getNextMonthKey,
  roundCurrencyAmount,
} from '../../utils/formatters';
import {
  DEFAULT_BILLING_CYCLE,
  getCurrentPeriodKey,
  getPeriodKeyForTimestamp,
  isTimestampInPeriod,
  formatCycleRangeShort,
  shiftPeriodKey,
} from '../../utils/billingCycle';
import {
  isAnalyticsFlowTransaction,
  getPeriodProgressInfo,
  computeSafetyRunway,
  computeMomComparison,
  computeBudgetPacing,
  buildGroupedDonutSlices,
  CategoryBreakdownItem,
} from '../../utils/analytics';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { AppHaptics } from '../../utils/haptics';
import { CategoryIcon } from '../CategoryIcon';
import { DonutChart } from '../DonutChart';
import { TrendChart, TrendPoint } from '../TrendChart';
import { AnimatedProgressBar } from '../MotionPrimitives';

// High-contrast, WCAG AA separated category colors (ordered so adjacent donut slices never look similar)
const DISTINCT_CATEGORY_PALETTE = [
  '#1D4ED8', // Cobalt Blue
  '#B91C1C', // Crimson Red
  '#047857', // Deep Emerald
  '#B45309', // Deep Amber
  '#6D28D9', // Deep Purple
  '#0E7490', // Deep Cyan
  '#C2410C', // Burnt Orange
  '#3F6212', // Moss Green
  '#0F766E', // Deep Teal
  '#A21CAF', // Deep Orchid
  '#78350F', // Espresso Brown
  '#334155', // Charcoal Slate
  '#1E3A8A', // Dark Navy
  '#15803D', // Forest Green
  '#92400E', // Dark Ochre
  '#1E293B', // Graphite Slate
];

const hslToHex = (h: number, s: number, l: number): string => {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) =>
    Math.round(255 * (light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
};

const getDistinctCategoryColor = (index: number): string => {
  if (index < DISTINCT_CATEGORY_PALETTE.length) {
    return DISTINCT_CATEGORY_PALETTE[index];
  }
  const hue = Math.round(((index - DISTINCT_CATEGORY_PALETTE.length + 1) * 137.508 + 25) % 360);
  const lightness = index % 2 === 0 ? 34 : 40;
  return hslToHex(hue, 72, lightness);
};

interface AnalyticsTabProps {
  transactions: Transaction[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  totalBalance: number;
  selectedMonth: string;
  budgetMonthKey: string;
  monthlyBudget?: number;
  categoryBudgets?: CategoryBudgetsMap;
  billingCycle?: BillingCycleConfig;
  onSelectMonth: (month: string) => void;
  onOpenMonthPicker: () => void;
  onOpenCategoryManager: (type?: TransactionType) => void;
  onOpenSetBudget: () => void;
  onCurrencyChange?: (currency: CurrencyType) => void;
  getCategoryIconName: (category: string, type?: TransactionType) => string;
}

export const AnalyticsTab = React.memo<AnalyticsTabProps>(({
  transactions,
  activeCurrency,
  privacyMode,
  totalBalance,
  selectedMonth,
  budgetMonthKey,
  monthlyBudget = 0,
  categoryBudgets = {},
  billingCycle = DEFAULT_BILLING_CYCLE,
  onSelectMonth,
  onOpenMonthPicker,
  onOpenCategoryManager,
  onOpenSetBudget,
  onCurrencyChange,
  getCategoryIconName,
}) => {
  const [analyticsType, setAnalyticsType] = useState<TransactionType>('expense');
  const [selectedBreakdownCategory, setSelectedBreakdownCategory] = useState<string | null>(null);
  const [showAllBreakdown, setShowAllBreakdown] = useState<boolean>(false);

  // Reset donut slice focus & expansion whenever switching currency or period
  useEffect(() => {
    setSelectedBreakdownCategory(null);
    setShowAllBreakdown(false);
  }, [activeCurrency, selectedMonth]);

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

  // Filter transactions matching active currency
  const currencyTransactions = useMemo(
    () => transactions.filter((tx) => tx.currency === activeCurrency),
    [transactions, activeCurrency]
  );

  // Filter transactions for the selected period or all time
  const periodTransactions = useMemo(() => {
    if (selectedMonth === 'all') return currencyTransactions;
    return currencyTransactions.filter((tx) =>
      isTimestampInPeriod(tx.timestamp, selectedMonth, billingCycle)
    );
  }, [currencyTransactions, selectedMonth, billingCycle]);

  // Period progress (for daily average & pacing)
  const selectedPeriodProgress = useMemo(() => {
    if (selectedMonth === 'all') return null;
    return getPeriodProgressInfo(selectedMonth, billingCycle, nowDate);
  }, [selectedMonth, billingCycle, nowDate]);

  // Level 1: Core Cash Flow, Health, Runway (rolling 3-mo baseline), & Daily Average
  const summary = useMemo(() => {
    let rawIncome = 0;
    let rawExpense = 0;
    const categoryExpenseMap: Record<string, number> = {};
    const activeExpenseDays = new Set<string>();

    periodTransactions.forEach((tx) => {
      if (!isAnalyticsFlowTransaction(tx)) return;
      if (tx.type === 'income') rawIncome += tx.amount;
      if (tx.type === 'expense') {
        rawExpense += tx.amount;
        categoryExpenseMap[tx.category] = (categoryExpenseMap[tx.category] || 0) + tx.amount;
        const dayKey = getDateStrFromTimestamp(tx.timestamp);
        if (dayKey) activeExpenseDays.add(dayKey);
      }
    });

    const income = roundCurrencyAmount(rawIncome, activeCurrency);
    const expense = roundCurrencyAmount(rawExpense, activeCurrency);
    const net = roundCurrencyAmount(income - expense, activeCurrency);
    const hasData = income > 0 || expense > 0;

    // Savings Rate = Net / Income (50/30/20 benchmark >= 20%)
    const hasUnfundedSpend = income <= 0 && expense > 0;
    let savingsRate: number | null = null;
    if (income > 0) {
      savingsRate = (net / income) * 100;
    } else if (expense > 0) {
      savingsRate = -100;
    }

    // Safety Runway using rolling 3-month baseline for current cycle (no day 1-5 distortion)
    const runway = computeSafetyRunway({
      currencyTransactions,
      selectedMonth,
      currentPeriodKey,
      periodExpense: expense,
      totalBalance,
      billingCycle,
      currency: activeCurrency,
    });

    // Daily Average Spend (replaces mathematically redundant Burn Rate)
    const roundDaily = (v: number) =>
      activeCurrency === 'USD' ? Math.round(v * 100) / 100 : Math.round(v);
    let dailyAvgSpend = 0;
    let dailyAvgSubtitle = 'No spending yet';
    if (expense > 0) {
      if (selectedMonth === 'all') {
        const activeDays = Math.max(1, activeExpenseDays.size);
        dailyAvgSpend = roundDaily(expense / activeDays);
        dailyAvgSubtitle = `Across ${activeDays} active ${activeDays === 1 ? 'day' : 'days'}`;
      } else if (selectedPeriodProgress) {
        if (selectedPeriodProgress.status === 'current') {
          const days = Math.max(1, selectedPeriodProgress.elapsedDays);
          dailyAvgSpend = roundDaily(expense / days);
          dailyAvgSubtitle = `Day ${days} of ${selectedPeriodProgress.totalDays}`;
        } else if (selectedPeriodProgress.status === 'past') {
          dailyAvgSpend = roundDaily(expense / selectedPeriodProgress.totalDays);
          dailyAvgSubtitle = `${selectedPeriodProgress.totalDays}-day cycle`;
        } else {
          dailyAvgSpend = roundDaily(expense / selectedPeriodProgress.totalDays);
          dailyAvgSubtitle = 'Planned cycle';
        }
      }
    }

    // Top expense category (for crisp 1-line insight)
    let topCategory = '';
    let topAmount = 0;
    Object.entries(categoryExpenseMap).forEach(([cat, amt]) => {
      if (amt > topAmount) {
        topAmount = amt;
        topCategory = cat;
      }
    });

    // Concise human-sounding Health Verdict + 1-line Insight
    let statusLabel = 'No Activity';
    let statusColor: string = Palette.muted;
    let statusBg: string = Palette.surfaceSoft;
    let insight = 'Record income or expenses in this period to see your summary.';

    const maskedPct = (val: number) => (privacyMode ? '••%' : `${val.toFixed(1)}%`);

    if (!hasData) {
      statusLabel = 'No Activity';
    } else if (privacyMode) {
      statusLabel = 'Private';
      statusColor = Palette.muted;
      statusBg = Palette.surfaceSoft;
      insight = 'Cash flow details hidden in privacy mode.';
    } else if (net < 0) {
      statusLabel = 'Deficit';
      statusColor = Palette.error;
      statusBg = '#FDF0ED';
      insight = hasUnfundedSpend
        ? `No income recorded yet. Spent ${formatCurrency(expense, activeCurrency, privacyMode)} so far.`
        : `Spending exceeded income by ${formatCurrency(Math.abs(net), activeCurrency, privacyMode)}.${
            topCategory ? ` Largest outflow: ${topCategory}.` : ''
          }`;
    } else if (savingsRate !== null && savingsRate < 10) {
      statusLabel = 'Fragile';
      statusColor = Palette.accentAmber;
      statusBg = '#FFFBEB';
      insight = `Slim ${maskedPct(savingsRate)} savings rate.${
        topCategory ? ` ${topCategory} is your biggest expense.` : ' Aim for 20% to build a cushion.'
      }`;
    } else if (savingsRate !== null && savingsRate < 20) {
      statusLabel = 'Stable';
      statusColor = Palette.accentTeal;
      statusBg = '#EBF7F4';
      insight = `Saving ${maskedPct(savingsRate)} of income. Push toward 20% to strengthen your buffer.`;
    } else {
      statusLabel = 'Healthy';
      statusColor = Palette.success;
      statusBg = '#EAF8ED';
      insight =
        savingsRate !== null
          ? `Saving ${maskedPct(savingsRate)} of income, above the 20% benchmark.`
          : 'Positive cash flow in this period.';
    }

    return {
      income,
      expense,
      net,
      hasData,
      hasUnfundedSpend,
      savingsRate,
      runway,
      dailyAvgSpend,
      dailyAvgSubtitle,
      statusLabel,
      statusColor,
      statusBg,
      insight,
    };
  }, [
    periodTransactions,
    currencyTransactions,
    selectedMonth,
    currentPeriodKey,
    totalBalance,
    billingCycle,
    activeCurrency,
    selectedPeriodProgress,
    privacyMode,
  ]);

  // Apple-to-apple MoM comparison (MTD vs same point last month for current period)
  const momStats = useMemo(
    () =>
      computeMomComparison({
        currencyTransactions,
        selectedMonth,
        currentPeriodKey,
        currentIncome: summary.income,
        currentExpense: summary.expense,
        billingCycle,
        currency: activeCurrency,
        now: nowDate,
      }),
    [
      currencyTransactions,
      selectedMonth,
      currentPeriodKey,
      summary.income,
      summary.expense,
      billingCycle,
      activeCurrency,
      nowDate,
    ]
  );

  // Level 2: Monthly Budget & Real-Time Pacing Velocity
  const { budgetSpent, budgetSpentByCategory } = useMemo(() => {
    let total = 0;
    const byCat: Record<string, number> = {};
    currencyTransactions.forEach((tx) => {
      if (tx.type !== 'expense' || !isAnalyticsFlowTransaction(tx)) return;
      if (isTimestampInPeriod(tx.timestamp, budgetMonthKey, billingCycle)) {
        total += tx.amount;
        const catKey = (tx.category || 'Others').trim();
        byCat[catKey] = (byCat[catKey] || 0) + tx.amount;
      }
    });
    const roundedByCat: Record<string, number> = {};
    Object.entries(byCat).forEach(([k, v]) => {
      roundedByCat[k] = roundCurrencyAmount(v, activeCurrency);
    });
    return {
      budgetSpent: roundCurrencyAmount(total, activeCurrency),
      budgetSpentByCategory: roundedByCat,
    };
  }, [currencyTransactions, budgetMonthKey, billingCycle, activeCurrency]);

  const budgetPacing = useMemo(
    () =>
      computeBudgetPacing({
        monthlyBudget,
        budgetSpent,
        budgetMonthKey,
        billingCycle,
        currency: activeCurrency,
        now: nowDate,
      }),
    [monthlyBudget, budgetSpent, budgetMonthKey, billingCycle, activeCurrency, nowDate]
  );

  const categoryBudgetRows = useMemo(() => {
    const entries = Object.entries(categoryBudgets || {}).filter(([, limit]) => Number(limit) > 0);
    return entries
      .map(([catName, rawLimit]) => {
        const limit = roundCurrencyAmount(Number(rawLimit) || 0, activeCurrency);
        const spent = roundCurrencyAmount(
          Object.entries(budgetSpentByCategory).reduce(
            (acc, [k, v]) => (k.toLowerCase() === catName.toLowerCase() ? acc + v : acc),
            0
          ),
          activeCurrency
        );
        const remaining = roundCurrencyAmount(limit - spent, activeCurrency);
        const pct = limit > 0 ? (spent / limit) * 100 : 0;
        return { category: catName, limit, spent, pct, remaining };
      })
      .sort((a, b) => b.pct - a.pct);
  }, [categoryBudgets, budgetSpentByCategory, activeCurrency]);

  const unbudgetedSpent = useMemo(() => {
    if (categoryBudgetRows.length === 0) return 0;
    const budgetedSet = new Set(categoryBudgetRows.map((r) => r.category.toLowerCase()));
    return roundCurrencyAmount(
      Object.entries(budgetSpentByCategory).reduce(
        (acc, [k, v]) => (budgetedSet.has(k.toLowerCase()) ? acc : acc + v),
        0
      ),
      activeCurrency
    );
  }, [categoryBudgetRows, budgetSpentByCategory, activeCurrency]);

  const budgetStatusLabel = budgetPacing?.statusLabel || 'On track';
  const budgetColor = privacyMode
    ? Palette.muted
    : budgetPacing?.statusKind === 'over'
      ? Palette.error
      : budgetPacing?.statusKind === 'fast'
        ? Palette.accentAmber
        : budgetPacing?.statusKind === 'upcoming'
          ? Palette.muted
          : Palette.success;
  const budgetBadgeBg = privacyMode
    ? Palette.surfaceSoft
    : budgetPacing?.statusKind === 'over'
      ? '#FDF0ED'
      : budgetPacing?.statusKind === 'fast'
        ? '#FFFBEB'
        : budgetPacing?.statusKind === 'upcoming'
          ? Palette.surfaceSoft
          : '#EBF7F4';

  // Level 3: Category Breakdown (Donut capped at Top 4 + Others; full expandable list below)
  const categoryBreakdown = useMemo<CategoryBreakdownItem[]>(() => {
    const map: Record<string, { amount: number; count: number }> = {};
    let total = 0;

    periodTransactions
      .filter((tx) => tx.type === analyticsType && isAnalyticsFlowTransaction(tx))
      .forEach((tx) => {
        if (!map[tx.category]) {
          map[tx.category] = { amount: 0, count: 0 };
        }
        map[tx.category].amount += tx.amount;
        map[tx.category].count += 1;
        total += tx.amount;
      });

    return Object.entries(map)
      .sort((a, b) => b[1].amount - a[1].amount)
      .map(([cat, data], index) => ({
        category: cat,
        amount: roundCurrencyAmount(data.amount, activeCurrency),
        count: data.count,
        percentage: total > 0 ? (data.amount / total) * 100 : 0,
        color: getDistinctCategoryColor(index),
      }));
  }, [periodTransactions, analyticsType, activeCurrency]);

  const totalBreakdownAmount = useMemo(
    () =>
      roundCurrencyAmount(
        categoryBreakdown.reduce((sum, item) => sum + item.amount, 0),
        activeCurrency
      ),
    [categoryBreakdown, activeCurrency]
  );

  const groupedDonut = useMemo(
    () => buildGroupedDonutSlices(categoryBreakdown, 4),
    [categoryBreakdown]
  );

  // Level 3: 6-Month Cash Flow Trend Data
  const trendData = useMemo<TrendPoint[]>(() => {
    const keys: string[] = [];
    for (let i = 5; i >= 0; i -= 1) {
      keys.push(shiftPeriodKey(budgetMonthKey, -i));
    }
    return keys.map((key) => {
      let inc = 0;
      let exp = 0;
      currencyTransactions.forEach((tx) => {
        if (!isAnalyticsFlowTransaction(tx)) return;
        if (isTimestampInPeriod(tx.timestamp, key, billingCycle)) {
          if (tx.type === 'income') inc += tx.amount;
          if (tx.type === 'expense') exp += tx.amount;
        }
      });
      const roundedInc = roundCurrencyAmount(inc, activeCurrency);
      const roundedExp = roundCurrencyAmount(exp, activeCurrency);
      const shortLbl = formatMonthShort(key).split(' ')[0] || key;
      const rangeSuffix = formatCycleRangeShort(key, billingCycle);
      return {
        periodKey: key,
        label: shortLbl,
        fullLabel: rangeSuffix ? `${formatMonthYear(key)} (${rangeSuffix})` : formatMonthYear(key),
        income: roundedInc,
        expense: roundedExp,
        net: roundCurrencyAmount(roundedInc - roundedExp, activeCurrency),
      };
    });
  }, [currencyTransactions, budgetMonthKey, billingCycle, activeCurrency]);

  // Period stepper navigation
  const { minPeriodKey, maxPeriodKey } = useMemo(() => {
    let minKey = shiftPeriodKey(currentPeriodKey, -11);
    let maxKey = currentPeriodKey;
    transactions.forEach((tx) => {
      const k = getPeriodKeyForTimestamp(tx.timestamp, billingCycle);
      if (k && k < minKey) minKey = k;
      if (k && k > maxKey) maxKey = k;
    });
    return { minPeriodKey: minKey, maxPeriodKey: maxKey };
  }, [transactions, billingCycle, currentPeriodKey]);

  const isPrevDisabled = selectedMonth !== 'all' && selectedMonth <= minPeriodKey;
  const isNextDisabled = selectedMonth === 'all' || selectedMonth >= maxPeriodKey;
  const cycleRangeSubtitle = formatCycleRangeShort(selectedMonth, billingCycle);
  const periodTitle = selectedMonth === 'all' ? 'All Time' : formatMonthYear(selectedMonth);

  const handlePrevMonth = () => {
    if (isPrevDisabled) return;
    AppHaptics.selection();
    if (selectedMonth === 'all') {
      onSelectMonth(shiftPeriodKey(currentPeriodKey, -1));
      return;
    }
    onSelectMonth(getPrevMonthKey(selectedMonth));
  };

  const handleNextMonth = () => {
    if (isNextDisabled) return;
    AppHaptics.selection();
    onSelectMonth(getNextMonthKey(selectedMonth));
  };

  const runwayDisplay = privacyMode
    ? '••••'
    : summary.runway.runwayMonths === null
      ? summary.runway.baselineMonthlyBurn > 0 && totalBalance <= 0
        ? 'No cash buffer'
        : 'No active burn'
      : summary.runway.runwayMonths > 12
        ? '> 12 months'
        : `${summary.runway.runwayMonths.toFixed(1)} months`;

  const runwayColor =
    privacyMode || summary.runway.runwayMonths === null
      ? Palette.ink
      : summary.runway.runwayMonths >= 3
        ? Palette.success
        : Palette.accentAmber;

  const savingsDisplay = privacyMode
    ? '••••'
    : summary.savingsRate === null
      ? '—'
      : summary.hasUnfundedSpend
        ? 'No income'
        : `${summary.savingsRate >= 0 ? '+' : ''}${summary.savingsRate.toFixed(1)}%`;

  const savingsColor =
    privacyMode || summary.savingsRate === null
      ? Palette.ink
      : summary.savingsRate >= 20
        ? Palette.success
        : summary.savingsRate >= 0
          ? Palette.accentAmber
          : Palette.error;

  return (
    <View style={styles.container}>
      {/* Page Title & Currency Toggle */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Analytics</Text>
        {onCurrencyChange ? (
          <View style={styles.currencyToggle}>
            {(['IDR', 'USD'] as const).map((curr) => {
              const active = activeCurrency === curr;
              return (
                <TouchableOpacity
                  key={curr}
                  style={[styles.currencyBtn, active && styles.currencyBtnActive]}
                  onPress={() => {
                    AppHaptics.selection();
                    onCurrencyChange(curr);
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.currencyBtnText, active && styles.currencyBtnTextActive]}>
                    {curr}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        ) : (
          <View style={styles.currencyBadge}>
            <Text style={styles.currencyBadgeText}>{activeCurrency}</Text>
          </View>
        )}
      </View>

      {/* Period Navigator */}
      <View style={styles.periodBar}>
        <TouchableOpacity
          style={[styles.stepperBtn, isPrevDisabled && styles.stepperBtnDisabled]}
          onPress={handlePrevMonth}
          activeOpacity={0.7}
          disabled={isPrevDisabled}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          accessibilityState={{ disabled: isPrevDisabled }}
        >
          <ChevronLeft size={18} color={Palette.ink} />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.periodCenterBtn}
          onPress={() => {
            AppHaptics.light();
            onOpenMonthPicker();
          }}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`Selected period ${periodTitle}. Tap to change`}
        >
          <View style={styles.periodCenterRow}>
            <Calendar size={15} color={Palette.primary} />
            <Text style={styles.periodTitleText} numberOfLines={1}>
              {periodTitle}
            </Text>
          </View>
          <Text style={styles.periodSubtitleText} numberOfLines={1}>
            {selectedMonth === 'all'
              ? 'All-time flow · Tap to change'
              : cycleRangeSubtitle
                ? `${cycleRangeSubtitle} · Payday cycle`
                : 'Tap to change period'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.stepperBtn, isNextDisabled && styles.stepperBtnDisabled]}
          onPress={handleNextMonth}
          activeOpacity={0.7}
          disabled={isNextDisabled}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Next month"
          accessibilityState={{ disabled: isNextDisabled }}
        >
          <ChevronRight size={18} color={Palette.ink} />
        </TouchableOpacity>
      </View>

      {/* ================================================================= */}
      {/* LEVEL 1: MACRO CASH FLOW & HEALTH (Unified, Zero Duplication)     */}
      {/* ================================================================= */}
      <View style={styles.card}>
        <View style={styles.heroTopRow}>
          <Text style={styles.heroOverline}>Net Cash Flow</Text>
          <View style={[styles.statusPill, { backgroundColor: summary.statusBg }]}>
            <View style={[styles.statusDot, { backgroundColor: summary.statusColor }]} />
            <Text style={[styles.statusPillText, { color: summary.statusColor }]}>
              {summary.statusLabel}
            </Text>
          </View>
        </View>

        <Text
          style={[
            styles.heroNetAmount,
            {
              color:
                privacyMode || !summary.hasData
                  ? Palette.ink
                  : summary.net >= 0
                    ? Palette.success
                    : Palette.error,
            },
          ]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.62}
        >
          {!privacyMode && summary.hasData ? (summary.net >= 0 ? '+ ' : '- ') : ''}
          {formatCurrency(Math.abs(summary.net), activeCurrency, privacyMode)}
        </Text>

        <View style={styles.balanceSubRow}>
          <Text style={styles.balanceSubLabel}>Total balance</Text>
          <Text
            style={styles.balanceSubValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.7}
          >
            {formatCurrency(totalBalance, activeCurrency, privacyMode)}
          </Text>
        </View>

        {/* Inflow / Outflow Comparison */}
        <View style={styles.flowDivider} />

        <View style={styles.flowPairRow}>
          <View style={styles.flowCol}>
            <Text style={styles.flowLabel}>Inflow</Text>
            <Text
              style={[styles.flowAmount, { color: Palette.success }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.65}
            >
              {formatCurrency(summary.income, activeCurrency, privacyMode)}
            </Text>
          </View>
          <View style={[styles.flowCol, { alignItems: 'flex-end' }]}>
            <Text style={styles.flowLabel}>Outflow</Text>
            <Text
              style={[styles.flowAmount, { color: Palette.error }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.65}
            >
              {formatCurrency(summary.expense, activeCurrency, privacyMode)}
            </Text>
          </View>
        </View>

        <View style={styles.flowTrack}>
          {privacyMode || (summary.income === 0 && summary.expense === 0) ? (
            <View style={{ flex: 1, backgroundColor: Palette.hairline }} />
          ) : (
            <>
              {summary.income > 0 ? (
                <View
                  style={[
                    styles.flowSegment,
                    { flex: summary.income, backgroundColor: Palette.success },
                  ]}
                />
              ) : null}
              {summary.expense > 0 ? (
                <View
                  style={[
                    styles.flowSegment,
                    { flex: summary.expense, backgroundColor: Palette.error },
                  ]}
                />
              ) : null}
            </>
          )}
        </View>

        {/* Apple-to-apple MoM comparison */}
        {momStats ? (
          <View style={styles.momSection}>
            <Text style={styles.momTitle}>{momStats.comparisonTitle}</Text>
            <View style={styles.momList}>
              {[
                {
                  key: 'income',
                  label: 'Income',
                  pct: momStats.incomeDeltaPct,
                  prev: momStats.prevIncome,
                  goodWhenUp: true,
                },
                {
                  key: 'expense',
                  label: 'Spending',
                  pct: momStats.expenseDeltaPct,
                  prev: momStats.prevExpense,
                  goodWhenUp: false,
                },
              ].map((item, idx) => {
                const pct = item.pct;
                const isGood = pct !== null && pct !== 0 && (pct > 0) === item.goodWhenUp;
                const isFlat = pct === null || pct === 0;
                const tone = isFlat ? Palette.muted : isGood ? Palette.success : Palette.error;
                const Icon = pct !== null && pct < 0 ? TrendingDown : TrendingUp;
                return (
                  <View
                    key={item.key}
                    style={[styles.momRow, idx > 0 && styles.momRowBorder]}
                  >
                    <View style={styles.momRowLeft}>
                      <Text style={styles.momRowLabel}>{item.label}</Text>
                      <Text style={styles.momRowPrev}>
                        Prev {formatCurrency(item.prev, activeCurrency, privacyMode)}
                      </Text>
                    </View>
                    <View style={styles.momDeltaWrap}>
                      {!isFlat && !privacyMode ? (
                        <Icon size={14} color={tone} style={{ marginRight: 4 }} />
                      ) : null}
                      <Text style={[styles.momDeltaText, { color: privacyMode ? Palette.muted : tone }]}>
                        {privacyMode
                          ? '••••'
                          : pct === null
                            ? '—'
                            : `${pct > 0 ? '+' : ''}${pct}%`}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Concise 1-line Insight (no generic AI wall of text) */}
        <View style={styles.insightBox}>
          <Text style={styles.insightText}>{summary.insight}</Text>
        </View>
      </View>

      {/* Key Metrics — Spacious Full-Width Rows (Zero Truncation, Zero Duplication) */}
      <View style={[styles.listCard, { marginTop: 12 }]}>
        <View style={[styles.metricRow, styles.rowBorder]}>
          <View style={styles.metricTextCol}>
            <Text style={styles.metricTitle}>Savings Rate</Text>
            <Text style={styles.metricSubtitle}>
              {privacyMode
                ? 'Target 20% or higher'
                : summary.hasUnfundedSpend
                  ? 'No income recorded in period'
                  : 'Target 20% or higher'}
            </Text>
          </View>
          <Text
            style={[styles.metricValue, { color: savingsColor }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {savingsDisplay}
          </Text>
        </View>

        <View style={[styles.metricRow, styles.rowBorder]}>
          <View style={styles.metricTextCol}>
            <Text style={styles.metricTitle}>Safety Runway</Text>
            <Text style={styles.metricSubtitle}>
              {summary.runway.basisLabel} · Target 3–6 months
            </Text>
          </View>
          <Text
            style={[styles.metricValue, { color: runwayColor }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {runwayDisplay}
          </Text>
        </View>

        <View style={styles.metricRow}>
          <View style={styles.metricTextCol}>
            <Text style={styles.metricTitle}>Daily Average Spend</Text>
            <Text style={styles.metricSubtitle}>{summary.dailyAvgSubtitle}</Text>
          </View>
          <Text
            style={styles.metricValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {privacyMode
              ? '••••'
              : summary.expense > 0
                ? formatCurrency(summary.dailyAvgSpend, activeCurrency, privacyMode)
                : '—'}
          </Text>
        </View>
      </View>

      {/* ================================================================= */}
      {/* LEVEL 2: MONTHLY BUDGET & REAL-TIME PACING                        */}
      {/* ================================================================= */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionHeaderTitle}>Monthly Budget</Text>
        <TouchableOpacity
          onPress={() => {
            AppHaptics.light();
            onOpenSetBudget();
          }}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel={monthlyBudget > 0 ? 'Manage monthly budget' : 'Set monthly budget'}
        >
          <Text style={styles.sectionActionLink}>
            {monthlyBudget > 0 ? 'Edit' : '+ Set'}
          </Text>
        </TouchableOpacity>
      </View>

      {selectedMonth !== budgetMonthKey ? (
        <Text style={styles.sectionHelperNote}>
          Budget tracks one month at a time · Showing {formatMonthYear(budgetMonthKey)}
        </Text>
      ) : null}

      <View style={styles.card}>
        {budgetPacing ? (
          <>
            <View style={styles.budgetHeaderRow}>
              <Text style={styles.budgetMonthTitle}>
                {formatMonthYear(budgetMonthKey)}
              </Text>
              <View style={[styles.statusPill, { backgroundColor: budgetBadgeBg }]}>
                <View style={[styles.statusDot, { backgroundColor: budgetColor }]} />
                <Text style={[styles.statusPillText, { color: budgetColor }]}>
                  {privacyMode ? 'Hidden' : `${budgetPacing.budgetPct.toFixed(0)}% · ${budgetStatusLabel}`}
                </Text>
              </View>
            </View>

            {/* Spent vs Limit */}
            <View style={styles.flowPairRow}>
              <View style={styles.flowCol}>
                <Text style={styles.flowLabel}>Spent</Text>
                <Text
                  style={styles.budgetBigAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.68}
                >
                  {formatCurrency(budgetSpent, activeCurrency, privacyMode)}
                </Text>
              </View>
              <View style={[styles.flowCol, { alignItems: 'flex-end' }]}>
                <Text style={styles.flowLabel}>Limit</Text>
                <Text
                  style={styles.budgetBigAmount}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.68}
                >
                  {formatCurrency(monthlyBudget, activeCurrency, privacyMode)}
                </Text>
              </View>
            </View>

            {/* Bullet-Graph Budget Progress Bar with Today Marker */}
            <View style={styles.bulletBarWrap}>
              <AnimatedProgressBar
                percentage={privacyMode ? 0 : budgetPacing.budgetPct}
                fillColor={budgetColor}
                trackColor={Palette.surfaceSoft}
                height={10}
                borderRadius={5}
              />
              {budgetPacing.todayMarkerPct !== null && !privacyMode ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.todayMarker,
                    { left: `${budgetPacing.todayMarkerPct}%` },
                  ]}
                />
              ) : null}
            </View>

            {budgetPacing.todayMarkerPct !== null ? (
              <Text style={styles.pacingCaption}>
                Day {budgetPacing.elapsedDays} of {budgetPacing.totalDays}
                {budgetPacing.daysRemaining > 0
                  ? ` · ${budgetPacing.daysRemaining} ${
                      budgetPacing.daysRemaining === 1 ? 'day' : 'days'
                    } left`
                  : ''}
              </Text>
            ) : null}

            {/* Clean Full-Width Budget Summary Rows (Zero Cramped Bento Boxes) */}
            <View style={styles.budgetSummaryList}>
              <View style={[styles.budgetSummaryRow, styles.rowBorder]}>
                <Text style={styles.budgetSummaryLabel}>
                  {privacyMode
                    ? 'Budget balance'
                    : budgetPacing.remaining >= 0
                      ? 'Remaining'
                      : 'Over limit by'}
                </Text>
                <Text
                  style={[
                    styles.budgetSummaryValue,
                    {
                      color: privacyMode
                        ? Palette.ink
                        : budgetPacing.remaining >= 0
                          ? Palette.success
                          : Palette.error,
                    },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatCurrency(Math.abs(budgetPacing.remaining), activeCurrency, privacyMode)}
                </Text>
              </View>
              <View style={styles.budgetSummaryRow}>
                <Text style={styles.budgetSummaryLabel}>{budgetPacing.dailyMetricLabel}</Text>
                <Text
                  style={styles.budgetSummaryValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >
                  {formatCurrency(budgetPacing.dailyMetricValue, activeCurrency, privacyMode)}
                </Text>
              </View>
            </View>

            {/* Category Budgets — Clean Grouped Rows (Not Nested Boxes) */}
            {categoryBudgetRows.length > 0 ? (
              <View style={styles.catBudgetSection}>
                <Text style={styles.subSectionLabel}>
                  By Category ({categoryBudgetRows.length})
                </Text>

                <View style={styles.catBudgetList}>
                  {categoryBudgetRows.map((row, idx) => {
                    const isLast = idx === categoryBudgetRows.length - 1 && unbudgetedSpent <= 0;
                    const rowColor = privacyMode
                      ? Palette.muted
                      : row.remaining < 0
                        ? Palette.error
                        : row.pct >= 80
                          ? Palette.accentAmber
                          : Palette.success;

                    return (
                      <View
                        key={row.category}
                        style={[styles.catBudgetRow, !isLast && styles.rowBorder]}
                      >
                        <View style={styles.catBudgetTopLine}>
                          <View style={styles.catBudgetIdentity}>
                            <View
                              style={[
                                styles.catMiniIcon,
                                { backgroundColor: `${rowColor}18` },
                              ]}
                            >
                              <CategoryIcon
                                name={getCategoryIconName(row.category, 'expense')}
                                size={14}
                                color={rowColor}
                              />
                            </View>
                            <Text style={styles.catBudgetName}>{row.category}</Text>
                          </View>
                          <View
                            style={[styles.pctChip, { backgroundColor: `${rowColor}16` }]}
                          >
                            <Text style={[styles.pctChipText, { color: rowColor }]}>
                              {privacyMode ? '••%' : `${row.pct.toFixed(0)}%`}
                            </Text>
                          </View>
                        </View>

                        <AnimatedProgressBar
                          percentage={privacyMode ? 0 : row.pct}
                          fillColor={rowColor}
                          trackColor={Palette.surfaceSoft}
                          height={6}
                          borderRadius={3}
                          style={{ marginVertical: 10 }}
                        />

                        <View style={styles.catBudgetAmountsRow}>
                          <Text
                            style={styles.catBudgetSpentLimit}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.72}
                          >
                            {formatCurrency(row.spent, activeCurrency, privacyMode)}
                            <Text style={styles.catBudgetLimitMuted}>
                              {' / '}
                              {formatCurrency(row.limit, activeCurrency, privacyMode)}
                            </Text>
                          </Text>
                          <Text
                            style={[
                              styles.catBudgetRemText,
                              {
                                color: privacyMode
                                  ? Palette.muted
                                  : row.remaining >= 0
                                    ? Palette.success
                                    : Palette.error,
                              },
                            ]}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.72}
                          >
                            {privacyMode
                              ? '••••'
                              : row.remaining >= 0
                                ? `${formatCurrency(row.remaining, activeCurrency, privacyMode)} left`
                                : `${formatCurrency(Math.abs(row.remaining), activeCurrency, privacyMode)} over`}
                          </Text>
                        </View>
                      </View>
                    );
                  })}

                  {unbudgetedSpent > 0 ? (
                    <View style={styles.unbudgetedRow}>
                      <View style={styles.catBudgetIdentity}>
                        <View
                          style={[
                            styles.catMiniIcon,
                            { backgroundColor: Palette.surfaceSoft },
                          ]}
                        >
                          <CategoryIcon name="CircleEllipsis" size={14} color={Palette.muted} />
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.catBudgetName}>Unbudgeted</Text>
                          <Text style={styles.unbudgetedSub}>Spending without a category limit</Text>
                        </View>
                      </View>
                      <Text
                        style={styles.unbudgetedAmount}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.72}
                      >
                        {formatCurrency(unbudgetedSpent, activeCurrency, privacyMode)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </View>
            ) : null}
          </>
        ) : (
          <View style={styles.emptyBudgetBox}>
            <View style={styles.emptyBudgetIconCircle}>
              <Target size={20} color={Palette.primary} />
            </View>
            <Text style={styles.emptyBudgetTitle}>
              No budget for {formatMonthYear(budgetMonthKey)}
            </Text>
            <Text style={styles.emptyBudgetDesc}>
              Set a monthly limit to track spending pace and daily safe spend.
            </Text>
            <TouchableOpacity
              style={styles.setBudgetBtn}
              onPress={() => {
                AppHaptics.light();
                onOpenSetBudget();
              }}
              activeOpacity={0.85}
            >
              <Plus size={15} color={Palette.white} style={{ marginRight: 6 }} />
              <Text style={styles.setBudgetBtnText}>Set Monthly Budget</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* ================================================================= */}
      {/* LEVEL 3: CATEGORY BREAKDOWN (Top 4 + Others Donut & Full List)    */}
      {/* ================================================================= */}
      <View style={styles.sectionHeaderRow}>
        <Text style={styles.sectionHeaderTitle}>Category Breakdown</Text>
        <TouchableOpacity
          onPress={() => {
            AppHaptics.light();
            onOpenCategoryManager(analyticsType);
          }}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Manage categories"
        >
          <Text style={styles.sectionActionLink}>Manage</Text>
        </TouchableOpacity>
      </View>

      {/* Expenses | Income Switcher */}
      <View style={styles.switcher}>
        <TouchableOpacity
          style={[styles.switchBtn, analyticsType === 'expense' && styles.switchBtnActiveExpense]}
          onPress={() => {
            AppHaptics.selection();
            setAnalyticsType('expense');
            setSelectedBreakdownCategory(null);
            setShowAllBreakdown(false);
          }}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.switchBtnText,
              analyticsType === 'expense' && styles.switchBtnTextActive,
            ]}
          >
            Expenses
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.switchBtn, analyticsType === 'income' && styles.switchBtnActiveIncome]}
          onPress={() => {
            AppHaptics.selection();
            setAnalyticsType('income');
            setSelectedBreakdownCategory(null);
            setShowAllBreakdown(false);
          }}
          activeOpacity={0.8}
        >
          <Text
            style={[
              styles.switchBtnText,
              analyticsType === 'income' && styles.switchBtnTextActive,
            ]}
          >
            Income
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        {categoryBreakdown.length > 0 ? (
          (() => {
            const visibleItems = showAllBreakdown
              ? categoryBreakdown
              : categoryBreakdown.slice(0, 5);
            const focusedItem = selectedBreakdownCategory
              ? categoryBreakdown.find((it) => it.category === selectedBreakdownCategory) || null
              : null;
            const donutSelectedLabel = focusedItem
              ? groupedDonut.othersCategories.has(focusedItem.category)
                ? groupedDonut.othersLabel
                : focusedItem.category
              : null;

            return (
              <>
                <View style={styles.donutWrap}>
                  <DonutChart
                    data={groupedDonut.slices}
                    size={200}
                    strokeWidth={22}
                    privacyMode={privacyMode}
                    selectedLabel={donutSelectedLabel}
                    onPressCenter={
                      focusedItem
                        ? () => {
                            AppHaptics.selection();
                            setSelectedBreakdownCategory(null);
                          }
                        : undefined
                    }
                    centerTitle={
                      focusedItem
                        ? focusedItem.category
                        : `Total ${analyticsType === 'expense' ? 'Expenses' : 'Income'}`
                    }
                    centerValue={formatCurrency(
                      focusedItem ? focusedItem.amount : totalBreakdownAmount,
                      activeCurrency,
                      privacyMode
                    )}
                    centerSubtitle={
                      focusedItem
                        ? privacyMode
                          ? '••% of total'
                          : `${focusedItem.percentage.toFixed(1)}% of total`
                        : `${categoryBreakdown.length} ${
                            categoryBreakdown.length === 1 ? 'category' : 'categories'
                          }`
                    }
                  />
                  <Text style={styles.donutHint}>
                    {focusedItem
                      ? 'Tap center or row again to reset'
                      : groupedDonut.othersCategories.size > 0
                        ? 'Top 4 shown on ring · Tap a row to focus'
                        : 'Tap a category to focus'}
                  </Text>
                </View>

                <View style={styles.breakdownList}>
                  {visibleItems.map((item, idx) => {
                    const isFocused = focusedItem?.category === item.category;
                    const isLast = idx === visibleItems.length - 1;
                    return (
                      <TouchableOpacity
                        key={item.category}
                        style={[
                          styles.breakdownRow,
                          !isLast && styles.rowBorder,
                          isFocused && { backgroundColor: `${item.color}10` },
                          focusedItem && !isFocused && { opacity: 0.58 },
                        ]}
                        onPress={() => {
                          AppHaptics.selection();
                          setSelectedBreakdownCategory((prev) =>
                            prev === item.category ? null : item.category
                          );
                        }}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityLabel={`${item.category}, ${item.count} transactions`}
                        accessibilityState={{ selected: isFocused }}
                      >
                        <View
                          style={[
                            styles.categoryIconBox,
                            { backgroundColor: `${item.color}18` },
                          ]}
                        >
                          <CategoryIcon
                            name={getCategoryIconName(item.category, analyticsType)}
                            size={17}
                            color={item.color}
                          />
                        </View>

                        <View style={styles.categoryBody}>
                          <View style={styles.categoryTopLine}>
                            <Text style={styles.categoryName}>{item.category}</Text>
                            <Text
                              style={styles.categoryAmount}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.72}
                            >
                              {formatCurrency(item.amount, activeCurrency, privacyMode)}
                            </Text>
                          </View>

                          <View style={styles.categoryTrack}>
                            {!privacyMode ? (
                              <View
                                style={[
                                  styles.categoryFill,
                                  {
                                    width: `${Math.max(Math.min(item.percentage, 100), 3)}%`,
                                    backgroundColor: item.color,
                                  },
                                ]}
                              />
                            ) : null}
                          </View>

                          <View style={styles.categoryMetaRow}>
                            <Text style={styles.categoryTxCount}>
                              {item.count} {item.count === 1 ? 'transaction' : 'transactions'}
                            </Text>
                            <View
                              style={[styles.sharePill, { backgroundColor: `${item.color}16` }]}
                            >
                              <View
                                style={[styles.shareDot, { backgroundColor: item.color }]}
                              />
                              <Text style={[styles.sharePillText, { color: item.color }]}>
                                {privacyMode ? '••%' : `${item.percentage.toFixed(1)}%`}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {categoryBreakdown.length > 5 ? (
                  <TouchableOpacity
                    style={styles.expandBtn}
                    onPress={() => {
                      AppHaptics.selection();
                      setShowAllBreakdown((prev) => {
                        const next = !prev;
                        if (!next && selectedBreakdownCategory) {
                          const stillVisible = categoryBreakdown
                            .slice(0, 5)
                            .some((it) => it.category === selectedBreakdownCategory);
                          if (!stillVisible) {
                            setSelectedBreakdownCategory(null);
                          }
                        }
                        return next;
                      });
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={
                      showAllBreakdown
                        ? 'Show top 5 categories'
                        : `Show all ${categoryBreakdown.length} categories`
                    }
                  >
                    <Text style={styles.expandBtnText}>
                      {showAllBreakdown
                        ? 'Show top 5 categories'
                        : `Show all ${categoryBreakdown.length} categories`}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </>
            );
          })()
        ) : (
          <View style={styles.emptyCard}>
            <Receipt size={26} color={Palette.muted} />
            <Text style={styles.emptyTitle}>
              No {analyticsType === 'expense' ? 'expenses' : 'income'} in {periodTitle}
            </Text>
            <Text style={styles.emptyDesc}>
              Transactions recorded in {activeCurrency} will appear here.
            </Text>
          </View>
        )}
      </View>

      {/* ================================================================= */}
      {/* LEVEL 3: 6-MONTH HISTORICAL TREND                                 */}
      {/* ================================================================= */}
      <View style={styles.trendSectionWrap}>
        <TrendChart
          data={trendData}
          currency={activeCurrency}
          privacyMode={privacyMode}
          subtitle={
            budgetMonthKey === currentPeriodKey
              ? 'Last 6 months'
              : `6 months ending ${formatMonthShort(budgetMonthKey)}`
          }
        />
      </View>
    </View>
  );
});

AnalyticsTab.displayName = 'AnalyticsTab';

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: {
    ...Typography.editorialTitle,
    fontSize: 22,
    color: Palette.ink,
  },
  currencyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 11,
    padding: 3,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  currencyBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    minHeight: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyBtnActive: {
    backgroundColor: Palette.white,
  },
  currencyBtnText: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 14,
    fontWeight: '600',
    color: Palette.muted,
    includeFontPadding: false,
  },
  currencyBtnTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  currencyBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  currencyBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.ink,
  },

  // Period Navigator
  periodBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.white,
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 12,
    minHeight: 60,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  stepperBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepperBtnDisabled: {
    opacity: 0.35,
  },
  periodCenterBtn: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  periodCenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  periodTitleText: {
    ...Typography.heading,
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: Palette.ink,
  },
  periodSubtitleText: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    color: Palette.muted,
    marginTop: 2,
    textAlign: 'center',
  },

  // Shared Cards & Section Headers (8dp grid, 24px macro whitespace)
  card: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    paddingHorizontal: 18,
    paddingVertical: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  listCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 26,
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  sectionHeaderTitle: {
    ...Typography.subheading,
    fontSize: 15.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  sectionActionLink: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  sectionHelperNote: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.muted,
    marginTop: -6,
    marginBottom: 10,
    paddingHorizontal: 2,
  },

  // Level 1: Hero Cash Flow & Health
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  heroOverline: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    flexShrink: 0,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    marginRight: 6,
  },
  statusPillText: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '700',
  },
  heroNetAmount: {
    ...Typography.mono,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700',
    marginBottom: 10,
  },
  balanceSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  balanceSubLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
  },
  balanceSubValue: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  flowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginVertical: 16,
  },
  flowPairRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 14,
    marginBottom: 10,
  },
  flowCol: {
    flex: 1,
    minWidth: 0,
  },
  flowLabel: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginBottom: 4,
  },
  flowAmount: {
    ...Typography.mono,
    fontSize: 14.5,
    fontWeight: '700',
  },
  flowTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: Palette.surfaceSoft,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  flowSegment: {
    height: '100%',
  },

  // MoM Section (full-width rows, zero clipping)
  momSection: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  momTitle: {
    ...Typography.label,
    fontSize: 10.5,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  momList: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    overflow: 'hidden',
  },
  momRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 12,
  },
  momRowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  momRowLeft: {
    flex: 1,
    minWidth: 0,
  },
  momRowLabel: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  momRowPrev: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
  momDeltaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
  },
  momDeltaText: {
    ...Typography.mono,
    fontSize: 14.5,
    fontWeight: '700',
  },

  // Insight Bar
  insightBox: {
    marginTop: 16,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  insightText: {
    ...Typography.body,
    fontSize: 13,
    lineHeight: 19,
    color: Palette.ink,
  },

  // Key Metrics List Card
  metricRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  metricTextCol: {
    flex: 1,
    minWidth: 0,
  },
  metricTitle: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  metricSubtitle: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.muted,
    marginTop: 2,
  },
  metricValue: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
    maxWidth: '50%',
    textAlign: 'right',
    flexShrink: 0,
  },

  // Level 2: Budget & Bullet-Graph Pacing
  budgetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  budgetMonthTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
  },
  budgetBigAmount: {
    ...Typography.mono,
    fontSize: 17,
    fontWeight: '700',
    color: Palette.ink,
  },
  bulletBarWrap: {
    position: 'relative',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 8,
  },
  todayMarker: {
    position: 'absolute',
    width: 2.5,
    height: 16,
    borderRadius: 1.5,
    backgroundColor: Palette.ink,
    marginLeft: -1.25,
  },
  pacingCaption: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginBottom: 14,
  },
  budgetSummaryList: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 4,
  },
  budgetSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  budgetSummaryLabel: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  budgetSummaryValue: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  catBudgetSection: {
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  subSectionLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  catBudgetList: {
    marginTop: 2,
  },
  catBudgetRow: {
    paddingVertical: 14,
  },
  catBudgetTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  catBudgetIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  catMiniIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    flexShrink: 0,
  },
  catBudgetName: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
  },
  pctChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    flexShrink: 0,
  },
  pctChipText: {
    ...Typography.code,
    fontSize: 11,
    fontWeight: '700',
  },
  catBudgetAmountsRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: 4,
    columnGap: 10,
  },
  catBudgetSpentLimit: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
    flexShrink: 1,
  },
  catBudgetLimitMuted: {
    color: Palette.muted,
    fontWeight: '400',
  },
  catBudgetRemText: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'right',
    flexShrink: 0,
  },
  unbudgetedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 14,
  },
  unbudgetedSub: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
  unbudgetedAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.muted,
    maxWidth: '42%',
    textAlign: 'right',
    flexShrink: 0,
  },
  emptyBudgetBox: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  emptyBudgetIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FDF0ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyBudgetTitle: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyBudgetDesc: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
    paddingHorizontal: 10,
  },
  setBudgetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 12,
    minHeight: 44,
    paddingVertical: 11,
    paddingHorizontal: 18,
  },
  setBudgetBtnText: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.white,
  },

  // Level 3: Category Breakdown
  switcher: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 3,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  switchBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 9,
  },
  switchBtnActiveExpense: {
    backgroundColor: Palette.primary,
  },
  switchBtnActiveIncome: {
    backgroundColor: Palette.accentTeal,
  },
  switchBtnText: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.muted,
  },
  switchBtnTextActive: {
    color: Palette.white,
  },
  donutWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 8,
    paddingBottom: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  donutHint: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.muted,
    marginTop: 12,
    textAlign: 'center',
  },
  breakdownList: {
    marginTop: 4,
  },
  breakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  categoryIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  categoryBody: {
    flex: 1,
    minWidth: 0,
  },
  categoryTopLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 8,
  },
  categoryName: {
    ...Typography.body,
    fontSize: 14.5,
    lineHeight: 19,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
  },
  categoryAmount: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    maxWidth: '46%',
    textAlign: 'right',
    flexShrink: 0,
  },
  categoryTrack: {
    height: 5,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 8,
  },
  categoryFill: {
    height: '100%',
    borderRadius: 3,
  },
  categoryMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  categoryTxCount: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },
  sharePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    flexShrink: 0,
  },
  shareDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  sharePillText: {
    ...Typography.code,
    fontSize: 11,
    fontWeight: '700',
  },
  expandBtn: {
    marginTop: 12,
    minHeight: 44,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  expandBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 24,
    paddingHorizontal: 16,
  },
  emptyTitle: {
    ...Typography.subheading,
    fontSize: 15,
    color: Palette.ink,
    marginTop: 10,
    textAlign: 'center',
  },
  emptyDesc: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 18,
    color: Palette.muted,
    marginTop: 4,
    textAlign: 'center',
  },
  trendSectionWrap: {
    marginTop: 24,
  },
});
