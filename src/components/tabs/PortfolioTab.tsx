import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  ChevronRight,
  Globe,
  Plus,
  RefreshCw,
  TrendingUp,
} from 'lucide-react-native';
import { getInvestmentTypeMeta } from '../../constants/investments';
import {
  FX_CURRENCIES,
  formatForeignAmount,
  formatFxRateIdr,
  getFxCurrencyMeta,
  getFxRateToIdr,
  normalizeFxCode,
} from '../../constants/currencies';
import { ExchangeRateResult } from '../../services/currencyService';
import { Palette, Typography } from '../../theme/tokens';
import { InvestmentAsset, InvestmentAssetType } from '../../types';
import { formatCurrency, roundCurrencyAmount } from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { CurrencyFlagIcon } from '../CurrencyFlagIcon';
import { AnimatedChevron, triggerSmoothLayout } from '../MotionPrimitives';

type PortfolioSection = 'investments' | 'currencies';

interface PortfolioTabProps {
  investmentAssets: InvestmentAsset[];
  exchangeRate: number;
  fxRatesToIdr: Record<string, number>;
  exchangeRateInfo?: ExchangeRateResult;
  privacyMode: boolean;
  onRefreshExchangeRate?: () => Promise<ExchangeRateResult | null>;
  onAddInvestment: (initialType?: InvestmentAssetType, initialFxCode?: string) => void;
  onSelectInvestment: (asset: InvestmentAsset) => void;
}

interface PortfolioHeroSummaryProps {
  label: string;
  countText: string;
  totalValue: number;
  costBasis: number;
  hasCostBasis: boolean;
  pnlDiff: number;
  pnlPct: number;
  gainLabel: string;
  lossLabel: string;
  privacyMode: boolean;
}

