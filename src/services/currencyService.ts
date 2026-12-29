import { getSetting, setSetting } from './database';
import {
  DEFAULT_FX_RATES_TO_IDR,
  FX_CURRENCIES,
  roundFxRate,
} from '../constants/currencies';

const EXCHANGE_RATE_API_URL = 'https://open.er-api.com/v6/latest/USD';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours cache window
const FX_RATES_CACHE_KEY = 'fx_rates_idr_json';

export interface ExchangeRateResult {
  rate: number;
  ratesToIdr: Record<string, number>;
  lastUpdated: string;
  isLive: boolean;
  fromCache: boolean;
}

let inFlightRatePromise: Promise<ExchangeRateResult> | null = null;

function buildFallbackRates(usdIdrRate: number): Record<string, number> {
  const scale =
    Number.isFinite(usdIdrRate) && usdIdrRate > 5000 && usdIdrRate < 100000
      ? usdIdrRate / DEFAULT_FX_RATES_TO_IDR.USD
      : 1;
  const out: Record<string, number> = {};
  FX_CURRENCIES.forEach((c) => {
    out[c.code] =
      c.code === 'USD'
        ? Math.round(usdIdrRate)
        : roundFxRate(c.fallbackRateIdr * scale);
  });
  return out;
}

function parseCachedFxRates(rawJson: string, usdIdrRate: number): Record<string, number> {
  const base = buildFallbackRates(usdIdrRate);
  if (!rawJson) return base;
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object') return base;
    FX_CURRENCIES.forEach((c) => {
      const val = Number((parsed as Record<string, unknown>)[c.code]);
      if (Number.isFinite(val) && val > 0 && val < 1e8) {
        base[c.code] = roundFxRate(val);
      }
    });
    if (usdIdrRate > 5000 && usdIdrRate < 100000) {
      base.USD = Math.round(usdIdrRate);
    }
    return base;
  } catch {
    return base;
  }
}

/**
 * Fetches live USD and multi-currency FX rates to IDR in a single API call.
 * Uses a 6-hour SQLite cache for offline resilience and deduplicates concurrent fetches.
 */
export async function getLiveExchangeRate(forceRefresh = false): Promise<ExchangeRateResult> {
  const [cachedRateStr, cachedTimestamp, cachedRatesJson] = await Promise.all([
    getSetting('usd_idr_rate', '16000'),
    getSetting('usd_idr_rate_updated_at', ''),
    getSetting(FX_RATES_CACHE_KEY, ''),
  ]);
  const parsedCachedRate = Number(cachedRateStr);
  const cachedRate =
    Number.isFinite(parsedCachedRate) && parsedCachedRate > 5000 && parsedCachedRate < 100000
      ? Math.round(parsedCachedRate)
      : 16000;
  const cachedRatesToIdr = parseCachedFxRates(cachedRatesJson, cachedRate);

  const now = Date.now();
  const lastUpdatedTime = cachedTimestamp ? new Date(cachedTimestamp).getTime() : 0;
  const isCacheValid =
    Number.isFinite(lastUpdatedTime) &&
    lastUpdatedTime > 0 &&
    now >= lastUpdatedTime &&
    now - lastUpdatedTime < CACHE_TTL_MS &&
    Boolean(cachedRatesJson);

  if (!forceRefresh && isCacheValid && cachedRate > 0) {
    return {
      rate: cachedRate,
      ratesToIdr: cachedRatesToIdr,
      lastUpdated: cachedTimestamp,
      isLive: true,
      fromCache: true,
    };
  }

  if (inFlightRatePromise) {
    return inFlightRatePromise;
  }

  const fetchTask = (async (): Promise<ExchangeRateResult> => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 6000);
    try {
      const response = await fetch(EXCHANGE_RATE_API_URL, {
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Exchange rate provider returned status ${response.status}`);
      }

      const data = await response.json();
      const rawIdr = data?.rates?.IDR;

      if (typeof rawIdr === 'number' && rawIdr > 5000 && rawIdr < 100000) {
        const roundedUsdIdr = Math.round(rawIdr);
        const isoNow = new Date().toISOString();
        const nextRates: Record<string, number> = { ...cachedRatesToIdr, USD: roundedUsdIdr };

        FX_CURRENCIES.forEach((c) => {
          if (c.code === 'USD') {
            nextRates.USD = roundedUsdIdr;
            return;
          }
          const perUsd = data?.rates?.[c.code];
          if (typeof perUsd === 'number' && Number.isFinite(perUsd) && perUsd > 0) {
            const idrPerUnit = rawIdr / perUsd;
            if (Number.isFinite(idrPerUnit) && idrPerUnit > 0 && idrPerUnit < 1e8) {
              nextRates[c.code] = roundFxRate(idrPerUnit);
            }
          }
        });

        await Promise.all([
          setSetting('usd_idr_rate', String(roundedUsdIdr)),
          setSetting('usd_idr_rate_updated_at', isoNow),
          setSetting(FX_RATES_CACHE_KEY, JSON.stringify(nextRates)),
        ]);

        return {
          rate: roundedUsdIdr,
          ratesToIdr: nextRates,
          lastUpdated: isoNow,
          isLive: true,
          fromCache: false,
        };
      }

      throw new Error('Invalid rate format received from provider');
    } catch {
      // Offline or network error: gracefully fall back to cached rates without fabricating a fresh timestamp
      return {
        rate: cachedRate,
        ratesToIdr: cachedRatesToIdr,
        lastUpdated: cachedTimestamp || '',
        isLive: false,
        fromCache: true,
      };
    } finally {
      clearTimeout(timeoutId);
      inFlightRatePromise = null;
    }
  })();

  inFlightRatePromise = fetchTask;
  return fetchTask;
}
