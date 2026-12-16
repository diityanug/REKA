/**
 * Shared client transport and normalization helpers for REKA's Gemini AI scanners.
 * Keeps `EXPO_PUBLIC_*` environment lookups static so Metro/Expo can inline them at build time.
 */

import { getTodayDateStr } from '../utils/formatters';

export const CANDIDATE_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.6-flash',
] as const;

const AI_EXPENSE_CATEGORIES = new Set([
  'Food & Dining',
  'Coffee & Snacks',
  'Transport',
  'Vehicle & Fuel',
  'Shopping',
  'Housing & KPR',
  'Bills & Utilities',
  'Subscriptions',
  'Health & Medical',
  'Fitness & Gym',
  'Personal',
  'Family',
  'Charity & Gifts',
  'Entertainment',
  'Travel',
  'Education',
  'Insurance & Tax',
  'Others',
]);

const AI_INCOME_CATEGORIES = new Set([
  'Salary',
  'Freelance / Business',
  'Bonus',
  'Investments',
  'Interest',
  'Allowance',
  'Gift',
  'Others',
]);

const AI_LEGACY_EXPENSE_ALIASES: Record<string, string> = {
  'food & beverages': 'Food & Dining',
  snacks: 'Coffee & Snacks',
  snack: 'Coffee & Snacks',
  'housing / rent': 'Housing & KPR',
  'home services': 'Housing & KPR',
  furnishings: 'Housing & KPR',
  furnisings: 'Housing & KPR',
  fuel: 'Vehicle & Fuel',
  parking: 'Vehicle & Fuel',
  'vehicle services': 'Vehicle & Fuel',
  'internet & phone': 'Bills & Utilities',
  bills: 'Bills & Utilities',
  'cloud & storage': 'Subscriptions',
  insurance: 'Insurance & Tax',
  'public services': 'Insurance & Tax',
  social: 'Entertainment',
  charity: 'Charity & Gifts',
  zakat: 'Charity & Gifts',
};

const AI_EXPENSE_CANONICAL = new Map<string, string>(
  Array.from(AI_EXPENSE_CATEGORIES).map((name) => [name.toLowerCase(), name])
);

const AI_INCOME_CANONICAL = new Map<string, string>(
  Array.from(AI_INCOME_CATEGORIES).map((name) => [name.toLowerCase(), name])
);

const AI_PAYMENT_METHODS_CANONICAL = new Map<string, string>([
  ['qris', 'QRIS'],
  ['bank transfer', 'Bank Transfer'],
  ['virtual account', 'Virtual Account'],
  ['debit card', 'Debit Card'],
  ['credit card', 'Credit Card'],
  ['e-wallet', 'E-Wallet'],
  ['cash', 'Cash'],
  ['e-money', 'E-Money'],
]);

/**
 * Normalizes AI-returned category strings to valid REKA default categories matching `type`,
 * case-insensitively, preventing phantom/typo/legacy labels from leaking.
 */
export function sanitizeAiCategory(
  rawCategory: unknown,
  type: 'expense' | 'income'
): string {
  const cleaned = String(rawCategory || '').trim();
  if (!cleaned) return 'Others';
  const lower = cleaned.toLowerCase();
  if (lower === 'transfer' || lower === 'general') return 'Others';
  const normalized =
    type === 'expense' && AI_LEGACY_EXPENSE_ALIASES[lower]
      ? AI_LEGACY_EXPENSE_ALIASES[lower]
      : type === 'income' && (lower === 'freelance' || lower === 'business')
        ? 'Freelance / Business'
        : cleaned;
  const canonicalMap = type === 'income' ? AI_INCOME_CANONICAL : AI_EXPENSE_CANONICAL;
  return canonicalMap.get(normalized.toLowerCase()) || 'Others';
}

/**
 * Normalizes AI-returned paymentMethod strings to supported REKA payment methods.
 * Critically, never returns bare `"Transfer"` (which is reserved for paired internal account transfers).
 */
