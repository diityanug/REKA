import { CurrencyType, InvestmentAsset, InvestmentSnapshot } from '../types';
import { formatDate } from './formatters';

export type InvestmentChartRange = '1W' | '1M' | '1Y' | '3Y' | '5Y' | 'ALL';

export const INVESTMENT_CHART_RANGES: readonly InvestmentChartRange[] = [
  '1W',
  '1M',
  '1Y',
  '3Y',
  '5Y',
  'ALL',
];

export type InvestmentChartMetricMode = 'fx_rate' | 'unit_price' | 'total_value';

export interface InvestmentChartPoint {
  date: string; // YYYY-MM-DD
  value: number; // metric value plotted on Y-axis (FX rate, unit price, or total value)
  totalValue: number; // total asset value at that date (in asset currency / IDR for FX)
  quantity: number;
  dayMs: number; // UTC midnight ms for accurate time-proportional X positioning
  source: InvestmentSnapshot['source'];
}

export interface InvestmentChartSeriesResult {
  range: InvestmentChartRange;
  available: boolean;
  metricMode: InvestmentChartMetricMode;
  metricLabel: string;
  displayCurrency: CurrencyType;
  points: InvestmentChartPoint[];
  firstDate: string | null;
  latestDate: string | null;
  elapsedDays: number;
  delta: number;
  deltaPct: number | null;
  direction: 'up' | 'down' | 'flat';
  emptyReason: string | null;
}

const MS_PER_DAY = 86_400_000;
const MAX_RENDER_POINTS = 72;

interface RangeSpec {
  windowDays: number | null;
  minElapsedDays: number;
  minPoints: number;
  label: string;
}

const RANGE_SPECS: Record<InvestmentChartRange, RangeSpec> = {
  '1W': { windowDays: 7, minElapsedDays: 1, minPoints: 2, label: '1W' },
  '1M': { windowDays: 30, minElapsedDays: 8, minPoints: 2, label: '1M' },
  '1Y': { windowDays: 365, minElapsedDays: 365, minPoints: 2, label: '1Y' },
  '3Y': { windowDays: 1095, minElapsedDays: 1095, minPoints: 2, label: '3Y' },
  '5Y': { windowDays: 1825, minElapsedDays: 1825, minPoints: 2, label: '5Y' },
  ALL: { windowDays: null, minElapsedDays: 0, minPoints: 1, label: 'All Time' },
};

export function parseIsoDateToUtcMs(dateStr: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateStr || '').trim().slice(0, 10));
  if (!m) return NaN;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== y ||
    check.getUTCMonth() !== mo - 1 ||
    check.getUTCDate() !== d
  ) {
    return NaN;
  }
  return ms;
}

