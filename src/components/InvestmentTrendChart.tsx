import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Stop,
} from 'react-native-svg';
import { formatFxRateIdr } from '../constants/currencies';
import { Palette, Typography } from '../theme/tokens';
import { CurrencyType, InvestmentAsset, InvestmentSnapshot } from '../types';
import { formatCurrency, formatDate } from '../utils/formatters';
import { AppHaptics } from '../utils/haptics';
import {
  INVESTMENT_CHART_RANGES,
  InvestmentChartMetricMode,
  InvestmentChartRange,
  buildInvestmentChartSeries,
  getDefaultInvestmentChartRange,
  getInvestmentChartRangeAvailability,
} from '../utils/investmentHistory';
import { useSyncOnChange } from '../hooks/useSyncOnChange';

const CHART_HEIGHT = 132;
const PAD_X = 6;
const PAD_TOP = 14;
const PAD_BOTTOM = 12;

interface InvestmentTrendChartProps {
  asset: InvestmentAsset;
  snapshots: readonly InvestmentSnapshot[];
  todayStr: string;
  liveFxRate?: number;
  fxCode?: string;
  privacyMode: boolean;
  onScrubStateChange?: (scrubbing: boolean) => void;
}

function formatMetricAmount(
  value: number,
  metricMode: InvestmentChartMetricMode,
  currency: CurrencyType,
  privacyMode: boolean
): string {
  if (privacyMode) return '••••••';
  if (metricMode === 'fx_rate') {
    return formatFxRateIdr(value);
  }
  if (metricMode === 'unit_price' && currency === 'IDR' && value > 0 && value < 1000) {
    // Preserve decimals for small per-unit NAVs (e.g. RDPU Rp 1,842.50 or Rp 985.25)
    const formatted = value.toLocaleString('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    return `Rp ${formatted}`;
  }
  return formatCurrency(value, currency, false);
}

function formatDeltaAmount(
  delta: number,
  metricMode: InvestmentChartMetricMode,
  currency: CurrencyType
): string {
  const abs = Math.abs(delta);
  const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
  if (metricMode === 'fx_rate') {
    return `${sign}${formatFxRateIdr(abs)}`;
  }
  if (metricMode === 'unit_price' && currency === 'IDR' && abs > 0 && abs < 1000) {
    const formatted = abs.toLocaleString('id-ID', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
    return `${sign}Rp ${formatted}`;
  }
  return `${sign}${formatCurrency(abs, currency, false)}`;
}

function formatShortAnchorDate(dateStr: string, includeYear: boolean): string {
  const full = formatDate(dateStr);
  if (includeYear) return full;
  // formatDate returns e.g. "31 Dec 2026" -> trim trailing year for compact weekly/monthly anchors
  return full.replace(/\s+\d{4}$/, '');
}

export const InvestmentTrendChart: React.FC<InvestmentTrendChartProps> = React.memo(({
  asset,
  snapshots,
  todayStr,
  liveFxRate,
  fxCode,
  privacyMode,
  onScrubStateChange,
}) => {
  const { width: windowWidth } = useWindowDimensions();
  const [chartWidth, setChartWidth] = useState<number>(() =>
    Math.max(240, Math.round(windowWidth - 40))
  );

  const availability = useMemo(
    () =>
      getInvestmentChartRangeAvailability({
        asset,
        snapshots,
        todayStr,
        liveFxRate,
        fxCode,
      }),
    [asset, snapshots, todayStr, liveFxRate, fxCode]
  );

  const defaultRange = useMemo(
    () => getDefaultInvestmentChartRange(availability),
    [availability]
  );

  const [selectedRange, setSelectedRange] = useState<InvestmentChartRange>(defaultRange);
  const [scrubIndex, setScrubIndex] = useState<number | null>(null);

  useSyncOnChange([asset.id], () => {
    setSelectedRange(defaultRange);
    setScrubIndex(null);
  });

  const series = useMemo(
    () =>
      buildInvestmentChartSeries({
        asset,
        snapshots,
        range: selectedRange,
        todayStr,
        liveFxRate,
        fxCode,
      }),
    [asset, snapshots, selectedRange, todayStr, liveFxRate, fxCode]
  );

  const plotCoords = useMemo(() => {
    const pts = series.points;
    if (!series.available || pts.length === 0) return [];
    const innerWidth = Math.max(40, chartWidth - PAD_X * 2);
    const innerHeight = Math.max(40, CHART_HEIGHT - PAD_TOP - PAD_BOTTOM);
    const midY = PAD_TOP + innerHeight / 2;

    if (pts.length === 1) {
      return [
        {
          ...pts[0],
          x: PAD_X + innerWidth,
          y: midY,
        },
      ];
    }

    const minMs = pts[0].dayMs;
    const maxMs = pts[pts.length - 1].dayMs;
    const msSpan = Math.max(1, maxMs - minMs);

    let minVal = pts[0].value;
    let maxVal = pts[0].value;
    for (let i = 1; i < pts.length; i += 1) {
      if (pts[i].value < minVal) minVal = pts[i].value;
      if (pts[i].value > maxVal) maxVal = pts[i].value;
    }
    const valSpan = maxVal - minVal;
    const isFlat = privacyMode || valSpan < 1e-6;
    const usableTop = PAD_TOP + innerHeight * 0.1;
    const usableHeight = innerHeight * 0.8;

    return pts.map((p, idx) => {
      const t = maxMs > minMs ? (p.dayMs - minMs) / msSpan : idx / (pts.length - 1);
      const x = PAD_X + t * innerWidth;
      const y = isFlat ? midY : usableTop + (1 - (p.value - minVal) / valSpan) * usableHeight;
      return { ...p, x, y };
    });
  }, [series.available, series.points, chartWidth, privacyMode]);

  const { linePath, areaPath, baselineY } = useMemo(() => {
    if (plotCoords.length < 2) {
      return {
        linePath: '',
        areaPath: '',
        baselineY: CHART_HEIGHT / 2,
      };
    }
    const first = plotCoords[0];
    const last = plotCoords[plotCoords.length - 1];
    const lPath = plotCoords
      .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
      .join(' ');
    const bottomY = CHART_HEIGHT - PAD_BOTTOM + 4;
    const aPath = `${lPath} L ${last.x.toFixed(1)} ${bottomY.toFixed(1)} L ${first.x.toFixed(1)} ${bottomY.toFixed(1)} Z`;
    return {
      linePath: lPath,
      areaPath: aPath,
      baselineY: first.y,
    };
  }, [plotCoords]);

  const canScrub = series.available && plotCoords.length >= 2 && !privacyMode;

  const coordsRef = useRef(plotCoords);
  const canScrubRef = useRef(canScrub);
  const onScrubStateChangeRef = useRef(onScrubStateChange);
  const lastScrubIdxRef = useRef<number | null>(null);
  const touchStartXRef = useRef<number>(0);

  useEffect(() => {
    coordsRef.current = plotCoords;
    canScrubRef.current = canScrub;
    onScrubStateChangeRef.current = onScrubStateChange;
  }, [plotCoords, canScrub, onScrubStateChange]);

  useEffect(() => {
    return () => {
      onScrubStateChangeRef.current?.(false);
    };
  }, []);

  const resolveNearestIndex = (targetX: number): number | null => {
    const coords = coordsRef.current;
    if (coords.length < 2) return null;
    let bestIdx = 0;
    let bestDist = Math.abs(coords[0].x - targetX);
    for (let i = 1; i < coords.length; i += 1) {
      const dist = Math.abs(coords[i].x - targetX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return bestIdx;
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canScrubRef.current,
        onMoveShouldSetPanResponder: (_, g) =>
          canScrubRef.current && Math.abs(g.dx) > Math.abs(g.dy) && Math.abs(g.dx) > 4,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt) => {
          if (!canScrubRef.current) return;
          const startX = evt.nativeEvent.locationX;
          touchStartXRef.current = startX;
          onScrubStateChangeRef.current?.(true);
          const idx = resolveNearestIndex(startX);
          if (idx !== null) {
            lastScrubIdxRef.current = idx;
            setScrubIndex(idx);
            AppHaptics.selection();
          }
        },
        onPanResponderMove: (_, g) => {
          if (!canScrubRef.current) return;
          const idx = resolveNearestIndex(touchStartXRef.current + g.dx);
          if (idx !== null && idx !== lastScrubIdxRef.current) {
            lastScrubIdxRef.current = idx;
            setScrubIndex(idx);
            AppHaptics.selection();
          }
        },
        onPanResponderRelease: () => {
          lastScrubIdxRef.current = null;
          setScrubIndex(null);
          onScrubStateChangeRef.current?.(false);
        },
        onPanResponderTerminate: () => {
          lastScrubIdxRef.current = null;
          setScrubIndex(null);
          onScrubStateChangeRef.current?.(false);
        },
      }),
    []
  );

  const safeScrubIdx =
    scrubIndex !== null && scrubIndex >= 0 && scrubIndex < plotCoords.length
      ? scrubIndex
      : null;
  const activeScrubPoint = safeScrubIdx !== null ? plotCoords[safeScrubIdx] : null;
  const firstPt = plotCoords.length > 0 ? plotCoords[0] : null;
  const latestPt = plotCoords.length > 0 ? plotCoords[plotCoords.length - 1] : null;

  // Dynamic delta (follows scrubbed point when touching, otherwise active range delta)
  const displayDelta =
    activeScrubPoint && firstPt ? activeScrubPoint.value - firstPt.value : series.delta;
  const displayDeltaPct =
    activeScrubPoint && firstPt && firstPt.value > 0
      ? ((activeScrubPoint.value - firstPt.value) / firstPt.value) * 100
      : series.deltaPct;
  const flatEps =
    series.displayCurrency === 'IDR' && series.metricMode !== 'fx_rate' ? 0.5 : 0.005;
  const displayDirection: 'up' | 'down' | 'flat' =
    !series.available || plotCoords.length < 2 || Math.abs(displayDelta) < flatEps
      ? 'flat'
      : displayDelta > 0
        ? 'up'
        : 'down';

  const lineColor = privacyMode
    ? Palette.muted
    : displayDirection === 'up'
      ? Palette.success
      : displayDirection === 'down'
        ? Palette.error
        : Palette.muted;

  const includeYearInAnchors =
    selectedRange === '1Y' ||
    selectedRange === '3Y' ||
    selectedRange === '5Y' ||
    (selectedRange === 'ALL' && series.elapsedDays >= 180);

  const gradientId = `invGrad_${asset.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const renderHeaderLeft = () => {
    if (activeScrubPoint) {
      return (
        <Text style={styles.metaLeftStrong} numberOfLines={1}>
          {formatDate(activeScrubPoint.date)}
          {' · '}
          <Text style={styles.metaMono}>
            {formatMetricAmount(
              activeScrubPoint.value,
              series.metricMode,
              series.displayCurrency,
              privacyMode
            )}
          </Text>
        </Text>
      );
    }
    if (series.available && latestPt) {
      return (
        <Text style={styles.metaLeft} numberOfLines={1}>
          {series.metricLabel}
          {' · '}
          <Text style={styles.metaMonoMuted}>
            {formatMetricAmount(
              latestPt.value,
              series.metricMode,
              series.displayCurrency,
              privacyMode
            )}
          </Text>
        </Text>
      );
    }
    return (
      <Text style={styles.metaLeft} numberOfLines={1}>
        {series.metricLabel}
      </Text>
    );
  };

  const renderHeaderRight = () => {
    if (!series.available || plotCoords.length < 2) return null;
    if (privacyMode) {
      return <Text style={styles.metaDeltaNeutral}>••••</Text>;
    }
    if (displayDirection === 'flat') {
      return <Text style={styles.metaDeltaNeutral}>0.0% · {selectedRange}</Text>;
    }
    const pctText =
      displayDeltaPct !== null
        ? ` (${displayDeltaPct > 0 ? '+' : ''}${displayDeltaPct.toFixed(1)}%)`
        : '';
    return (
      <Text
        style={[
          styles.metaDelta,
          { color: displayDirection === 'up' ? Palette.success : Palette.error },
        ]}
        numberOfLines={1}
      >
        {formatDeltaAmount(displayDelta, series.metricMode, series.displayCurrency)}
        {pctText}
      </Text>
    );
  };

  return (
    <View style={styles.container}>
      {/* Slim 1-Line Chart Readout Strip */}
      <View style={styles.metaRow}>
        <View style={styles.metaLeftWrap}>{renderHeaderLeft()}</View>
        <View style={styles.metaRightWrap}>{renderHeaderRight()}</View>
      </View>

      {/* Open Frameless SVG Canvas */}
      <View
        style={styles.chartCanvas}
        onLayout={(e) => {
          const w = Math.floor(e.nativeEvent.layout.width);
          if (w > 40 && Math.abs(w - chartWidth) > 2) {
            setChartWidth(w);
          }
        }}
        {...panResponder.panHandlers}
      >
        {!series.available ? (
          <View style={styles.emptyOverlay}>
            <Svg width={chartWidth} height={CHART_HEIGHT} style={StyleSheet.absoluteFill}>
              <Line
                x1={PAD_X}
                y1={CHART_HEIGHT / 2}
                x2={chartWidth - PAD_X}
                y2={CHART_HEIGHT / 2}
                stroke={Palette.hairline}
                strokeWidth={1.2}
                strokeDasharray="4,5"
              />
            </Svg>
            <View style={styles.emptyBadge}>
              <Text style={styles.emptyTitle}>No {selectedRange} history yet</Text>
              {series.firstDate ? (
                <Text style={styles.emptySub}>
                  Tracking since {formatDate(series.firstDate)}
                </Text>
              ) : null}
            </View>
          </View>
        ) : plotCoords.length === 1 ? (
          <View style={styles.singlePointWrap}>
            <Svg width={chartWidth} height={CHART_HEIGHT}>
              <Line
                x1={PAD_X}
                y1={CHART_HEIGHT / 2}
                x2={chartWidth - PAD_X - 4}
                y2={CHART_HEIGHT / 2}
                stroke={Palette.hairline}
                strokeWidth={1.5}
                strokeDasharray="4,5"
              />
              <Circle
                cx={chartWidth - PAD_X - 4}
                cy={CHART_HEIGHT / 2}
                r={4.5}
                fill={Palette.primary}
              />
              <Circle
                cx={chartWidth - PAD_X - 4}
                cy={CHART_HEIGHT / 2}
                r={9}
                fill={Palette.primary}
                fillOpacity={0.14}
              />
            </Svg>
            <Text style={styles.singlePointCaption} numberOfLines={1}>
              Started {formatDate(plotCoords[0].date)}
              {asset.type === 'fx'
                ? ' · Tracks daily with live rate'
                : ' · Tap Update to log new prices'}
            </Text>
          </View>
        ) : (
          <Svg width={chartWidth} height={CHART_HEIGHT}>
            <Defs>
              <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0%" stopColor={lineColor} stopOpacity="0.16" />
                <Stop offset="100%" stopColor={lineColor} stopOpacity="0" />
              </LinearGradient>
            </Defs>

            {/* Reference baseline at opening value of selected window */}
            <Line
              x1={PAD_X}
              y1={baselineY}
              x2={chartWidth - PAD_X}
              y2={baselineY}
              stroke={Palette.hairline}
              strokeWidth={1}
              strokeDasharray="3,4"
            />

            {/* Soft translucent area fill */}
            <Path d={areaPath} fill={`url(#${gradientId})`} />

            {/* Crisp price/value line */}
            <Path
              d={linePath}
              fill="none"
              stroke={lineColor}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {/* Active scrub crosshair OR calm latest-point marker */}
            {activeScrubPoint ? (
              <>
                <Line
                  x1={activeScrubPoint.x}
                  y1={PAD_TOP - 4}
                  x2={activeScrubPoint.x}
                  y2={CHART_HEIGHT - PAD_BOTTOM + 4}
                  stroke={Palette.mutedSoft}
                  strokeWidth={1}
                  strokeDasharray="2,3"
                />
                <Circle
                  cx={activeScrubPoint.x}
                  cy={activeScrubPoint.y}
                  r={8.5}
                  fill={lineColor}
                  fillOpacity={0.18}
                />
                <Circle
                  cx={activeScrubPoint.x}
                  cy={activeScrubPoint.y}
                  r={4.2}
                  fill={lineColor}
                  stroke={Palette.canvas}
                  strokeWidth={1.8}
                />
              </>
            ) : latestPt ? (
              <Circle
                cx={latestPt.x}
                cy={latestPt.y}
                r={3.5}
                fill={lineColor}
                stroke={Palette.canvas}
                strokeWidth={1.5}
              />
            ) : null}
          </Svg>
        )}
      </View>

      {/* Fixed-Height Date Anchor Row (never shifts layout between active & empty tabs) */}
      <View style={styles.anchorRow}>
        {series.available && plotCoords.length >= 2 && firstPt && latestPt ? (
          <>
            <Text style={styles.anchorText} numberOfLines={1}>
              {formatShortAnchorDate(firstPt.date, includeYearInAnchors)}
            </Text>
            <Text style={styles.anchorText} numberOfLines={1}>
              {formatShortAnchorDate(latestPt.date, includeYearInAnchors)}
            </Text>
          </>
        ) : null}
      </View>

      {/* Slim 6-Range Selector (1W · 1M · 1Y · 3Y · 5Y · ALL) */}
      <View style={styles.rangeBar}>
        {INVESTMENT_CHART_RANGES.map((r) => {
          const isSelected = selectedRange === r;
          const isAvail = availability[r];
          return (
            <TouchableOpacity
              key={r}
              style={[styles.rangeTab, isSelected && styles.rangeTabActive]}
              onPress={() => {
                if (selectedRange === r) return;
                AppHaptics.selection();
                setScrubIndex(null);
                setSelectedRange(r);
              }}
              activeOpacity={0.72}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
              accessibilityRole="tab"
              accessibilityLabel={`Show ${r} chart`}
              accessibilityState={{ selected: isSelected }}
            >
              <Text
                style={[
                  styles.rangeTabText,
                  isSelected && styles.rangeTabTextActive,
                  !isSelected && !isAvail && styles.rangeTabTextMuted,
                ]}
              >
                {r}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
});

InvestmentTrendChart.displayName = 'InvestmentTrendChart';

const styles = StyleSheet.create({
  container: {
    marginTop: 18,
    marginBottom: 4,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 22,
    gap: 10,
    marginBottom: 4,
  },
  metaLeftWrap: {
    flex: 1,
    minWidth: 0,
  },
  metaRightWrap: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  metaLeft: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
    color: Palette.muted,
    includeFontPadding: false,
  },
  metaLeftStrong: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: Palette.ink,
    includeFontPadding: false,
  },
  metaMono: {
    ...Typography.mono,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  metaMonoMuted: {
    ...Typography.mono,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
    color: Palette.bodyStrong,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  metaDelta: {
    ...Typography.mono,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  metaDeltaNeutral: {
    ...Typography.mono,
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
    color: Palette.muted,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  chartCanvas: {
    height: CHART_HEIGHT,
    width: '100%',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  emptyOverlay: {
    height: CHART_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyBadge: {
    backgroundColor: Palette.canvas,
    paddingHorizontal: 14,
    paddingVertical: 6,
    alignItems: 'center',
  },
  emptyTitle: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '600',
    color: Palette.muted,
    includeFontPadding: false,
  },
  emptySub: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '400',
    color: Palette.mutedSoft,
    marginTop: 2,
    includeFontPadding: false,
  },
  singlePointWrap: {
    height: CHART_HEIGHT,
    justifyContent: 'center',
  },
  singlePointCaption: {
    position: 'absolute',
    bottom: 8,
    left: 2,
    right: 2,
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '400',
    color: Palette.mutedSoft,
    textAlign: 'center',
    includeFontPadding: false,
  },
  anchorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 18,
    marginTop: 2,
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  anchorText: {
    ...Typography.caption,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '400',
    color: Palette.mutedSoft,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
  },
  rangeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 34,
    gap: 4,
  },
  rangeTab: {
    flex: 1,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 9,
  },
  rangeTabActive: {
    backgroundColor: Palette.surfaceSoft,
  },
  rangeTabText: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.muted,
    textAlign: 'center',
    includeFontPadding: false,
  },
  rangeTabTextActive: {
    color: Palette.ink,
    fontWeight: '600',
  },
  rangeTabTextMuted: {
    color: Palette.mutedSoft,
    opacity: 0.65,
  },
});
