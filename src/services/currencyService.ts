import { getSetting, setSetting } from './database';

const EXCHANGE_RATE_API_URL = 'https://open.er-api.com/v6/latest/USD';
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours cache window

export interface ExchangeRateResult {
  rate: number;
  lastUpdated: string;
  isLive: boolean;
  fromCache: boolean;
}

let inFlightRatePromise: Promise<ExchangeRateResult> | null = null;

/**
 * Fetches the live USD to IDR exchange rate.
 * Uses a 6-hour SQLite cache for offline resilience and deduplicates concurrent network fetches.
 */
export async function getLiveExchangeRate(forceRefresh = false): Promise<ExchangeRateResult> {
  const cachedRateStr = await getSetting('usd_idr_rate', '16000');
  const cachedTimestamp = await getSetting('usd_idr_rate_updated_at', '');
  const parsedCachedRate = Number(cachedRateStr);
  const cachedRate =
    Number.isFinite(parsedCachedRate) && parsedCachedRate > 5000 && parsedCachedRate < 100000
      ? Math.round(parsedCachedRate)
      : 16000;

  const now = Date.now();
  const lastUpdatedTime = cachedTimestamp ? new Date(cachedTimestamp).getTime() : 0;
  const isCacheValid =
    Number.isFinite(lastUpdatedTime) &&
    lastUpdatedTime > 0 &&
    now >= lastUpdatedTime &&
    now - lastUpdatedTime < CACHE_TTL_MS;

  if (!forceRefresh && isCacheValid && cachedRate > 0) {
    return {
      rate: cachedRate,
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
      const rawRate = data?.rates?.IDR;

      if (typeof rawRate === 'number' && rawRate > 5000 && rawRate < 100000) {
        const roundedRate = Math.round(rawRate);
        const isoNow = new Date().toISOString();

        await setSetting('usd_idr_rate', String(roundedRate));
        await setSetting('usd_idr_rate_updated_at', isoNow);

        return {
          rate: roundedRate,
          lastUpdated: isoNow,
          isLive: true,
          fromCache: false,
        };
      }

      throw new Error('Invalid rate format received from provider');
    } catch {
      // Offline or network error: gracefully fall back to cached rate without fabricating a fresh timestamp
      return {
        rate: cachedRate,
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