export function sanitizeAiPaymentMethod(
  rawMethod: unknown,
  fallback: string = 'QRIS'
): string {
  const cleaned = String(rawMethod || '').trim();
  if (!cleaned) return fallback;
  const lower = cleaned.toLowerCase();

  const exact = AI_PAYMENT_METHODS_CANONICAL.get(lower);
  if (exact) return exact;

  if (lower.includes('qris') || lower === 'qr' || lower.includes('qr code')) return 'QRIS';
  if (lower.includes('virtual account') || /\bva\b/.test(lower) || lower.includes('briva')) {
    return 'Virtual Account';
  }
  if (lower.includes('credit') || lower.includes('visa') || lower.includes('mastercard') || lower === 'cc') {
    return 'Credit Card';
  }
  if (lower.includes('debit') || lower.includes('atm')) return 'Debit Card';
  if (
    lower.includes('e-money') ||
    lower.includes('emoney') ||
    lower.includes('flazz') ||
    lower.includes('brizzi') ||
    lower.includes('tapcash') ||
    lower.includes('e-toll') ||
    lower.includes('etoll')
  ) {
    return 'E-Money';
  }
  if (
    lower.includes('e-wallet') ||
    lower.includes('ewallet') ||
    lower.includes('gopay') ||
    lower.includes('ovo') ||
    lower.includes('dana') ||
    lower.includes('shopeepay') ||
    lower.includes('linkaja') ||
    lower.includes('wallet')
  ) {
    return 'E-Wallet';
  }
  if (lower.includes('cash') || lower.includes('tunai')) return 'Cash';
  if (
    lower.includes('transfer') ||
    lower.includes('trsf') ||
    lower.includes('bi-fast') ||
    lower.includes('bifast') ||
    lower.includes('wire') ||
    lower.includes('rtgs') ||
    lower.includes('skn')
  ) {
    return 'Bank Transfer';
  }

  return fallback;
}

export const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export function isValidProxyUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('https://')) return true;
  if (typeof __DEV__ !== 'undefined' && __DEV__ && url.startsWith('http://')) {
    return true;
  }
  return false;
}

export function getGeminiScannerConfig() {
  const proxyUrl = (process.env.EXPO_PUBLIC_GEMINI_PROXY_URL || '').trim();
  const proxyToken = (process.env.EXPO_PUBLIC_GEMINI_PROXY_TOKEN || '').trim();
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  // Direct API key fallback is strictly restricted to local __DEV__ builds; release builds must use the proxy
  const apiKey = isDev ? (process.env.EXPO_PUBLIC_GEMINI_API_KEY || '').trim() : '';

  return {
    proxyUrl,
    proxyToken,
    apiKey,
    isConfigured: Boolean(isValidProxyUrl(proxyUrl) || apiKey),
  };
}

const MAX_SAFE_AI_AMOUNT = 1e13;

const SUPPORTED_NON_USD_DOLLAR_PREFIXES = ['S$', 'A$', 'C$', 'HK$', 'NZ$', 'NT$', 'B$'];
const FOREIGN_CURRENCY_SYMBOL_MAP: Record<string, string> = {
  'S$': 'SGD',
  'A$': 'AUD',
  'C$': 'CAD',
  'HK$': 'HKD',
  'NZ$': 'NZD',
  'NT$': 'TWD',
  '€': 'EUR',
  '£': 'GBP',
  '¥': 'JPY',
  '₩': 'KRW',
  '฿': 'THB',
  '₱': 'PHP',
  '₹': 'INR',
  'RM': 'MYR',
};

/**
 * Normalizes a model-returned currency indicator into REKA's supported ledger currencies
 * (`IDR` or `USD`) while flagging any non-IDR/USD foreign ISO currency code detected.
 */
