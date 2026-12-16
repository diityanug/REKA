import { CurrencyType } from '../services/database';
import { evaluateMathExpression } from './calculator';

/**
 * Universal Currency & Numerical Formatter for AES
 */
export const formatCurrency = (
  amount: number,
  currency: CurrencyType = 'IDR',
  isMasked: boolean = false
): string => {
  if (isMasked) return '••••••';
  const rawVal = Number.isFinite(amount) ? amount : 0;

  if (currency === 'IDR') {
    const rounded = Math.round(rawVal);
    const isNegative = rounded < 0;
    const formattedNumber = Math.abs(rounded)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${isNegative ? '- ' : ''}Rp ${formattedNumber}`;
  }

  const rounded = Math.round(rawVal * 100) / 100;
  const isNegative = rounded < 0;
  const parts = Math.abs(rounded).toFixed(2).split('.');
  const intFormatted = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const dec = parts[1] === '00' ? '' : `.${parts[1]}`;
  return `${isNegative ? '- ' : ''}$ ${intFormatted}${dec}`;
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

function isValidCalendarYMD(y: number, m: number, d: number): boolean {
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(y, m - 1, d);
  return check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d;
}

export const formatDate = (timestamp: string): string => {
  const trimmed = (timestamp || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    if (isValidCalendarYMD(y, m, d)) {
      return `${d} ${MONTH_SHORT[m - 1]} ${y}`;
    }
    return timestamp;
  }
  const date = new Date(trimmed);
  if (isNaN(date.getTime())) return timestamp;
  return `${date.getDate()} ${MONTH_SHORT[date.getMonth()]} ${date.getFullYear()}`;
};

export const formatMonthYear = (timestampOrKey: string): string => {
  const trimmed = (timestampOrKey || '').trim();
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    const [year, monthStr] = trimmed.split('-');
    const mIdx = parseInt(monthStr, 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${MONTH_NAMES[mIdx]} ${year}`;
    }
    return timestampOrKey;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    if (isValidCalendarYMD(y, m, d)) {
      return `${MONTH_NAMES[m - 1]} ${y}`;
    }
    return timestampOrKey;
  }
  const date = new Date(trimmed);
  if (isNaN(date.getTime())) return timestampOrKey;
  return `${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;
};

export const formatMonthShort = (monthKey: string): string => {
  if (/^\d{4}-\d{2}$/.test(monthKey)) {
    const [year, monthStr] = monthKey.split('-');
    const mIdx = parseInt(monthStr, 10) - 1;
    if (mIdx >= 0 && mIdx < 12) {
      return `${MONTH_SHORT[mIdx]} '${year.slice(2)}`;
    }
  }
  return monthKey;
};

/**
 * Step one calendar month backward ('YYYY-MM' -> previous 'YYYY-MM')
 */
export const getPrevMonthKey = (currentKey?: string): string => {
  let y: number;
  let m: number;

  if (!currentKey || currentKey === 'all' || !currentKey.includes('-')) {
    const now = new Date();
    y = now.getFullYear();
    m = now.getMonth() + 1; // 1-12
  } else {
    const parts = currentKey.split('-');
    y = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10);
    if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
      const now = new Date();
      y = now.getFullYear();
      m = now.getMonth() + 1;
    }
  }

  m -= 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }

  return `${y}-${String(m).padStart(2, '0')}`;
};

/**
 * Step one calendar month forward ('YYYY-MM' -> next 'YYYY-MM')
 */
export const getNextMonthKey = (currentKey?: string): string => {
  let y: number;
  let m: number;

  if (!currentKey || currentKey === 'all' || !currentKey.includes('-')) {
    const now = new Date();
    y = now.getFullYear();
    m = now.getMonth() + 1;
  } else {
    const parts = currentKey.split('-');
    y = parseInt(parts[0], 10);
    m = parseInt(parts[1], 10);
    if (isNaN(y) || isNaN(m) || m < 1 || m > 12) {
      const now = new Date();
      y = now.getFullYear();
      m = now.getMonth() + 1;
    }
  }

  m += 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }

  return `${y}-${String(m).padStart(2, '0')}`;
};

