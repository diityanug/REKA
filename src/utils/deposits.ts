import type { CurrencyType, DepositRolloverMode } from '../services/database';
import { roundCurrencyAmount } from './formatters';

export type { DepositRolloverMode };
export type DepositTenorPresetKey = '14d' | '1m' | '3m' | '6m' | '12m' | 'custom';
export type DepositStatus =
  | 'upcoming'
  | 'active'
  | 'maturing_soon'
  | 'maturing_today'
  | 'matured'
  | 'unscheduled';

/** Indonesian PP No. 131 Tahun 2000 threshold: PPh Final 20% applies above Rp 7.5M principal. */
export const DEPOSIT_TAX_THRESHOLD_IDR = 7_500_000;
export const DEFAULT_DEPOSIT_TAX_RATE = 20;

export interface DepositTenorPreset {
  key: DepositTenorPresetKey;
  label: string;
  fullLabel: string;
  days?: number;
  months?: number;
}

export const DEPOSIT_TENOR_PRESETS: readonly DepositTenorPreset[] = [
  { key: '14d', label: '14d', fullLabel: '14 Days', days: 14 },
  { key: '1m', label: '1M', fullLabel: '1 Month', months: 1 },
  { key: '3m', label: '3M', fullLabel: '3 Months', months: 3 },
  { key: '6m', label: '6M', fullLabel: '6 Months', months: 6 },
  { key: '12m', label: '12M', fullLabel: '12 Months', months: 12 },
  { key: 'custom', label: 'Custom', fullLabel: 'Custom Date' },
];

export interface DepositRolloverOption {
  value: DepositRolloverMode;
  label: string;
  shortDesc: string;
}

export const DEPOSIT_ROLLOVER_OPTIONS: readonly DepositRolloverOption[] = [
  {
    value: 'non_aro',
    label: 'Non-ARO',
    shortDesc: 'Disburse principal & net interest to account',
  },
  {
    value: 'aro',
    label: 'ARO',
    shortDesc: 'Renew principal; disburse net interest to account',
  },
  {
    value: 'aro_plus',
    label: 'ARO+',
    shortDesc: 'Compound principal + net interest into next cycle',
  },
];

export function normalizeDepositRolloverMode(raw?: string | null): DepositRolloverMode {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'aro') return 'aro';
  if (clean === 'aro_plus' || clean === 'aro+') return 'aro_plus';
  return 'non_aro';
}

export function getDepositRolloverLabel(mode?: DepositRolloverMode | string): string {
  const norm = normalizeDepositRolloverMode(mode);
  if (norm === 'aro') return 'ARO';
  if (norm === 'aro_plus') return 'ARO+';
  return 'Non-ARO';
}

export function getDefaultTaxRateForPrincipal(
  principal: number,
  currency: CurrencyType = 'IDR'
): number {
  if (currency === 'IDR' && Number.isFinite(principal) && principal > DEPOSIT_TAX_THRESHOLD_IDR) {
    return DEFAULT_DEPOSIT_TAX_RATE;
  }
  return 0;
}

export function isValidIsoDateStr(dateStr?: string | null): dateStr is string {
  if (!dateStr || typeof dateStr !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, mo - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === mo - 1 &&
    check.getUTCDate() === d
  );
}

function toUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function formatUtcDateStr(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function diffDaysBetweenDates(startDateStr: string, endDateStr: string): number {
  if (!isValidIsoDateStr(startDateStr) || !isValidIsoDateStr(endDateStr)) return 0;
  return Math.round((toUtcMs(endDateStr) - toUtcMs(startDateStr)) / 86_400_000);
}

export function addDaysToDateStr(dateStr: string, days: number): string {
  if (!isValidIsoDateStr(dateStr)) return dateStr;
  const safeDays = Number.isFinite(days) ? Math.round(days) : 0;
  const next = new Date(toUtcMs(dateStr) + safeDays * 86_400_000);
  return formatUtcDateStr(next);
}

/**
 * Adds calendar months while clamping to month-end safely (e.g. Jan 31 + 1M -> Feb 28/29).
 */
export function addMonthsToDateStr(dateStr: string, months: number): string {
  if (!isValidIsoDateStr(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split('-').map(Number);
  const safeMonths = Number.isFinite(months) ? Math.round(months) : 0;
  const totalMonths = y * 12 + (m - 1) + safeMonths;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIdx = ((totalMonths % 12) + 12) % 12;
  const maxDayInTargetMonth = new Date(Date.UTC(targetYear, targetMonthIdx + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDayInTargetMonth);
  return formatUtcDateStr(new Date(Date.UTC(targetYear, targetMonthIdx, clampedDay)));
}

export function computeDepositMaturityDate(
  startDate: string,
  presetKey: DepositTenorPresetKey,
  customMaturityDate?: string
): string {
  if (!isValidIsoDateStr(startDate)) return customMaturityDate || '';
  if (presetKey === 'custom') {
    if (
      customMaturityDate &&
      isValidIsoDateStr(customMaturityDate) &&
      diffDaysBetweenDates(startDate, customMaturityDate) >= 1
    ) {
      return customMaturityDate;
    }
    return addMonthsToDateStr(startDate, 1);
  }
  const preset = DEPOSIT_TENOR_PRESETS.find((p) => p.key === presetKey);
  if (preset?.days) return addDaysToDateStr(startDate, preset.days);
  if (preset?.months) return addMonthsToDateStr(startDate, preset.months);
  return addMonthsToDateStr(startDate, 1);
}

export function inferTenorPresetKey(
  startDate?: string,
  maturityDate?: string
): DepositTenorPresetKey {
  if (!isValidIsoDateStr(startDate) || !isValidIsoDateStr(maturityDate)) return '1m';
  for (const preset of DEPOSIT_TENOR_PRESETS) {
    if (preset.key === 'custom') continue;
    const expected = computeDepositMaturityDate(startDate, preset.key);
    if (expected === maturityDate) {
      return preset.key;
    }
  }
  return 'custom';
}

export function formatTenorLabel(
  tenorDays?: number,
  startDate?: string,
  maturityDate?: string
): string {
  if (isValidIsoDateStr(startDate) && isValidIsoDateStr(maturityDate)) {
    const preset = inferTenorPresetKey(startDate, maturityDate);
    if (preset !== 'custom') {
      const meta = DEPOSIT_TENOR_PRESETS.find((p) => p.key === preset);
      if (meta) return meta.label;
    }
    const days = diffDaysBetweenDates(startDate, maturityDate);
    if (days > 0) return `${days}d`;
  }
  if (tenorDays && tenorDays > 0) {
    if (tenorDays === 14) return '14d';
    if (tenorDays >= 28 && tenorDays <= 31) return '1M';
    if (tenorDays >= 89 && tenorDays <= 92) return '3M';
    if (tenorDays >= 180 && tenorDays <= 184) return '6M';
    if (tenorDays >= 365 && tenorDays <= 366) return '12M';
    return `${Math.round(tenorDays)}d`;
  }
  return '';
}

export interface ComputeDepositMetricsParams {
  principal: number;
  interestRate?: number;
  taxRate?: number;
  startDate?: string;
  maturityDate?: string;
  tenorDays?: number;
  todayStr: string;
  currency?: CurrencyType;
}

export interface DepositMetrics {
  principal: number;
  interestRate: number;
  taxRate: number;
  tenorDays: number;
  tenorLabel: string;
  grossInterest: number;
  taxAmount: number;
  netInterest: number;
  maturityValue: number;
  elapsedDays: number;
  remainingDays: number;
  progressPct: number;
  status: DepositStatus;
  countdownLabel: string;
  hasSchedule: boolean;
}

/**
 * Computes Indonesian bank standard time-deposit simple interest, PPh Final tax,
 * net interest, maturity value, progress percentage, and countdown status.
 */
export function computeDepositMetrics(params: ComputeDepositMetricsParams): DepositMetrics {
  const currency: CurrencyType = params.currency === 'USD' ? 'USD' : 'IDR';
  const principal = roundCurrencyAmount(
    Number.isFinite(params.principal) ? Math.max(0, params.principal) : 0,
    currency
  );
  const interestRate = Number.isFinite(Number(params.interestRate))
    ? Math.max(0, Math.min(100, Number(params.interestRate)))
    : 0;
  const taxRate = Number.isFinite(Number(params.taxRate))
    ? Math.max(0, Math.min(100, Number(params.taxRate)))
    : 0;

  const hasValidDates =
    isValidIsoDateStr(params.startDate) &&
    isValidIsoDateStr(params.maturityDate) &&
    diffDaysBetweenDates(params.startDate, params.maturityDate) > 0;

  const tenorDays = hasValidDates
    ? diffDaysBetweenDates(params.startDate!, params.maturityDate!)
    : params.tenorDays && Number.isFinite(params.tenorDays) && params.tenorDays > 0
      ? Math.round(params.tenorDays)
      : 0;

  const grossInterest =
    principal > 0 && interestRate > 0 && tenorDays > 0
      ? roundCurrencyAmount((principal * (interestRate / 100) * tenorDays) / 365, currency)
      : 0;
  const taxAmount =
    grossInterest > 0 && taxRate > 0
      ? roundCurrencyAmount(grossInterest * (taxRate / 100), currency)
      : 0;
  const netInterest = roundCurrencyAmount(Math.max(0, grossInterest - taxAmount), currency);
  const maturityValue = roundCurrencyAmount(principal + netInterest, currency);

  let elapsedDays = 0;
  let remainingDays = 0;
  let progressPct = 0;
  let status: DepositStatus = 'unscheduled';
  let countdownLabel = 'No maturity date';

  if (hasValidDates && isValidIsoDateStr(params.todayStr)) {
    elapsedDays = diffDaysBetweenDates(params.startDate!, params.todayStr);
    remainingDays = diffDaysBetweenDates(params.todayStr, params.maturityDate!);
    if (elapsedDays < 0) {
      status = 'upcoming';
      progressPct = 0;
      const startsIn = Math.abs(elapsedDays);
      countdownLabel = startsIn === 1 ? 'Starts tomorrow' : `Starts in ${startsIn}d`;
    } else if (remainingDays < 0) {
      status = 'matured';
      progressPct = 100;
      countdownLabel = 'Matured · Ready';
    } else if (remainingDays === 0) {
      status = 'maturing_today';
      progressPct = 100;
      countdownLabel = 'Matures today';
    } else {
      status = remainingDays <= 7 ? 'maturing_soon' : 'active';
      progressPct = Math.max(0, Math.min(100, (elapsedDays / Math.max(1, tenorDays)) * 100));
      countdownLabel = remainingDays === 1 ? '1 day left' : `${remainingDays} days left`;
    }
  }

  return {
    principal,
    interestRate,
    taxRate,
    tenorDays,
    tenorLabel: formatTenorLabel(tenorDays, params.startDate, params.maturityDate),
    grossInterest,
    taxAmount,
    netInterest,
    maturityValue,
    elapsedDays,
    remainingDays,
    progressPct,
    status,
    countdownLabel,
    hasSchedule: hasValidDates,
  };
}

/**
 * Computes the next rollover cycle dates while preserving calendar-month tenors (1M/3M/6M/12M)
 * or exact day spans (14d / custom).
 */
export function computeNextRolloverDates(
  startDate: string | undefined,
  maturityDate: string | undefined,
  todayStr: string,
  fallbackTenorDays: number = 30
): { nextStartDate: string; nextMaturityDate: string; nextTenorDays: number } {
  const safeToday = isValidIsoDateStr(todayStr) ? todayStr : new Date().toISOString().slice(0, 10);
  const nextStart = isValidIsoDateStr(maturityDate) ? maturityDate : safeToday;

  if (isValidIsoDateStr(startDate) && isValidIsoDateStr(maturityDate)) {
    const preset = inferTenorPresetKey(startDate, maturityDate);
    if (preset !== 'custom') {
      const nextMaturity = computeDepositMaturityDate(nextStart, preset);
      return {
        nextStartDate: nextStart,
        nextMaturityDate: nextMaturity,
        nextTenorDays: Math.max(1, diffDaysBetweenDates(nextStart, nextMaturity)),
      };
    }
    const prevDays = Math.max(1, diffDaysBetweenDates(startDate, maturityDate));
    const nextMaturity = addDaysToDateStr(nextStart, prevDays);
    return {
      nextStartDate: nextStart,
      nextMaturityDate: nextMaturity,
      nextTenorDays: prevDays,
    };
  }

  const safeDays = Math.max(1, Math.round(fallbackTenorDays || 30));
  const nextMaturity = addDaysToDateStr(nextStart, safeDays);
  return {
    nextStartDate: nextStart,
    nextMaturityDate: nextMaturity,
    nextTenorDays: safeDays,
  };
}

export type DepositTxKind = 'place' | 'disburse' | 'interest';

/**
 * Classifies a Time Deposit-linked transaction (`Place ...`, `Disburse ...`, `Early Break ...`, `Interest · ...`)
 * even after the deposit matures/disburses and is removed from active `investment_assets`.
 */
export function classifyDepositTransaction(tx: {
  investmentAssetId?: string;
  merchantName?: string;
  category?: string;
}): { kind: DepositTxKind; depositName: string; isEarlyBreak?: boolean } | null {
  if (!tx.investmentAssetId) return null;
  const merchant = (tx.merchantName || '').trim();
  if (/^Place\s+/i.test(merchant)) {
    return {
      kind: 'place',
      depositName: merchant.replace(/^Place\s+/i, '').trim() || merchant,
    };
  }
  if (/^Early Break\s+/i.test(merchant)) {
    return {
      kind: 'disburse',
      isEarlyBreak: true,
      depositName: merchant.replace(/^Early Break\s+/i, '').trim() || merchant,
    };
  }
  if (/^Disburse\s+/i.test(merchant)) {
    return {
      kind: 'disburse',
      depositName: merchant.replace(/^Disburse\s+/i, '').trim() || merchant,
    };
  }
  if (
    /^Interest\s*·\s*/i.test(merchant) ||
    (tx.category || '').trim().toLowerCase() === 'interest'
  ) {
    return {
      kind: 'interest',
      depositName: merchant.replace(/^Interest\s*·\s*/i, '').trim() || merchant,
    };
  }
  return null;
}