export function normalizeAiCurrency(rawCurrency: unknown): {
  currency: 'IDR' | 'USD';
  detectedForeignCurrency?: string;
} {
  const cleaned = String(rawCurrency || '').trim();
  if (!cleaned) return { currency: 'IDR' };
  const upper = cleaned.toUpperCase();

  if (
    upper === 'IDR' ||
    upper === 'RP' ||
    upper === 'RP.' ||
    upper === 'RUPIAH' ||
    upper === 'INDONESIAN RUPIAH'
  ) {
    return { currency: 'IDR' };
  }

  for (const sym of SUPPORTED_NON_USD_DOLLAR_PREFIXES) {
    if (upper.startsWith(sym) || upper === sym) {
      return {
        currency: 'IDR',
        detectedForeignCurrency: FOREIGN_CURRENCY_SYMBOL_MAP[sym] || sym,
      };
    }
  }

  if (
    upper === 'USD' ||
    upper === 'US$' ||
    upper === '$' ||
    upper === 'US DOLLAR' ||
    upper === 'US DOLLARS' ||
    upper === 'USD ($)'
  ) {
    return { currency: 'USD' };
  }

  for (const [sym, iso] of Object.entries(FOREIGN_CURRENCY_SYMBOL_MAP)) {
    if (upper === sym || upper.startsWith(sym)) {
      return { currency: 'IDR', detectedForeignCurrency: iso };
    }
  }

  const isoMatch = /\b([A-Z]{3})\b/.exec(upper);
  if (isoMatch) {
    const code = isoMatch[1];
    if (code === 'IDR' || code === 'USD') {
      return { currency: code };
    }
    return { currency: 'IDR', detectedForeignCurrency: code };
  }

  return {
    currency: 'IDR',
    detectedForeignCurrency: upper.slice(0, 12),
  };
}

/**
 * Parses an AI-returned date string strictly (rejecting calendar overflows like `2026-02-30`
 * and unrealistic future dates beyond `today + allowFutureDays`), falling back to local today.
 */
export function sanitizeAiDateStr(raw?: unknown, allowFutureDays: number = 1): string {
  const todayStr = getTodayDateStr();
  if (!raw) return todayStr;
  const trimmed = String(raw).trim();
  if (!trimmed) return todayStr;

  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);
  const maxFutureMs = new Date(
    todayDate.getFullYear(),
    todayDate.getMonth(),
    todayDate.getDate() + Math.max(0, allowFutureDays)
  ).getTime();

  const validateYmd = (y: number, m: number, d: number): string | null => {
    if (y < 1990 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    const candidate = new Date(y, m - 1, d);
    if (
      candidate.getFullYear() !== y ||
      candidate.getMonth() !== m - 1 ||
      candidate.getDate() !== d
    ) {
      return null;
    }
    if (candidate.getTime() > maxFutureMs) return null;
    return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  // Explicit YYYY-MM-DD (or YYYY-MM-DDTHH:mm...) validated before native Date to avoid silent V8 rollover
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|[T\s])/.exec(trimmed);
  if (isoMatch) {
    return validateYmd(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3])
    ) || todayStr;
  }

  // Fallback for textual dates (e.g. "12 Oct 2026")
  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return (
      validateYmd(parsed.getFullYear(), parsed.getMonth() + 1, parsed.getDate()) ||
      todayStr
    );
  }

  return todayStr;
}

/**
 * Normalizes AI-extracted currency values (both numeric and US/EU/ID formatted strings) safely.
 * Pass `allowSigned = true` only for fields that legally represent overdrafts/signed balances.
 */