const PortfolioHeroSummary = React.memo<PortfolioHeroSummaryProps>(({
  label,
  countText,
  totalValue,
  costBasis,
  hasCostBasis,
  pnlDiff,
  pnlPct,
  gainLabel,
  lossLabel,
  privacyMode,
}) => {
  const isPositive = pnlDiff >= 0;
  const deltaColor =
    privacyMode || !hasCostBasis
      ? Palette.muted
      : pnlDiff > 0
        ? Palette.success
        : pnlDiff < 0
          ? Palette.error
          : Palette.muted;

  return (
    <View>
      {/* Tier 1: Calm Eyebrow + Plain Count */}
      <View style={styles.heroTopRow}>
        <Text style={styles.heroLabel}>{label}</Text>
        <Text style={styles.heroMetaText}>{countText}</Text>
      </View>

      {/* Tier 2: Primary Balance Anchor */}
      <Text
        style={styles.heroAmount}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.7}
      >
        {formatCurrency(totalValue, 'IDR', privacyMode)}
      </Text>

      {/* Tier 3: Symmetrical 50/50 Cost Basis | Return Split */}
      <View style={styles.heroSplitFooter}>
        <View style={styles.heroSplitCol}>
          <Text style={styles.heroSplitLabel} numberOfLines={1}>
            Cost Basis
          </Text>
          <Text
            style={[styles.heroSplitValue, !hasCostBasis && styles.heroSplitMuted]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {hasCostBasis ? formatCurrency(costBasis, 'IDR', privacyMode) : '—'}
          </Text>
        </View>
        <View style={styles.heroSplitDivider} />
        <View style={styles.heroSplitCol}>
          <Text style={styles.heroSplitLabel} numberOfLines={1}>
            {isPositive ? gainLabel : lossLabel}
            {hasCostBasis && !privacyMode
              ? ` (${isPositive ? '+' : ''}${pnlPct.toFixed(1)}%)`
              : ''}
          </Text>
          <Text
            style={[
              styles.heroSplitValue,
              hasCostBasis ? { color: deltaColor } : styles.heroSplitMuted,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {!hasCostBasis
              ? '—'
              : privacyMode
                ? '••••••'
                : `${isPositive ? '+' : '-'}${formatCurrency(Math.abs(pnlDiff), 'IDR', false)}`}
          </Text>
        </View>
      </View>
    </View>
  );
});
PortfolioHeroSummary.displayName = 'PortfolioHeroSummary';

export const PortfolioTab = React.memo<PortfolioTabProps>(({
  investmentAssets,
  exchangeRate,
  fxRatesToIdr,
  exchangeRateInfo,
  privacyMode,
  onRefreshExchangeRate,
  onAddInvestment,
  onSelectInvestment,
}) => {
  const [section, setSection] = useState<PortfolioSection>('investments');
  const [heroStageWidth, setHeroStageWidth] = useState<number>(0);
  const [selectedInvFilter, setSelectedInvFilter] = useState<InvestmentAssetType | 'all'>('all');
  const [showAllRates, setShowAllRates] = useState<boolean>(false);
  const [refreshingRates, setRefreshingRates] = useState<boolean>(false);

  // Calm full-opacity horizontal glide inside hero card (0 -> Investments, 1 -> Currencies)
  const [heroSlideAnim] = useState(() => new Animated.Value(0));

  const usdToIdr = getFxRateToIdr('USD', fxRatesToIdr, exchangeRate);
  const isLiveRate = Boolean(exchangeRateInfo?.isLive);

  const handleHeroStageLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = Math.round(event.nativeEvent.layout.width);
    if (nextWidth > 0) {
      setHeroStageWidth((prev) => (Math.abs(prev - nextWidth) > 1 ? nextWidth : prev));
    }
  }, []);

  const handleSelectSection = useCallback(
    (next: PortfolioSection) => {
      if (section === next) return;
      AppHaptics.selection();
      setSection(next);
    },
    [section]
  );

  useEffect(() => {
    heroSlideAnim.stopAnimation();
    const anim = Animated.timing(heroSlideAnim, {
      toValue: section === 'investments' ? 0 : 1,
      duration: 230,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    anim.start();
    return () => {
      anim.stop();
    };
  }, [section, heroSlideAnim]);

  useEffect(() => {
    return () => {
      heroSlideAnim.stopAnimation();
    };
  }, [heroSlideAnim]);

  const handleRefreshRates = async () => {
    if (!onRefreshExchangeRate || refreshingRates) return;
    setRefreshingRates(true);
    AppHaptics.light();
    try {
      await onRefreshExchangeRate();
    } finally {
      setRefreshingRates(false);
    }
  };

  // ── Pure Investments (unified IDR valuation, US stocks auto-converted live) ──
  const pureInvestments = useMemo(() => {
    return investmentAssets
      .filter((a) => a.type !== 'fx')
      .map((asset) => {
        const isUsd = asset.currency === 'USD';
        const valueIdr = isUsd
          ? roundCurrencyAmount(asset.currentValue * usdToIdr, 'IDR')
          : asset.currentValue;
        const costIdr = isUsd
          ? roundCurrencyAmount(asset.costBasis * usdToIdr, 'IDR')
          : asset.costBasis;
        const hasCost = asset.costBasis > 0;
        const pnlIdr = hasCost ? roundCurrencyAmount(valueIdr - costIdr, 'IDR') : 0;
        const pnlPct = hasCost && costIdr > 0 ? (pnlIdr / costIdr) * 100 : 0;
        return {
          asset,
          isUsd,
          valueIdr,
          costIdr,
          hasCost,
          pnlIdr,
          pnlPct,
        };
      })
      .sort((a, b) => b.valueIdr - a.valueIdr);
  }, [investmentAssets, usdToIdr]);

  const investmentTotals = useMemo(() => {
    let totalValue = 0;
    let costWithBasis = 0;
    let valueWithBasis = 0;
    pureInvestments.forEach((item) => {
      totalValue += item.valueIdr;
      if (item.hasCost) {
        costWithBasis += item.costIdr;
        valueWithBasis += item.valueIdr;
      }
    });
    const safeTotal = roundCurrencyAmount(totalValue, 'IDR');
    const safeCost = roundCurrencyAmount(costWithBasis, 'IDR');
    const pnlDiff =
      safeCost > 0 ? roundCurrencyAmount(valueWithBasis - safeCost, 'IDR') : 0;
    const pnlPct = safeCost > 0 ? (pnlDiff / safeCost) * 100 : 0;
    return {
      totalValue: safeTotal,
      costBasis: safeCost,
      hasCostBasis: safeCost > 0,
      pnlDiff,
      pnlPct,
    };
  }, [pureInvestments]);

  const allocationByType = useMemo(() => {
    const totals = new Map<InvestmentAssetType, number>();
    pureInvestments.forEach((item) => {
      totals.set(
        item.asset.type,
        roundCurrencyAmount((totals.get(item.asset.type) || 0) + item.valueIdr, 'IDR')
      );
    });
    const grandTotal = investmentTotals.totalValue;
    return Array.from(totals.entries())
      .filter(([, val]) => val > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([type, value]) => {
        const meta = getInvestmentTypeMeta(type);
        const percentage = grandTotal > 0 ? (value / grandTotal) * 100 : 0;
        return {
          type,
          label: meta.shortLabel,
          value,
          percentage,
          color: meta.color,
        };
      });
  }, [pureInvestments, investmentTotals.totalValue]);

  const activeInvFilter: InvestmentAssetType | 'all' = useMemo(() => {
    if (selectedInvFilter === 'all') return 'all';
    return pureInvestments.some((i) => i.asset.type === selectedInvFilter)
      ? selectedInvFilter
      : 'all';
  }, [selectedInvFilter, pureInvestments]);

  const visibleInvestments = useMemo(() => {
    if (activeInvFilter === 'all') return pureInvestments;
    return pureInvestments.filter((i) => i.asset.type === activeInvFilter);
  }, [pureInvestments, activeInvFilter]);

  // ── Foreign Currencies / FX (live IDR valuation + native balance + FX P&L) ──
  const fxHoldings = useMemo(() => {
    return investmentAssets
      .filter((a) => a.type === 'fx')
      .map((asset) => {
        const fxCode = normalizeFxCode(asset.unitLabel || asset.currency);
        const fxMeta = getFxCurrencyMeta(fxCode);
        const liveRate = getFxRateToIdr(fxCode, fxRatesToIdr, exchangeRate);
        const qty = asset.quantity && asset.quantity > 0 ? asset.quantity : 0;
        const liveValueIdr =
          qty > 0
            ? roundCurrencyAmount(qty * liveRate, 'IDR')
            : roundCurrencyAmount(
                asset.currency === 'USD' ? asset.currentValue * usdToIdr : asset.currentValue,
                'IDR'
              );
        const costIdr = roundCurrencyAmount(
          asset.currency === 'USD' ? asset.costBasis * usdToIdr : asset.costBasis,
          'IDR'
        );
        const hasCost = costIdr > 0;
        const pnlDiff = hasCost ? roundCurrencyAmount(liveValueIdr - costIdr, 'IDR') : 0;
        const pnlPct = hasCost ? (pnlDiff / costIdr) * 100 : 0;
        const avgBuyRate = hasCost && qty > 0 ? costIdr / qty : 0;
        return {
          asset,
          fxCode,
          fxMeta,
          liveRate,
          qty,
          liveValueIdr,
          costIdr,
          hasCost,
          pnlDiff,
          pnlPct,
          avgBuyRate,
        };
      })
      .sort((a, b) => b.liveValueIdr - a.liveValueIdr);
  }, [investmentAssets, fxRatesToIdr, exchangeRate, usdToIdr]);

  const fxTotals = useMemo(() => {
    let totalValue = 0;
    let costWithBasis = 0;
    let valueWithBasis = 0;
    fxHoldings.forEach((h) => {
      totalValue += h.liveValueIdr;
      if (h.hasCost) {
        costWithBasis += h.costIdr;
        valueWithBasis += h.liveValueIdr;
      }
    });
    const safeTotal = roundCurrencyAmount(totalValue, 'IDR');
    const safeCost = roundCurrencyAmount(costWithBasis, 'IDR');
    const pnlDiff =
      safeCost > 0 ? roundCurrencyAmount(valueWithBasis - safeCost, 'IDR') : 0;
    const pnlPct = safeCost > 0 ? (pnlDiff / safeCost) * 100 : 0;
    return {
      totalValue: safeTotal,
      costBasis: safeCost,
      hasCostBasis: safeCost > 0,
      pnlDiff,
      pnlPct,
    };
  }, [fxHoldings]);

  const rateUpdatedTime = useMemo(() => {
    if (!exchangeRateInfo?.lastUpdated) return '';
    const d = new Date(exchangeRateInfo.lastUpdated);
    if (isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }, [exchangeRateInfo]);

  const visibleMarketRates = showAllRates ? FX_CURRENCIES : FX_CURRENCIES.slice(0, 4);

  const sectionTabs = [
    {
      key: 'investments' as const,
      label: 'Investments',
      Icon: TrendingUp,
      activeColor: Palette.primary,
    },
    {
      key: 'currencies' as const,
      label: 'Currencies',
      Icon: Globe,
      activeColor: Palette.accentTeal,
    },
  ];

  const investmentsHero = (
    <PortfolioHeroSummary
      label="Total Investments"
      countText={
        pureInvestments.length === 0
          ? 'IDR'
          : `${pureInvestments.length} ${pureInvestments.length === 1 ? 'asset' : 'assets'}`
      }
      totalValue={investmentTotals.totalValue}
      costBasis={investmentTotals.costBasis}
      hasCostBasis={investmentTotals.hasCostBasis}
      pnlDiff={investmentTotals.pnlDiff}
      pnlPct={investmentTotals.pnlPct}
      gainLabel="Unrealized Gain"
      lossLabel="Unrealized Loss"
      privacyMode={privacyMode}
    />
  );

  const currenciesHero = (
    <PortfolioHeroSummary
      label="Total Currencies"
      countText={
        fxHoldings.length === 0
          ? 'IDR'
          : `${fxHoldings.length} ${fxHoldings.length === 1 ? 'currency' : 'currencies'}`
      }
      totalValue={fxTotals.totalValue}
      costBasis={fxTotals.costBasis}
      hasCostBasis={fxTotals.hasCostBasis}
      pnlDiff={fxTotals.pnlDiff}
      pnlPct={fxTotals.pnlPct}
      gainLabel="FX Gain"
      lossLabel="FX Loss"
      privacyMode={privacyMode}
    />
  );

  const heroSlideTranslateX = heroSlideAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -(heroStageWidth || 1)],
  });

  const renderSectionContent = (targetSection: PortfolioSection) => {
    if (targetSection === 'investments') {
      return (
        <View>
          {/* Holdings Section (Open Editorial Rows) */}
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Holdings</Text>
              <TouchableOpacity
                onPress={() => {
                  AppHaptics.light();
                  onAddInvestment(
                    activeInvFilter !== 'all' ? activeInvFilter : 'gold'
                  );
                }}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Buy investment"
              >
                <Text style={styles.headerActionLink}>+ Buy</Text>
              </TouchableOpacity>
            </View>

            {/* Inline Text Filter Strip (zero pill clutter; only when >= 2 asset classes held) */}
            {allocationByType.length > 1 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.textFilterScroll}
                contentContainerStyle={styles.textFilterContent}
              >
                <TouchableOpacity
                  onPress={() => {
                    AppHaptics.selection();
                    setSelectedInvFilter('all');
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  activeOpacity={0.7}
                >
                  <Text
                    style={[
                      styles.textFilterItem,
                      activeInvFilter === 'all' && styles.textFilterItemActive,
                    ]}
                  >
                    All
                  </Text>
                </TouchableOpacity>
                {allocationByType.map((item) => {
                  const active = activeInvFilter === item.type;
                  return (
                    <React.Fragment key={item.type}>
                      <Text style={styles.textFilterSep} accessibilityElementsHidden>
                        |
                      </Text>
                      <TouchableOpacity
                        onPress={() => {
                          AppHaptics.selection();
                          setSelectedInvFilter((prev) =>
                            prev === item.type ? 'all' : item.type
                          );
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                        activeOpacity={0.7}
                      >
                        <Text
                          style={[
                            styles.textFilterItem,
                            active && styles.textFilterItemActive,
                          ]}
                        >
                          {item.label}
                        </Text>
                      </TouchableOpacity>
                    </React.Fragment>
                  );
                })}
              </ScrollView>
            ) : null}

            {pureInvestments.length === 0 ? (
              <TouchableOpacity
                style={styles.editorialRow}
                onPress={() => {
                  AppHaptics.light();
                  onAddInvestment('gold');
                }}
                activeOpacity={0.62}
                accessibilityRole="button"
                accessibilityLabel="Buy or add investment"
              >
                <View style={[styles.iconCircle, { backgroundColor: Palette.tintExpense }]}>
                  <Plus size={18} color={Palette.primary} strokeWidth={2.4} />
                </View>
                <View style={styles.rowCenter}>
                  <Text style={styles.rowTitle} numberOfLines={1}>
                    Buy Investment
                  </Text>
                  <Text style={styles.rowSub} numberOfLines={1}>
                    Gold, mutual funds, bonds, or US stocks
                  </Text>
                </View>
                <ChevronRight size={15} color={Palette.mutedSoft} style={styles.rowChevron} />
              </TouchableOpacity>
            ) : (
              <View>
                {visibleInvestments.map((item, idx) => {
                  const { asset, isUsd, valueIdr, hasCost, pnlIdr, pnlPct } = item;
                  const meta = getInvestmentTypeMeta(asset.type);
                  const { Icon } = meta;
                  const isLast = idx === visibleInvestments.length - 1;
                  const qtyLabel =
                    asset.quantity && asset.quantity > 0
                      ? `${asset.quantity}${asset.unitLabel ? ` ${asset.unitLabel}` : ''}`
                      : '';
                  const subParts = isUsd
                    ? [
                        formatCurrency(asset.currentValue, 'USD', privacyMode),
                        asset.platform || meta.shortLabel,
                      ].filter(Boolean)
                    : [asset.platform || meta.shortLabel, qtyLabel].filter(Boolean);

                  return (
                    <View key={asset.id}>
                      <TouchableOpacity
                        style={styles.editorialRow}
                        onPress={() => {
                          AppHaptics.light();
                          onSelectInvestment(asset);
                        }}
                        activeOpacity={0.62}
                        accessibilityRole="button"
                        accessibilityLabel={`${asset.name}, ${formatCurrency(valueIdr, 'IDR', privacyMode)}`}
                      >
                        <View style={[styles.iconCircle, { backgroundColor: meta.tintBg }]}>
                          <Icon size={18} color={meta.color} strokeWidth={2.1} />
                        </View>

                        <View style={styles.rowCenter}>
                          <Text style={styles.rowTitle} numberOfLines={1}>
                            {asset.name}
                          </Text>
                          <Text style={styles.rowSub} numberOfLines={1}>
                            {subParts.join(' · ')}
                          </Text>
                        </View>

                        <View style={styles.rowRight}>
                          <View style={styles.rowAmountCol}>
                            <Text
                              style={styles.rowAmount}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.78}
                            >
                              {formatCurrency(valueIdr, 'IDR', privacyMode)}
                            </Text>
                            {hasCost ? (
                              <Text
                                style={[
                                  styles.rowPnl,
                                  {
                                    color: privacyMode
                                      ? Palette.muted
                                      : pnlIdr > 0
                                        ? Palette.success
                                        : pnlIdr < 0
                                          ? Palette.error
                                          : Palette.muted,
                                  },
                                ]}
                                numberOfLines={1}
                              >
                                {privacyMode
                                  ? '••••'
                                  : `${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`}
                              </Text>
                            ) : null}
                          </View>
                          <ChevronRight size={15} color={Palette.mutedSoft} style={styles.rowChevron} />
                        </View>
                      </TouchableOpacity>
                      {!isLast ? <View style={styles.insetDivider} /> : null}
                    </View>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      );
    }

    return (
      <View>
        {/* FX Holdings (Open Editorial Rows with Circular Country Flags) */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Holdings</Text>
            <TouchableOpacity
              onPress={() => {
                AppHaptics.light();
                onAddInvestment('fx', 'USD');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Buy foreign currency"
            >
              <Text style={styles.headerActionLink}>+ Buy</Text>
            </TouchableOpacity>
          </View>

          {fxHoldings.length === 0 ? (
            <TouchableOpacity
              style={styles.editorialRow}
              onPress={() => {
                AppHaptics.light();
                onAddInvestment('fx', 'USD');
              }}
              activeOpacity={0.62}
              accessibilityRole="button"
              accessibilityLabel="Buy foreign currency"
            >
              <View style={[styles.iconCircle, { backgroundColor: Palette.tintIncome }]}>
                <Plus size={18} color={Palette.accentTeal} strokeWidth={2.4} />
              </View>
              <View style={styles.rowCenter}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  Buy Currency
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  Hold USD, SGD, EUR, JPY & more at live rates
                </Text>
              </View>
              <ChevronRight size={15} color={Palette.mutedSoft} style={styles.rowChevron} />
            </TouchableOpacity>
          ) : (
            <View>
              {fxHoldings.map((h, idx) => {
                const {
                  asset,
                  fxCode,
                  fxMeta,
                  liveRate,
                  qty,
                  liveValueIdr,
                  hasCost,
                  pnlDiff,
                  pnlPct,
                  avgBuyRate,
                } = h;
                const isLast = idx === fxHoldings.length - 1;
                const secondaryLabel =
                  asset.platform?.trim() ||
                  (asset.name.trim().toLowerCase() !== fxMeta.name.toLowerCase()
                    ? asset.name.trim()
                    : fxMeta.name);

                return (
                  <View key={asset.id}>
                    <TouchableOpacity
                      style={styles.editorialRow}
                      onPress={() => {
                        AppHaptics.light();
                        onSelectInvestment(asset);
                      }}
                      activeOpacity={0.62}
                      accessibilityRole="button"
                      accessibilityLabel={`${fxCode} ${formatForeignAmount(qty, fxCode, privacyMode)}`}
                    >
                      <View style={styles.flagWrap}>
                        <CurrencyFlagIcon code={fxCode} size={40} />
                      </View>

                      <View style={styles.rowCenter}>
                        <View style={styles.fxNameRow}>
                          <Text style={styles.rowTitle}>{fxCode}</Text>
                          <Text style={styles.fxLabelInline} numberOfLines={1}>
                            {secondaryLabel}
                          </Text>
                        </View>
                        <Text style={styles.fxCodeMeta} numberOfLines={1}>
                          {avgBuyRate > 0
                            ? `${formatFxRateIdr(liveRate)} · Avg ${formatFxRateIdr(avgBuyRate)}`
                            : `1 ${fxCode} = ${formatFxRateIdr(liveRate)}`}
                        </Text>
                      </View>

                      <View style={styles.rowRight}>
                        <View style={styles.rowAmountCol}>
                          <Text
                            style={styles.rowAmount}
                            numberOfLines={1}
                            adjustsFontSizeToFit
                            minimumFontScale={0.78}
                          >
                            {formatCurrency(liveValueIdr, 'IDR', privacyMode)}
                          </Text>
                          <View style={styles.fxRightSubRow}>
                            {qty > 0 ? (
                              <Text style={styles.fxNativeSub} numberOfLines={1}>
                                {formatForeignAmount(qty, fxCode, privacyMode)}
                              </Text>
                            ) : null}
                            {hasCost && !privacyMode ? (
                              <Text
                                style={[
                                  styles.rowPnl,
                                  {
                                    color:
                                      pnlDiff > 0
                                        ? Palette.success
                                        : pnlDiff < 0
                                          ? Palette.error
                                          : Palette.muted,
                                  },
                                ]}
                                numberOfLines={1}
                              >
                                {`${pnlPct >= 0 ? '+' : ''}${pnlPct.toFixed(1)}%`}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                        <ChevronRight size={15} color={Palette.mutedSoft} style={styles.rowChevron} />
                      </View>
                    </TouchableOpacity>
                    {!isLast ? <View style={styles.insetDivider} /> : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* Market Rates Board (Contextual Live Refresh here — no floating header pill) */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Market Rates</Text>
            {onRefreshExchangeRate ? (
              <TouchableOpacity
                style={styles.rateRefreshAction}
                onPress={handleRefreshRates}
                disabled={refreshingRates}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel="Refresh live FX rates"
              >
                <View
                  style={[
                    styles.liveDot,
                    { backgroundColor: isLiveRate ? Palette.success : Palette.mutedSoft },
                  ]}
                />
                <Text style={styles.ratesUpdatedMeta}>
                  {rateUpdatedTime ? `IDR · ${rateUpdatedTime}` : 'IDR'}
                </Text>
                {refreshingRates ? (
                  <ActivityIndicator size="small" color={Palette.primary} />
                ) : (
                  <RefreshCw size={12} color={Palette.muted} strokeWidth={2.2} />
                )}
              </TouchableOpacity>
            ) : (
              <Text style={styles.ratesUpdatedMeta}>
                {rateUpdatedTime ? `IDR · ${rateUpdatedTime}` : 'IDR'}
              </Text>
            )}
          </View>

          <View>
            {visibleMarketRates.map((c, idx) => {
              const rate = getFxRateToIdr(c.code, fxRatesToIdr, exchangeRate);
              const isLast = idx === visibleMarketRates.length - 1;
              return (
                <View key={c.code}>
                  <TouchableOpacity
                    style={styles.rateRow}
                    onPress={() => {
                      AppHaptics.light();
                      onAddInvestment('fx', c.code);
                    }}
                    activeOpacity={0.62}
                    accessibilityRole="button"
                    accessibilityLabel={`Buy ${c.name} at ${formatFxRateIdr(rate)}`}
                  >
                    <View style={styles.rateFlagWrap}>
                      <CurrencyFlagIcon code={c.code} size={32} />
                    </View>
                    <View style={styles.rowCenter}>
                      <Text style={styles.rateCodeText}>{c.code}</Text>
                      <Text style={styles.rateNameText} numberOfLines={1}>
                        {c.name}
                      </Text>
                    </View>
                    <Text style={styles.rateAmountText}>{formatFxRateIdr(rate)}</Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} style={styles.rowChevron} />
                  </TouchableOpacity>
                  {!isLast ? <View style={styles.rateInsetDivider} /> : null}
                </View>
              );
            })}

            {FX_CURRENCIES.length > 4 ? (
              <TouchableOpacity
                style={styles.expandRatesRow}
                onPress={() => {
                  AppHaptics.selection();
                  triggerSmoothLayout();
                  setShowAllRates((prev) => !prev);
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={showAllRates ? 'Show fewer currencies' : 'Show all currencies'}
              >
                <Text style={styles.expandRatesText}>
                  {showAllRates ? 'Show fewer' : `All ${FX_CURRENCIES.length} currencies`}
                </Text>
                <AnimatedChevron
                  open={showAllRates}
                  size={15}
                  color={Palette.primary}
                />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    );
  };

  return (
    <View>
      {/* Clean Editorial Header */}
      <View style={styles.headerRow}>
        <Text style={styles.headerTitle}>Portfolio</Text>
      </View>

      {/* Anchored Unified Portfolio Hero Card (zero wobble, zero flash horizontal glide) */}
      <View style={styles.portfolioCard}>
        <View style={styles.iconTabRow}>
          {sectionTabs.map(({ key, label, Icon, activeColor }) => {
            const active = section === key;
            return (
              <TouchableOpacity
                key={key}
                style={styles.iconTabBtn}
                onPress={() => handleSelectSection(key)}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <View
                  style={[
                    styles.iconTabCircle,
                    active && { backgroundColor: activeColor },
                  ]}
                >
                  <Icon
                    size={14}
                    color={active ? Palette.white : Palette.muted}
                    strokeWidth={active ? 2.4 : 2}
                  />
                </View>
                <Text
                  style={[
                    styles.iconTabLabel,
                    active && styles.iconTabLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        <View
          style={styles.heroBodyStage}
          onLayout={handleHeroStageLayout}
        >
          {heroStageWidth > 0 ? (
            <Animated.View
              style={[
                styles.heroSlideTrack,
                {
                  width: heroStageWidth * 2,
                  transform: [{ translateX: heroSlideTranslateX }],
                },
              ]}
            >
              <View style={{ width: heroStageWidth }}>{investmentsHero}</View>
              <View style={{ width: heroStageWidth }}>{currenciesHero}</View>
            </Animated.View>
          ) : section === 'investments' ? (
            investmentsHero
          ) : (
            currenciesHero
          )}
        </View>
      </View>

      {/* Tab Content Below Anchored Hero Card (solid zero-flash swap) */}
      <View>{renderSectionContent(section)}</View>
    </View>
  );
});

PortfolioTab.displayName = 'PortfolioTab';

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTitle: {
    ...Typography.editorialTitle,
    fontSize: 24,
    color: Palette.ink,
  },

  /* ── Anchored Unified Portfolio Hero Card (1:1 Tracker Pattern) ─────── */
  portfolioCard: {
    backgroundColor: Palette.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 20,
    marginBottom: 22,
  },
  iconTabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    marginBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  iconTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 2,
  },
  iconTabCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconTabLabel: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  iconTabLabelActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  heroBodyStage: {
    minHeight: 124,
    overflow: 'hidden',
  },
  heroSlideTrack: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    height: 18,
  },
  heroLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  heroMetaText: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.mutedSoft,
  },
  heroAmount: {
    ...Typography.display,
    fontSize: 29,
    lineHeight: 35,
    fontWeight: '700',
    color: Palette.ink,
    marginTop: 10,
    includeFontPadding: false,
  },
  heroSplitFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  heroSplitCol: {
    flex: 1,
    minWidth: 0,
  },
  heroSplitDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: Palette.hairline,
    marginHorizontal: 14,
  },
  heroSplitLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginBottom: 3,
  },
  heroSplitValue: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  heroSplitMuted: {
    color: Palette.mutedSoft,
  },

  /* ── Section Headers & Inline Text Filters ──────────────────────────── */
  sectionBlock: {
    marginBottom: 22,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
  },
  headerActionLink: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  textFilterScroll: {
    marginBottom: 4,
  },
  textFilterContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  textFilterItem: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '500',
    color: Palette.muted,
  },
  textFilterItemActive: {
    color: Palette.primary,
    fontWeight: '700',
  },
  textFilterSep: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.hairline,
  },
  rateRefreshAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  ratesUpdatedMeta: {
    ...Typography.code,
    fontSize: 11,
    color: Palette.mutedSoft,
  },

  /* ── Open Airy Editorial Rows (Unified with Home) ───────────────────── */
  editorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    minHeight: 68,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    flexShrink: 0,
  },
  flagWrap: {
    marginRight: 14,
    flexShrink: 0,
  },
  rowCenter: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
    justifyContent: 'center',
  },
  rowTitle: {
    ...Typography.subheading,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
  },
  rowSub: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 3,
  },
  rowRight: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 0,
    maxWidth: '46%',
  },
  rowAmountCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    flexShrink: 1,
  },
  rowAmount: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: Palette.ink,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  rowPnl: {
    ...Typography.code,
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
    marginTop: 2,
    includeFontPadding: false,
  },
  rowChevron: {
    marginLeft: 6,
    flexShrink: 0,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 54,
  },

  /* ── FX Row Typography ──────────────────────────────────────────────── */
  fxNameRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
  },
  fxLabelInline: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    flexShrink: 1,
  },
  fxCodeMeta: {
    ...Typography.code,
    fontSize: 11,
    color: Palette.mutedSoft,
    marginTop: 3,
  },
  fxRightSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  fxNativeSub: {
    ...Typography.code,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.muted,
  },

  /* ── Market Rates Open Rows ─────────────────────────────────────────── */
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    minHeight: 58,
  },
  rateFlagWrap: {
    marginRight: 12,
    flexShrink: 0,
  },
  rateCodeText: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: Palette.ink,
  },
  rateNameText: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 15,
    color: Palette.muted,
    marginTop: 1,
  },
  rateAmountText: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  rateInsetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 44,
  },
  expandRatesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 14,
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  expandRatesText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },
});
