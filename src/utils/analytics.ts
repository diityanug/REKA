import {
  Transaction,
  CurrencyType,
  BillingCycleConfig,
  isReservedTransferCategory,
} from '../types';
import { roundCurrencyAmount } from './formatters';
import {
  getBillingCycleRange,
  getPeriodKeyForTimestamp,
  getRemainingDaysInPeriod,
  isTimestampInPeriod,
  shiftPeriodKey,
} from './billingCycle';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isAnalyticsFlowTransaction(
  tx: Pick<Transaction, 'category' | 'transferPairId'>
): boolean {
  return !tx.transferPairId && !isReservedTransferCategory(tx.category);
}

function parseTimestampLocal(timestamp: string): Date | null {
  if (!timestamp) return null;
  const trimmed = timestamp.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31) return null;
    const local = new Date(y, m - 1, d, 12, 0, 0, 0);
    if (
      isNaN(local.getTime()) ||
      local.getFullYear() !== y ||
      local.getMonth() !== m - 1 ||
      local.getDate() !== d
    ) {
      return null;
    }
    return local;
  }
  const dt = new Date(trimmed);
  return isNaN(dt.getTime()) ? null : dt;
}

export interface PeriodProgressInfo {
  elapsedDays: number;
  totalDays: number;
  elapsedPct: number;
  remainingDays: number;
  status: 'past' | 'current' | 'future';
}

export function getPeriodProgressInfo(
  periodKey: string,
  billingCycle: BillingCycleConfig,
  now: Date = new Date()
): PeriodProgressInfo {
  const range = getBillingCycleRange(periodKey, billingCycle);
  const totalDays = Math.max(1, range.totalDays);

  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0).getTime();
  const startMid = new Date(
    range.start.getFullYear(),
    range.start.getMonth(),
    range.start.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const endMid = new Date(
    range.end.getFullYear(),
    range.end.getMonth(),
    range.end.getDate(),
    0,
    0,
    0,
    0
  ).getTime();

  if (todayMid < startMid) {
    return {
      elapsedDays: 0,
      totalDays,
      elapsedPct: 0,
      remainingDays: totalDays,
      status: 'future',
    };
  }
  if (todayMid > endMid) {
    return {
      elapsedDays: totalDays,
      totalDays,
      elapsedPct: 100,
      remainingDays: 0,
      status: 'past',
    };
  }

  const elapsedDays = Math.min(
    totalDays,
    Math.max(1, Math.round((todayMid - startMid) / MS_PER_DAY) + 1)
  );
  const remainingDays = getRemainingDaysInPeriod(periodKey, billingCycle, now);

  return {
    elapsedDays,
    totalDays,
    elapsedPct: (elapsedDays / totalDays) * 100,
    remainingDays,
    status: 'current',
  };
}

export interface RunwayResult {
  runwayMonths: number | null;
  baselineMonthlyBurn: number;
  basisLabel: string;
}

/**
 * Computes Safety Runway using a stable monthly burn baseline:
 * - Current in-progress period: rolling average of up to the last 3 completed periods with expenses
 *   (prevents early-month day 1-5 distortion where tiny MTD spend creates fake "> 12 Months" runway).
 * - Past completed period: that period's realized expense.
 * - All Time: average monthly expense across active expense periods.
 */
export function computeSafetyRunway(params: {
  currencyTransactions: Transaction[];
  selectedMonth: string;
  currentPeriodKey: string;
  periodExpense: number;
  totalBalance: number;
  billingCycle: BillingCycleConfig;
  currency: CurrencyType;
}): RunwayResult {
  const {
    currencyTransactions,
    selectedMonth,
    currentPeriodKey,
    periodExpense,
    totalBalance,
    billingCycle,
    currency,
  } = params;

  const expenseByPeriod = new Map<string, number>();
  currencyTransactions.forEach((tx) => {
    if (tx.type !== 'expense' || !isAnalyticsFlowTransaction(tx)) return;
    const pKey = getPeriodKeyForTimestamp(tx.timestamp, billingCycle);
    if (!pKey) return;
    expenseByPeriod.set(pKey, (expenseByPeriod.get(pKey) || 0) + tx.amount);
  });

  let baseline = 0;
  let basisLabel = 'Current month';

  if (selectedMonth === 'all') {
    const activeCount = expenseByPeriod.size;
    baseline = activeCount > 0 ? periodExpense / activeCount : 0;
    basisLabel = activeCount > 1 ? `${activeCount}-mo average` : 'All-time burn';
  } else if (selectedMonth >= currentPeriodKey) {
    // Use rolling average of up to 3 most recent completed periods before currentPeriodKey
    const lookbackKeys = [
      shiftPeriodKey(currentPeriodKey, -1),
      shiftPeriodKey(currentPeriodKey, -2),
      shiftPeriodKey(currentPeriodKey, -3),
    ];
    const completedExpenses = lookbackKeys
      .map((k) => roundCurrencyAmount(expenseByPeriod.get(k) || 0, currency))
      .filter((amt) => amt > 0);

    if (completedExpenses.length > 0) {
      const sum = completedExpenses.reduce((acc, v) => acc + v, 0);
      baseline = sum / completedExpenses.length;
      basisLabel =
        completedExpenses.length === 1
          ? 'Last month burn'
          : `${completedExpenses.length}-mo avg burn`;
    } else {
      baseline = periodExpense;
      basisLabel = selectedMonth === currentPeriodKey ? 'Current month' : 'Selected period';
    }
  } else {
    baseline = periodExpense;
    basisLabel = 'Selected period';
  }

  const roundedBaseline = roundCurrencyAmount(baseline, currency);
  const runwayMonths =
    roundedBaseline > 0 && totalBalance > 0 ? totalBalance / roundedBaseline : null;

  return {
    runwayMonths,
    baselineMonthlyBurn: roundedBaseline,
    basisLabel,
  };
}