export function parseSafeAmount(
  val: unknown,
  currency: 'IDR' | 'USD' = 'IDR',
  allowSigned: boolean = false
): number {
  if (typeof val === 'number') {
    if (!Number.isFinite(val) || Math.abs(val) > MAX_SAFE_AI_AMOUNT) return 0;
    const signedVal = allowSigned ? val : Math.abs(val);
    const rounded =
      currency === 'IDR'
        ? Math.round(signedVal)
        : Math.round(signedVal * 100) / 100;
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  if (!val) return 0;
  let str = String(val).trim();
  const isNegative =
    allowSigned &&
    (/^[\u2212-]/.test(str) || /-$/.test(str) || /^\(.*\)$/.test(str));
  const sign = isNegative ? -1 : 1;

  if (currency === 'IDR') {
    // Strip trailing sen/decimal cents (.00, ,00, .50) before stripping dots
    str = str.replace(/[.,]\d{1,2}$/, '');
    const cleaned = str.replace(/\./g, '').replace(/[^0-9]/g, '');
    if (!cleaned || cleaned.length > 14) return 0;
    const parsed = parseInt(cleaned, 10);
    if (!Number.isFinite(parsed) || Math.abs(parsed) > MAX_SAFE_AI_AMOUNT) return 0;
    const result = Math.abs(parsed) * sign;
    return Object.is(result, -0) ? 0 : result;
  }

  // Handle US ("1,250.50") vs EU/ID ("1.250,50" or "12,50") formats accurately for USD
  const numericPart = str.replace(/[^0-9.,]/g, '');
  if (!numericPart) return 0;

  const lastDot = numericPart.lastIndexOf('.');
  const lastComma = numericPart.lastIndexOf(',');
  let normalized = numericPart;

  if (lastDot !== -1 && lastComma !== -1) {
    if (lastComma > lastDot) {
      // EU/ID style: "1.250,50"
      normalized = numericPart.replace(/\./g, '').replace(',', '.');
    } else {
      // US style: "1,250.50"
      normalized = numericPart.replace(/,/g, '');
    }
  } else if (lastComma !== -1) {
    const commaCount = (numericPart.match(/,/g) || []).length;
    if (commaCount === 1 && /,\d{1,2}$/.test(numericPart)) {
      // Single decimal comma: "12,50" -> "12.50"
      normalized = numericPart.replace(',', '.');
    } else {
      // Thousands grouping commas: "1,250" or "1,250,000"
      normalized = numericPart.replace(/,/g, '');
    }
  } else if (lastDot !== -1) {
    const dotCount = (numericPart.match(/\./g) || []).length;
    if (dotCount > 1) {
      normalized = /\.\d{1,2}$/.test(numericPart)
        ? numericPart.replace(/\.(?=.*\.)/g, '')
        : numericPart.replace(/\./g, '');
    }
  }

  const parsed = parseFloat(normalized);
  if (!Number.isFinite(parsed) || Math.abs(parsed) > MAX_SAFE_AI_AMOUNT) return 0;
  const result = (Math.round(Math.abs(parsed) * 100) / 100) * sign;
  return Object.is(result, -0) ? 0 : result;
}

/**
 * Rejects after `ms` or when `signal` aborts, ensuring scanner operations never hang indefinitely.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  signal?: AbortSignal,
  timeoutMessage: string = 'Request timed out. Please try again.',
  cancelMessage: string = 'Operation was cancelled.'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
      fn();
    };
    const onAbort = () => finish(() => reject(new Error(cancelMessage)));
    const timer = setTimeout(() => finish(() => reject(new Error(timeoutMessage))), ms);

    if (signal) {
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort);
    }

    promise.then(
      (value) => finish(() => resolve(value)),
      (err) => finish(() => reject(err))
    );
  });
}

export interface ProxyRequestOptions {
  serviceName: string;
  timeoutMessage: string;
  cancelMessage: string;
}

/**
 * Sends a scan payload to the configured backend proxy with an aborted fetch lifecycle
 * and optional CBT access token header (`X-REKA-Proxy-Token`).
 */
export async function postToGeminiProxy<T extends Record<string, unknown>>(
  payload: Record<string, unknown>,
  timeoutMs: number,
  signal: AbortSignal | undefined,
  options: ProxyRequestOptions
): Promise<T> {
  const { proxyUrl, proxyToken } = getGeminiScannerConfig();
  if (!isValidProxyUrl(proxyUrl)) {
    throw new Error(`${options.serviceName} proxy URL is invalid or not configured.`);
  }

  const controller = new AbortController();
  const onParentAbort = () => controller.abort();

  if (signal) {
    if (signal.aborted) {
      throw new Error(options.cancelMessage);
    }
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (proxyToken) {
    headers['X-REKA-Proxy-Token'] = proxyToken;
  }

  try {
    const res = await withTimeout(
      fetch(proxyUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal,
      }),
      timeoutMs,
      signal,
      options.timeoutMessage,
      options.cancelMessage
    );

    if (!res.ok) {
      if (res.status === 413) {
        throw new Error(
          'The selected file is too large to process right now. Please try a smaller photo or fewer PDF pages.'
        );
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          `${options.serviceName} could not authenticate with the server. Please update the app or try again later.`
        );
      }
      if (res.status === 429 || res.status === 503) {
        throw new Error(
          `${options.serviceName} is busy right now (status ${res.status}, too many requests).`
        );
      }
      throw new Error(`${options.serviceName} is unavailable right now (status ${res.status}).`);
    }

    const data = await res.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error(`Invalid format returned by ${options.serviceName.toLowerCase()}.`);
    }
    return data as T;
  } catch (err) {
    controller.abort();
    throw err;
  } finally {
    if (signal) {
      signal.removeEventListener('abort', onParentAbort);
    }
  }
}