export const formatDateTime = (timestamp?: string): string => {
  if (!timestamp || typeof timestamp !== 'string') return '';
  const trimmed = timestamp.trim();
  if (!trimmed) return '';
  const dateOnlyMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  let date: Date;
  if (dateOnlyMatch) {
    const y = Number(dateOnlyMatch[1]);
    const m = Number(dateOnlyMatch[2]);
    const d = Number(dateOnlyMatch[3]);
    date = new Date(y, m - 1, d, 0, 0, 0);
    if (
      isNaN(date.getTime()) ||
      date.getFullYear() !== y ||
      date.getMonth() !== m - 1 ||
      date.getDate() !== d
    ) {
      return timestamp;
    }
  } else {
    date = new Date(trimmed);
    if (isNaN(date.getTime())) return timestamp;
  }
  const day = date.getDate();
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];
  const month = months[date.getMonth()];
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day} ${month} ${date.getFullYear()}, ${hours}:${minutes}`;
};

// Format user-typed input live with currency rules and configurable digit cap (default 13)
export const formatCurrencyInput = (
  raw: string,
  currency: CurrencyType = 'IDR',
  maxDigits: number = 13
): string => {
  if (!raw) return '';

  if (currency === 'IDR') {
    // Discard trailing comma cents (,xx) only — never strip single-dot groups like "500.00"
    // produced when backspacing a live formatted IDR value ("500.000" -> "500.00" -> "50.000").
    const numericCore = raw.replace(/^[^0-9]+/, '').replace(/[^0-9]+$/, '');
    const intOnly = /,\d{1,2}$/.test(numericCore)
      ? numericCore.replace(/,\d{1,2}$/, '')
      : numericCore;
    const digits = intOnly.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits);
    if (!digits) return '';
    return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  // USD: allow single dot, up to 2 decimal places, maxDigits integer digits max
  const hasDot = raw.includes('.');
  const parts = raw.replace(/,/g, '').split('.');
  const intRaw = parts[0].replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits);
  const intFormatted = intRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

  if (!hasDot) {
    return intFormatted;
  }

  const decRaw = parts.slice(1).join('').replace(/\D/g, '').slice(0, 2);
  return `${intFormatted || '0'}.${decRaw}`;
};

/**
 * Parse a clipboard-pasted nominal string into raw digits (for IDR) or raw numeric string (for USD).
 * Handles strings like "Rp 250.000", "Rp 250.000,00 IDR", "250,000", "U.S. $1,250.50", "1.250,50", "250000".
 */
export const parsePastedAmountInput = (
  raw: string,
  currency: CurrencyType = 'IDR',
  maxDigits: number = currency === 'IDR' ? 13 : 9
): string => {
  if (!raw) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';

  // Strip surrounding currency labels/symbols (e.g. "Rp", "IDR", "U.S. $", trailing "-") while preserving leading ".5" decimals
  const numericCore = trimmed.replace(/^(?:[^0-9.]|\.(?!\d))+/, '').replace(/[^0-9]+$/, '');
  if (!numericCore) return '';

  if (currency === 'IDR') {
    // Discard trailing Indonesian comma cents (,00 / ,50) ONLY — never strip dot groups like "500.00"
    // produced when backspacing or pasting partial thousand-grouped IDR values.
    const withoutCents = /,\d{1,2}$/.test(numericCore)
      ? numericCore.replace(/,\d{1,2}$/, '')
      : numericCore;
    const digits = withoutCents.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits);
    return digits;
  }

  // USD: support US ("1,250.50"), European/Indonesian ("1.250,50", "1.500.000"), and plain ("1250.50")
  let normalized = numericCore.replace(/[^0-9.,]/g, '');
  if (!normalized) return '';

  const hasComma = normalized.includes(',');
  const hasDotChar = normalized.includes('.');
  if (hasComma && hasDotChar) {
    const lastComma = normalized.lastIndexOf(',');
    const lastDot = normalized.lastIndexOf('.');
    if (lastComma > lastDot && /,\d{1,2}$/.test(normalized)) {
      // European/ID grouping: "1.250,50" -> "1250.50"
      normalized = normalized.replace(/\./g, '').replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '');
    } else {
      // US grouping: "1,250.50" -> "1250.50"
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasComma && !hasDotChar) {
    if (/,\d{1,2}$/.test(normalized)) {
      normalized = normalized.replace(/,(\d{1,2})$/, '.$1').replace(/,/g, '');
    } else {
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasDotChar) {
    // Multiple dots like "1.500.000" are thousand separators, not decimals
    const dotCount = (normalized.match(/\./g) || []).length;
    if (dotCount > 1) {
      normalized = normalized.replace(/\./g, '');
    }
  }

  const hasDot = normalized.includes('.');
  const parts = normalized.split('.');
  const intRaw = (parts[0] || '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, maxDigits);
  if (!hasDot) {
    return intRaw;
  }
  const decRaw = parts.slice(1).join('').replace(/\D/g, '').slice(0, 2);
  if (!intRaw && !decRaw) return '';
  return `${intRaw || '0'}.${decRaw}`;
};

/**
 * Extract the newly pasted/inserted substring when TextInput fires onChangeText.
 * Uses the last known selection first, then falls back to longest common prefix/suffix.
 */
export const extractPastedSubstring = (
  prevText: string,
  nextText: string,
  selection?: { start: number; end: number }
): string => {
  if (!prevText) return nextText;
  if (!nextText) return '';

  if (selection) {
    const start = Math.max(0, Math.min(selection.start, prevText.length));
    const end = Math.max(start, Math.min(selection.end, prevText.length));
    const expectedPrefix = prevText.slice(0, start);
    const expectedSuffix = prevText.slice(end);
    if (
      nextText.length >= expectedPrefix.length + expectedSuffix.length &&
      nextText.startsWith(expectedPrefix) &&
      nextText.endsWith(expectedSuffix)
    ) {
      const sliced = nextText.slice(
        expectedPrefix.length,
        nextText.length - expectedSuffix.length
      );
      if (sliced.length > 0) {
        return sliced;
      }
    }
  }

  let prefixLen = 0;
  const maxPrefix = Math.min(prevText.length, nextText.length);
  while (prefixLen < maxPrefix && prevText[prefixLen] === nextText[prefixLen]) {
    prefixLen++;
  }

  let suffixLen = 0;
  const maxSuffix = Math.min(
    prevText.length - prefixLen,
    nextText.length - prefixLen
  );
  while (
    suffixLen < maxSuffix &&
    prevText[prevText.length - 1 - suffixLen] ===
      nextText[nextText.length - 1 - suffixLen]
  ) {
    suffixLen++;
  }

  return nextText.slice(prefixLen, nextText.length - suffixLen);
};

// Parse user-typed amount ("5.000.000", "1,250.50", "15000 + 25000", "Rp 50.000 + Rp 25.000") into a number
export const parseAmount = (value: string, currency: CurrencyType = 'IDR'): number => {
  if (!value) return 0;
  const str = String(value).trim();
  // Strip currency labels/symbols before detecting math expressions so "Rp 50.000 + Rp 25.000" evaluates cleanly
  const strippedCurrency = str
    .replace(/\b(?:U\.S\.|US|USD|IDR|Rp\.?)\b/gi, ' ')
    .replace(/\$/g, ' ')
    .trim();

  // Only route to math evaluator when an operator sits between operands or leads a signed number
  // (avoids treating trailing bank-slip hyphen like "Rp 250.000,00-" as subtraction)
  if (
    /\d\s*[+\-×÷*/]\s*[+\-]?\s*(?:\d|\.\d)/.test(strippedCurrency) ||
    /^[+\-]\s*(?:\d|\.\d)/.test(strippedCurrency)
  ) {
    const res = evaluateMathExpression(strippedCurrency, currency);
    return Number.isFinite(res) ? res : 0;
  }
  const isExplicitNegative = /^-\s*\d|-\s*(?:Rp|IDR|US\$|\$)|-\s*$/i.test(strippedCurrency);
  const numericCore = str.replace(/^(?:[^0-9.]|\.(?!\d))+/, '').replace(/[^0-9]+$/, '');
  if (!numericCore) return 0;
  if (currency === 'IDR') {
    const intOnly = /,\d{1,2}$/.test(numericCore)
      ? numericCore.replace(/,\d{1,2}$/, '')
      : numericCore;
    const cleaned = intOnly.replace(/\./g, '').replace(/[^0-9]/g, '');
    const parsed = parseInt(cleaned, 10);
    if (isNaN(parsed)) return 0;
    return isExplicitNegative && parsed > 0 ? -parsed : parsed;
  }
  const normalizedUsd = parsePastedAmountInput(numericCore, 'USD', 13);
  const parsed = parseFloat(normalizedUsd);
  if (isNaN(parsed)) return 0;
  const rounded = Math.round(parsed * 100) / 100;
  return isExplicitNegative && rounded > 0 ? -rounded : rounded;
};

/**
 * Rounds an amount cleanly to the target currency's native precision
 * (0 decimals for IDR, 2 decimals for USD) to avoid IEEE-754 drift.
 */
export const roundCurrencyAmount = (
  amount: number,
  currency: CurrencyType = 'IDR'
): number => {
  if (!Number.isFinite(amount)) return 0;
  const rounded = currency === 'USD' ? Math.round(amount * 100) / 100 : Math.round(amount);
  return rounded === 0 ? 0 : rounded;
};

/**
 * Converts a numeric amount into formatted text suitable for currency inputs
 * without losing USD cents to floating-point truncation.
 */
export const formatCurrencyNumberForInput = (
  amount: number,
  currency: CurrencyType = 'IDR',
  maxDigits: number = currency === 'IDR' ? 13 : 9
): string => {
  const rounded = Math.max(0, roundCurrencyAmount(amount, currency));
  if (rounded <= 0) return '';
  if (currency === 'USD') {
    const cleanStr = rounded.toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
    return formatCurrencyInput(cleanStr, 'USD', maxDigits);
  }
  return formatCurrencyInput(String(rounded), 'IDR', maxDigits);
};

/**
 * Re-parses, optionally converts via FX rate (IDR per 1 USD), and reformats an amount string
 * when switching currencies so IDR values like "1.600.000" convert accurately to "$ 100"
 * instead of silently inflating by 16,000x or losing digits under USD rules.
 */
export const convertAmountInputForCurrency = (
  rawInput: string,
  prevCurrency: CurrencyType,
  nextCurrency: CurrencyType,
  exchangeRate?: number,
  maxDigits?: number
): string => {
  if (prevCurrency === nextCurrency) return rawInput;
  if (!rawInput || !rawInput.trim()) return '';
  const numeric = parseAmount(rawInput, prevCurrency);
  if (!Number.isFinite(numeric) || numeric <= 0) return '';

  let converted = numeric;
  if (typeof exchangeRate === 'number' && Number.isFinite(exchangeRate) && exchangeRate > 0) {
    if (prevCurrency === 'IDR' && nextCurrency === 'USD') {
      converted = numeric / exchangeRate;
    } else if (prevCurrency === 'USD' && nextCurrency === 'IDR') {
      converted = numeric * exchangeRate;
    }
  }

  return formatCurrencyNumberForInput(
    converted,
    nextCurrency,
    maxDigits ?? (nextCurrency === 'IDR' ? 13 : 9)
  );
};

// Get today's local date string formatted as YYYY-MM-DD
export const getTodayDateStr = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

// Get yesterday's local date string formatted as YYYY-MM-DD
export const getYesterdayDateStr = (): string => {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Get the current local month key formatted as YYYY-MM
export const getCurrentMonthKey = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

// Extract local YYYY-MM-DD from an ISO timestamp, falling back to today's local date
export const getDateStrFromTimestamp = (timestamp?: string): string => {
  if (!timestamp) return getTodayDateStr();
  const trimmed = timestamp.trim();
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (dateOnly) {
    const y = Number(dateOnly[1]);
    const m = Number(dateOnly[2]);
    const d = Number(dateOnly[3]);
    const check = new Date(y, m - 1, d);
    if (check.getFullYear() === y && check.getMonth() === m - 1 && check.getDate() === d) {
      return trimmed;
    }
    return getTodayDateStr();
  }
  const date = new Date(trimmed);
  if (isNaN(date.getTime())) return getTodayDateStr();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

// Get the current local time as HH:mm (24h)
export const getCurrentTimeStr = (): string => {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
};

// Extract local HH:mm from an ISO timestamp, falling back to '00:00' for date-only strings or current time
export const getTimeStrFromTimestamp = (timestamp?: string): string => {
  if (!timestamp) return getCurrentTimeStr();
  const trimmed = timestamp.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return '00:00';
  const date = new Date(trimmed);
  if (isNaN(date.getTime())) return getCurrentTimeStr();
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};