export interface MomComparisonResult {
  prevIncome: number;
  prevExpense: number;
  incomeDeltaPct: number | null;
  expenseDeltaPct: number | null;
  isSamePointComparison: boolean;
  comparisonTitle: string;
}

/**
 * Computes apple-to-apple Month-over-Month comparison:
 * - Current in-progress period: compares Day 1..elapsedDays of current cycle vs Day 1..elapsedDays of previous cycle.
 * - Completed past period: compares full period vs full previous period.
 */
export function computeMomComparison(params: {
  currencyTransactions: Transaction[];
  selectedMonth: string;
  currentPeriodKey: string;
  currentIncome: number;
  currentExpense: number;
  billingCycle: BillingCycleConfig;
  currency: CurrencyType;
  now?: Date;
}): MomComparisonResult | null {
  const {
    currencyTransactions,
    selectedMonth,
    currentPeriodKey,
    currentIncome,
    currentExpense,
    billingCycle,
    currency,
    now = new Date(),
  } = params;

  if (selectedMonth === 'all') return null;
  if (currentIncome <= 0 && currentExpense <= 0) return null;

  const prevPeriodKey = shiftPeriodKey(selectedMonth, -1);
  const isCurrent = selectedMonth === currentPeriodKey;

  let prevCutoffMs: number | null = null;
  if (isCurrent) {
    const currProgress = getPeriodProgressInfo(selectedMonth, billingCycle, now);
    const prevRange = getBillingCycleRange(prevPeriodKey, billingCycle);
    const prevCutoffDate = new Date(
      prevRange.start.getFullYear(),
      prevRange.start.getMonth(),
      prevRange.start.getDate() + currProgress.elapsedDays,
      0,
      0,
      0,
      0
    );
    prevCutoffMs = Math.min(prevRange.end.getTime(), prevCutoffDate.getTime() - 1);
  }

  let rawPrevIncome = 0;
  let rawPrevExpense = 0;

  currencyTransactions.forEach((tx) => {
    if (!isAnalyticsFlowTransaction(tx)) return;
    if (!isTimestampInPeriod(tx.timestamp, prevPeriodKey, billingCycle)) return;
    if (prevCutoffMs !== null) {
      const dt = parseTimestampLocal(tx.timestamp);
      if (!dt || dt.getTime() > prevCutoffMs) return;
    }
    if (tx.type === 'income') rawPrevIncome += tx.amount;
    if (tx.type === 'expense') rawPrevExpense += tx.amount;
  });

  const prevIncome = roundCurrencyAmount(rawPrevIncome, currency);
  const prevExpense = roundCurrencyAmount(rawPrevExpense, currency);

  const incomeDeltaPct =
    prevIncome > 0 && currentIncome > 0
      ? Math.round(((currentIncome - prevIncome) / prevIncome) * 100)
      : null;

  const expenseDeltaPct =
    prevExpense > 0 && currentExpense > 0
      ? Math.round(((currentExpense - prevExpense) / prevExpense) * 100)
      : null;

  if (incomeDeltaPct === null && expenseDeltaPct === null) return null;

  return {
    prevIncome,
    prevExpense,
    incomeDeltaPct,
    expenseDeltaPct,
    isSamePointComparison: isCurrent,
    comparisonTitle: isCurrent ? 'Vs same point last month' : 'Vs previous month',
  };
}

export interface BudgetPacingResult {
  budgetPct: number;
  remaining: number;
  isOverBudget: boolean;
  statusKind: 'on_track' | 'fast' | 'over' | 'upcoming';
  statusLabel: string;
  pacingVariancePct: number | null;
  todayMarkerPct: number | null;
  dailyMetricLabel: string;
  dailyMetricValue: number;
  daysRemaining: number;
  elapsedDays: number;
  totalDays: number;
}

/**
 * Evaluates real-time budget velocity by comparing spent percentage against cycle elapsed percentage.
 */
