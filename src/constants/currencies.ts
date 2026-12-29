export interface FxCurrencyMeta {
  code: string;
  name: string;
  shortName: string;
  symbol: string;
  decimals: number;
  fallbackRateIdr: number;
  color: string;
  tintBg: string;
}

export const FX_CURRENCIES: FxCurrencyMeta[] = [
  {
    code: 'USD',
    name: 'US Dollar',
    shortName: 'USD',
    symbol: '$',
    decimals: 2,
    fallbackRateIdr: 16000,
    color: '#1F6E43',
    tintBg: '#EAF7EF',
  },
  {
    code: 'SGD',
    name: 'Singapore Dollar',
    shortName: 'SGD',
    symbol: 'S$',
    decimals: 2,
    fallbackRateIdr: 12000,
    color: '#0F766E',
    tintBg: '#EBF7F4',
  },
  {
    code: 'EUR',
    name: 'Euro',
    shortName: 'EUR',
    symbol: '€',
    decimals: 2,
    fallbackRateIdr: 17500,
    color: '#1D4ED8',
    tintBg: '#EDF5FF',
  },
  {
    code: 'JPY',
    name: 'Japanese Yen',
    shortName: 'JPY',
    symbol: '¥',
    decimals: 0,
    fallbackRateIdr: 105,
    color: '#B0492C',
    tintBg: '#FDF0ED',
  },
  {
    code: 'AUD',
    name: 'Australian Dollar',
    shortName: 'AUD',
    symbol: 'A$',
    decimals: 2,
    fallbackRateIdr: 10500,
    color: '#9A4409',
    tintBg: '#FFFBEB',
  },
  {
    code: 'GBP',
    name: 'British Pound',
    shortName: 'GBP',
    symbol: '£',
    decimals: 2,
    fallbackRateIdr: 20500,
    color: '#4338CA',
    tintBg: '#EEF2FF',
  },
  {
    code: 'MYR',
    name: 'Malaysian Ringgit',
    shortName: 'MYR',
    symbol: 'RM ',
    decimals: 2,
    fallbackRateIdr: 3650,
    color: '#0D6E6E',
    tintBg: '#E8F6F6',
  },
  {
    code: 'CHF',
    name: 'Swiss Franc',
    shortName: 'CHF',
    symbol: 'CHF ',
    decimals: 2,
    fallbackRateIdr: 18200,
    color: '#991B1B',
    tintBg: '#FEF2F2',
  },
  {
    code: 'CNY',
    name: 'Chinese Yuan',
    shortName: 'CNY',
    symbol: '¥',
    decimals: 2,
    fallbackRateIdr: 2200,
    color: '#B91C1C',
    tintBg: '#FDF2F2',
  },
  {
    code: 'HKD',
    name: 'Hong Kong Dollar',
    shortName: 'HKD',
    symbol: 'HK$',
    decimals: 2,
    fallbackRateIdr: 2060,
    color: '#7E22CE',
    tintBg: '#FAF5FF',
  },
  {
    code: 'KRW',
    name: 'South Korean Won',
    shortName: 'KRW',
    symbol: '₩',
    decimals: 0,
    fallbackRateIdr: 11.5,
    color: '#334155',
    tintBg: '#F1F5F9',
  },
];

export const FX_CURRENCY_MAP: Record<string, FxCurrencyMeta> = FX_CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item;
    return acc;
  },
  {} as Record<string, FxCurrencyMeta>
);

export const DEFAULT_FX_RATES_TO_IDR: Record<string, number> = FX_CURRENCIES.reduce(
  (acc, item) => {
    acc[item.code] = item.fallbackRateIdr;
    return acc;
  },
  {} as Record<string, number>
);

export function normalizeFxCode(raw: string | undefined | null): string {
  const cleaned = String(raw || '').trim().toUpperCase();
  if (cleaned && FX_CURRENCY_MAP[cleaned]) return cleaned;
  return 'USD';
}

export function getFxCurrencyMeta(code: string | undefined | null): FxCurrencyMeta {
  const norm = normalizeFxCode(code);
  return FX_CURRENCY_MAP[norm] || FX_CURRENCIES[0];
}

export function getFxRateToIdr(
  code: string | undefined | null,
  ratesToIdr?: Record<string, number>,
  usdFallbackRate?: number
): number {
  const norm = normalizeFxCode(code);
  const fromMap = ratesToIdr?.[norm];
  if (typeof fromMap === 'number' && Number.isFinite(fromMap) && fromMap > 0) {
    return fromMap;
  }
  if (norm === 'USD' && typeof usdFallbackRate === 'number' && Number.isFinite(usdFallbackRate) && usdFallbackRate > 0) {
    return usdFallbackRate;
  }
  return getFxCurrencyMeta(norm).fallbackRateIdr;
}

export function roundFxRate(rate: number): number {
  if (!Number.isFinite(rate) || rate <= 0) return 0;
  if (rate >= 100) return Math.round(rate);
  return Math.round(rate * 100) / 100;
}

export function formatForeignAmount(
  amount: number,
  code: string | undefined | null,
  privacyMode: boolean = false
): string {
  const meta = getFxCurrencyMeta(code);
  if (privacyMode) return `${meta.symbol}••••`;
  const safe = Number.isFinite(amount) ? amount : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const formatted =
    meta.decimals === 0
      ? Math.round(abs).toLocaleString('en-US')
      : abs.toLocaleString('en-US', {
          minimumFractionDigits: abs % 1 === 0 ? 0 : 2,
          maximumFractionDigits: 2,
        });
  return `${sign}${meta.symbol}${formatted}`;
}

export function formatFxRateIdr(rate: number): string {
  if (!Number.isFinite(rate) || rate <= 0) return 'Rp 0';
  if (rate >= 100) {
    return `Rp ${Math.round(rate).toLocaleString('id-ID')}`;
  }
  return `Rp ${rate.toLocaleString('id-ID', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}