function getTodayIsoFallback(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Downsamples a long daily series while always preserving the start, end,
 * and extreme min/max points inside each bucket so peaks/troughs never disappear.
 */
export function downsampleChartPoints(
  points: readonly InvestmentChartPoint[],
  maxPoints: number = MAX_RENDER_POINTS
): InvestmentChartPoint[] {
  if (points.length <= maxPoints || maxPoints < 4) {
    return [...points];
  }
  const first = points[0];
  const last = points[points.length - 1];
  const interior = points.slice(1, -1);
  const bucketCount = Math.max(1, Math.floor((maxPoints - 2) / 2));
  const bucketSize = interior.length / bucketCount;
  const result: InvestmentChartPoint[] = [first];

  for (let b = 0; b < bucketCount; b += 1) {
    const start = Math.floor(b * bucketSize);
    const end = Math.min(interior.length, Math.floor((b + 1) * bucketSize));
    if (start >= end) continue;

    let minIdx = start;
    let maxIdx = start;
    for (let i = start + 1; i < end; i += 1) {
      if (interior[i].value < interior[minIdx].value) minIdx = i;
      if (interior[i].value > interior[maxIdx].value) maxIdx = i;
    }

    if (minIdx === maxIdx) {
      result.push(interior[minIdx]);
    } else if (minIdx < maxIdx) {
      result.push(interior[minIdx], interior[maxIdx]);
    } else {
      result.push(interior[maxIdx], interior[minIdx]);
    }
  }

  result.push(last);
  return result;
}

/**
 * Normalizes raw SQLite snapshots for a single asset into clean, sorted daily chart points
 * using the honest metric (FX rate for currencies, per-unit price when quantity is tracked,
 * or total asset value otherwise).
 */
export function resolveAssetChartPoints(params: {
  asset: InvestmentAsset;
  snapshots: readonly InvestmentSnapshot[];
  todayStr?: string;
  liveFxRate?: number;
  fxCode?: string;
}): {
  metricMode: InvestmentChartMetricMode;
  metricLabel: string;
  displayCurrency: CurrencyType;
  allPoints: InvestmentChartPoint[];
} {
  const { asset, snapshots, liveFxRate, fxCode } = params;
  const todayIso =
    params.todayStr && Number.isFinite(parseIsoDateToUtcMs(params.todayStr))
      ? params.todayStr
      : getTodayIsoFallback();

  const isFx = asset.type === 'fx';
  const normalizedFxCode = (fxCode || asset.unitLabel || asset.currency || 'USD')
    .trim()
    .toUpperCase();

  // Deduplicate by date (latest wins) & sort ascending
  const byDate = new Map<string, InvestmentSnapshot>();
  for (const s of snapshots) {
    if (s.assetId !== asset.id) continue;
    const ms = parseIsoDateToUtcMs(s.snapshotDate);
    if (!Number.isFinite(ms)) continue;
    byDate.set(s.snapshotDate, s);
  }

  const ordered = Array.from(byDate.values()).sort((a, b) =>
    a.snapshotDate.localeCompare(b.snapshotDate)
  );

  // Determine metric mode
  const hasQty = (asset.quantity ?? 0) > 0;
  const unitPriceSnapshotsCount = ordered.filter((s) => s.unitPrice > 0).length;
  const useUnitPrice =
    !isFx && hasQty && (ordered.length === 0 || unitPriceSnapshotsCount === ordered.length);

  const metricMode: InvestmentChartMetricMode = isFx
    ? 'fx_rate'
    : useUnitPrice
      ? 'unit_price'
      : 'total_value';

  const unitName = asset.unitLabel?.trim();
  const metricLabel = isFx
    ? `Rate / ${normalizedFxCode}`
    : useUnitPrice
      ? unitName
        ? `Price / ${unitName}`
        : 'Price / unit'
      : 'Asset Value';

  const displayCurrency: CurrencyType = isFx ? 'IDR' : asset.currency;

  const points: InvestmentChartPoint[] = [];
  for (const s of ordered) {
    const dayMs = parseIsoDateToUtcMs(s.snapshotDate);
    if (!Number.isFinite(dayMs)) continue;
    let plottedValue = 0;
    if (metricMode === 'fx_rate') {
      plottedValue =
        s.unitPrice > 0 ? s.unitPrice : s.quantity > 0 && s.value > 0 ? s.value / s.quantity : 0;
    } else if (metricMode === 'unit_price') {
      plottedValue = s.unitPrice > 0 ? s.unitPrice : s.quantity > 0 ? s.value / s.quantity : 0;
    } else {
      plottedValue = s.value;
    }
    if (!Number.isFinite(plottedValue) || plottedValue <= 0) continue;

    points.push({
      date: s.snapshotDate,
      value: plottedValue,
      totalValue: s.value,
      quantity: s.quantity,
      dayMs,
      source: s.source,
    });
  }

  // Ensure FX reflects freshest live rate on today's point (without waiting for reload)
  if (isFx && liveFxRate && Number.isFinite(liveFxRate) && liveFxRate > 0) {
    const todayMs = parseIsoDateToUtcMs(todayIso);
    if (Number.isFinite(todayMs)) {
      const qty = asset.quantity ?? 0;
      const liveTotal = qty > 0 ? Math.round(qty * liveFxRate) : asset.currentValue;
      const last = points[points.length - 1];
      if (!last) {
        points.push({
          date: todayIso,
          value: liveFxRate,
          totalValue: liveTotal,
          quantity: qty,
          dayMs: todayMs,
          source: 'fx_refresh',
        });
      } else if (last.date === todayIso) {
        points[points.length - 1] = {
          ...last,
          value: liveFxRate,
          totalValue: liveTotal,
          quantity: qty,
        };
      } else if (todayMs > last.dayMs && Math.abs(last.value - liveFxRate) > 1e-4) {
        points.push({
          date: todayIso,
          value: liveFxRate,
          totalValue: liveTotal,
          quantity: qty,
          dayMs: todayMs,
          source: 'fx_refresh',
        });
      }
    }
  }

  // Fallback baseline if asset has value but DB snapshots haven't synced yet
  if (points.length === 0 && asset.currentValue > 0) {
    const fallbackDate =
      (asset.updatedAt && Number.isFinite(parseIsoDateToUtcMs(asset.updatedAt.slice(0, 10)))
        ? asset.updatedAt.slice(0, 10)
        : todayIso);
    const fallbackMs = parseIsoDateToUtcMs(fallbackDate);
    const qty = asset.quantity ?? 0;
    const val =
      metricMode === 'unit_price' && qty > 0
        ? asset.currentValue / qty
        : asset.currentValue;
    if (Number.isFinite(fallbackMs) && val > 0) {
      points.push({
        date: fallbackDate,
        value: val,
        totalValue: asset.currentValue,
        quantity: qty,
        dayMs: fallbackMs,
        source: 'initial',
      });
    }
  }

  return {
    metricMode,
    metricLabel,
    displayCurrency,
    allPoints: points,
  };
}

/**
 * Evaluates a single timeframe (`1W`, `1M`, `1Y`, `3Y`, `5Y`, `ALL`) against an asset's
 * daily snapshots, enforcing honest minimum-age gating so long ranges show empty states
 * until enough real history has accumulated.
 */
export function buildInvestmentChartSeries(params: {
  asset: InvestmentAsset;
  snapshots: readonly InvestmentSnapshot[];
  range: InvestmentChartRange;
  todayStr?: string;
  liveFxRate?: number;
  fxCode?: string;
}): InvestmentChartSeriesResult {
  const { range } = params;
  const todayIso =
    params.todayStr && Number.isFinite(parseIsoDateToUtcMs(params.todayStr))
      ? params.todayStr
      : getTodayIsoFallback();
  const todayMs = parseIsoDateToUtcMs(todayIso);

  const { metricMode, metricLabel, displayCurrency, allPoints } = resolveAssetChartPoints(params);

  if (allPoints.length === 0) {
    return {
      range,
      available: false,
      metricMode,
      metricLabel,
      displayCurrency,
      points: [],
      firstDate: null,
      latestDate: null,
      elapsedDays: 0,
      delta: 0,
      deltaPct: null,
      direction: 'flat',
      emptyReason: 'No price history recorded yet.',
    };
  }

  const firstPoint = allPoints[0];
  const latestPoint = allPoints[allPoints.length - 1];
  const refEndMs = Math.max(todayMs, latestPoint.dayMs);
  const elapsedDays = Math.max(0, Math.floor((refEndMs - firstPoint.dayMs) / MS_PER_DAY));
  const spec = RANGE_SPECS[range];

  if (range === 'ALL') {
    const sampled = downsampleChartPoints(allPoints);
    const startVal = sampled[0].value;
    const endVal = sampled[sampled.length - 1].value;
    const delta = endVal - startVal;
    const deltaPct = startVal > 0 ? (delta / startVal) * 100 : null;
    const flatEps = displayCurrency === 'IDR' && metricMode !== 'fx_rate' ? 0.5 : 0.005;
    const direction =
      sampled.length < 2 || Math.abs(delta) < flatEps ? 'flat' : delta > 0 ? 'up' : 'down';

    return {
      range,
      available: true,
      metricMode,
      metricLabel,
      displayCurrency,
      points: sampled,
      firstDate: firstPoint.date,
      latestDate: latestPoint.date,
      elapsedDays,
      delta: sampled.length < 2 ? 0 : delta,
      deltaPct: sampled.length < 2 ? 0 : deltaPct,
      direction,
      emptyReason: null,
    };
  }

  // Honest history-age gate: e.g., 1Y is unavailable until asset has >= 365 days of history
  if (elapsedDays < spec.minElapsedDays) {
    return {
      range,
      available: false,
      metricMode,
      metricLabel,
      displayCurrency,
      points: [],
      firstDate: firstPoint.date,
      latestDate: latestPoint.date,
      elapsedDays,
      delta: 0,
      deltaPct: null,
      direction: 'flat',
      emptyReason: `No ${spec.label} history yet · Tracking since ${formatDate(firstPoint.date)}`,
    };
  }

  const cutoffMs = refEndMs - (spec.windowDays ?? 0) * MS_PER_DAY;
  let windowPoints = allPoints.filter((p) => p.dayMs >= cutoffMs);

  // For long ranges (1Y / 3Y / 5Y) where elapsed age qualifies, carry the nearest prior
  // boundary point only if the window alone has fewer than 2 points (e.g. infrequent updates).
  if (
    windowPoints.length < spec.minPoints &&
    spec.windowDays !== null &&
    spec.windowDays >= 365
  ) {
    const priorPoints = allPoints.filter((p) => p.dayMs < cutoffMs);
    if (priorPoints.length > 0 && windowPoints.length > 0) {
      windowPoints = [priorPoints[priorPoints.length - 1], ...windowPoints];
    }
  }

  if (windowPoints.length < spec.minPoints) {
    return {
      range,
      available: false,
      metricMode,
      metricLabel,
      displayCurrency,
      points: [],
      firstDate: firstPoint.date,
      latestDate: latestPoint.date,
      elapsedDays,
      delta: 0,
      deltaPct: null,
      direction: 'flat',
      emptyReason: `No ${spec.label} history yet · Tracking since ${formatDate(firstPoint.date)}`,
    };
  }

  const sampled = downsampleChartPoints(windowPoints);
  const startVal = sampled[0].value;
  const endVal = sampled[sampled.length - 1].value;
  const delta = endVal - startVal;
  const deltaPct = startVal > 0 ? (delta / startVal) * 100 : null;
  const flatEps = displayCurrency === 'IDR' && metricMode !== 'fx_rate' ? 0.5 : 0.005;
  const direction = Math.abs(delta) < flatEps ? 'flat' : delta > 0 ? 'up' : 'down';

  return {
    range,
    available: true,
    metricMode,
    metricLabel,
    displayCurrency,
    points: sampled,
    firstDate: firstPoint.date,
    latestDate: latestPoint.date,
    elapsedDays,
    delta,
    deltaPct,
    direction,
    emptyReason: null,
  };
}

/**
 * Computes availability map for all 6 ranges so the timeframe selector can subtly
 * dim ranges that do not yet have enough recorded history.
 */
export function getInvestmentChartRangeAvailability(params: {
  asset: InvestmentAsset;
  snapshots: readonly InvestmentSnapshot[];
  todayStr?: string;
  liveFxRate?: number;
  fxCode?: string;
}): Record<InvestmentChartRange, boolean> {
  const out = {} as Record<InvestmentChartRange, boolean>;
  for (const range of INVESTMENT_CHART_RANGES) {
    out[range] = buildInvestmentChartSeries({ ...params, range }).available;
  }
  return out;
}

/**
 * Picks the most useful initial range when opening Asset Detail:
 * prefers 1W (immediate day-by-day view), then 1M, then ALL (always available).
 */
export function getDefaultInvestmentChartRange(
  availability: Record<InvestmentChartRange, boolean>
): InvestmentChartRange {
  if (availability['1W']) return '1W';
  if (availability['1M']) return '1M';
  return 'ALL';
}