export function computeBudgetPacing(params: {
  monthlyBudget: number;
  budgetSpent: number;
  budgetMonthKey: string;
  billingCycle: BillingCycleConfig;
  currency: CurrencyType;
  now?: Date;
}): BudgetPacingResult | null {
  const {
    monthlyBudget,
    budgetSpent,
    budgetMonthKey,
    billingCycle,
    currency,
    now = new Date(),
  } = params;

  const safeLimit = roundCurrencyAmount(monthlyBudget, currency);
  if (safeLimit <= 0) return null;

  const safeSpent = roundCurrencyAmount(budgetSpent, currency);
  const remaining = roundCurrencyAmount(safeLimit - safeSpent, currency);
  const budgetPct = (safeSpent / safeLimit) * 100;
  const isOverBudget = remaining < 0;
  const progress = getPeriodProgressInfo(budgetMonthKey, billingCycle, now);

  const roundDaily = (v: number) =>
    currency === 'USD' ? Math.round(v * 100) / 100 : Math.round(v);

  if (progress.status === 'past') {
    return {
      budgetPct,
      remaining,
      isOverBudget,
      statusKind: isOverBudget ? 'over' : 'on_track',
      statusLabel: isOverBudget ? 'Over budget' : 'Within budget',
      pacingVariancePct: null,
      todayMarkerPct: null,
      dailyMetricLabel: 'Daily average',
      dailyMetricValue: roundDaily(safeSpent / progress.totalDays),
      daysRemaining: 0,
      elapsedDays: progress.totalDays,
      totalDays: progress.totalDays,
    };
  }

  if (progress.status === 'future') {
    return {
      budgetPct,
      remaining,
      isOverBudget,
      statusKind: isOverBudget ? 'over' : 'upcoming',
      statusLabel: isOverBudget ? 'Over budget' : 'Upcoming cycle',
      pacingVariancePct: null,
      todayMarkerPct: null,
      dailyMetricLabel: 'Daily allowance',
      dailyMetricValue: remaining > 0 ? roundDaily(remaining / progress.totalDays) : 0,
      daysRemaining: progress.totalDays,
      elapsedDays: 0,
      totalDays: progress.totalDays,
    };
  }

  // Active current period: compare actual spent % against elapsed time %
  const pacingVariancePct = budgetPct - progress.elapsedPct;
  const isSpendingFast =
    !isOverBudget &&
    (budgetPct >= 90 || (progress.elapsedDays >= 2 && pacingVariancePct >= 10));

  const statusKind = isOverBudget ? 'over' : isSpendingFast ? 'fast' : 'on_track';
  const statusLabel = isOverBudget
    ? 'Over budget'
    : isSpendingFast
      ? 'Spending fast'
      : 'On track';

  const todayMarkerPct = Math.max(3, Math.min(97, progress.elapsedPct));

  return {
    budgetPct,
    remaining,
    isOverBudget,
    statusKind,
    statusLabel,
    pacingVariancePct,
    todayMarkerPct,
    dailyMetricLabel: remaining > 0 ? 'Safe daily spend' : 'Daily average',
    dailyMetricValue:
      remaining > 0
        ? roundDaily(remaining / Math.max(progress.remainingDays, 1))
        : roundDaily(safeSpent / Math.max(progress.elapsedDays, 1)),
    daysRemaining: progress.remainingDays,
    elapsedDays: progress.elapsedDays,
    totalDays: progress.totalDays,
  };
}

export interface CategoryBreakdownItem {
  category: string;
  amount: number;
  count: number;
  percentage: number;
  color: string;
}

export interface DonutGroupedResult {
  slices: { label: string; value: number; percentage: number; color: string }[];
  othersCategories: Set<string>;
  othersLabel: string;
}

/**
 * Caps Donut Chart slices at max 5 (Top 4 + "Others") per Apple HIG & Material Design guidance
 * so arc proportions remain legible on mobile screens.
 */
export function buildGroupedDonutSlices(
  breakdown: CategoryBreakdownItem[],
  maxPrimarySlices = 4
): DonutGroupedResult {
  if (breakdown.length <= maxPrimarySlices + 1) {
    return {
      slices: breakdown.map((it) => ({
        label: it.category,
        value: it.amount,
        percentage: it.percentage,
        color: it.color,
      })),
      othersCategories: new Set<string>(),
      othersLabel: 'Others',
    };
  }

  const primary = breakdown.slice(0, maxPrimarySlices);
  const rest = breakdown.slice(maxPrimarySlices);
  const othersValue = rest.reduce((sum, it) => sum + it.amount, 0);
  const othersPct = rest.reduce((sum, it) => sum + it.percentage, 0);
  const hasBuiltInOthersInPrimary = primary.some(
    (it) => it.category.trim().toLowerCase() === 'others'
  );
  const othersLabel = hasBuiltInOthersInPrimary ? 'Other Categories' : 'Others';

  return {
    slices: [
      ...primary.map((it) => ({
        label: it.category,
        value: it.amount,
        percentage: it.percentage,
        color: it.color,
      })),
      {
        label: othersLabel,
        value: othersValue,
        percentage: othersPct,
        color: '#94A3B8',
      },
    ],
    othersCategories: new Set(rest.map((it) => it.category)),
    othersLabel,
  };
}
