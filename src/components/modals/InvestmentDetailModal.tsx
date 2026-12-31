import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Edit3,
  RefreshCw,
  TrendingUp,
} from 'lucide-react-native';
import {
  formatForeignAmount,
  formatFxRateIdr,
  getFxCurrencyMeta,
  getFxRateToIdr,
  normalizeFxCode,
} from '../../constants/currencies';
import { getInvestmentTypeMeta } from '../../constants/investments';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { ExchangeRateResult } from '../../services/currencyService';
import { Palette, Typography } from '../../theme/tokens';
import {
  CategoryIconContext,
  InvestmentAsset,
  InvestmentAssetType,
  InvestmentSnapshot,
  Transaction,
  Wallet,
} from '../../types';
import {
  computeDepositMetrics,
  getDepositRolloverLabel,
} from '../../utils/deposits';
import {
  formatCurrency,
  formatCurrencyNumberForInput,
  formatDate,
  parseAmount,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { BottomSheetModal } from '../BottomSheetModal';
import { CurrencyFlagIcon } from '../CurrencyFlagIcon';
import { InvestmentTrendChart } from '../InvestmentTrendChart';
import { AnimatedProgressBar, ScalePressable } from '../MotionPrimitives';
import { TransactionItemRow } from '../TransactionItemRow';
import { AmountInputModal } from './AmountInputModal';

function renderInvestmentIcon(type: InvestmentAssetType, size: number, color: string) {
  const { Icon } = getInvestmentTypeMeta(type);
  return <Icon size={size} color={color} strokeWidth={2.1} />;
}

function formatAssetQuantity(qty: number): string {
  if (!Number.isFinite(qty) || qty <= 0) return '0';
  const rounded = Number(qty.toFixed(6));
  const [intPart, decPart] = rounded.toString().split('.');
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart ? `${formattedInt}.${decPart}` : formattedInt;
}

interface DetailRowItem {
  key: string;
  label: string;
  value: string;
  mono?: boolean;
}

interface InvestmentDetailModalProps {
  asset: InvestmentAsset | null;
  allAssets: InvestmentAsset[];
  investmentSnapshots?: InvestmentSnapshot[];
  transactions: Transaction[];
  wallets: Wallet[];
  exchangeRate: number;
  fxRatesToIdr: Record<string, number>;
  exchangeRateInfo?: ExchangeRateResult;
  privacyMode: boolean;
  getCategoryIconName: (
    category: string,
    type?: Transaction['type'],
    context?: CategoryIconContext
  ) => string;
  onOpenTrade: (asset: InvestmentAsset, action: 'buy' | 'sell') => void;
  onOpenDepositAction?: (asset: InvestmentAsset, mode: 'disburse' | 'rollover') => void;
  onQuickUpdateValue?: (assetId: string, newCurrentValue: number) => Promise<boolean>;
  onEdit: (asset: InvestmentAsset) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onRefreshExchangeRate?: () => Promise<ExchangeRateResult | null>;
  onClose: () => void;
}

export const InvestmentDetailModal: React.FC<InvestmentDetailModalProps> = ({
  asset: propAsset,
  investmentSnapshots = [],
  transactions,
  wallets,
  exchangeRate,
  fxRatesToIdr,
  privacyMode,
  getCategoryIconName,
  onOpenTrade,
  onOpenDepositAction,
  onQuickUpdateValue,
  onEdit,
  onSelectTransaction,
  onRefreshExchangeRate,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const { todayStr } = useCurrentDate();
  const asset = useLastDefined(propAsset);
  const [refreshingRates, setRefreshingRates] = useState(false);
  const [visibleActivityCount, setVisibleActivityCount] = useState(15);
  const [isScrubbingChart, setIsScrubbingChart] = useState(false);
  const [updateValueModalVisible, setUpdateValueModalVisible] = useState(false);
  const [updatingValue, setUpdatingValue] = useState(false);

  useSyncOnChange([propAsset?.id], () => {
    setVisibleActivityCount(15);
    setIsScrubbingChart(false);
    setUpdateValueModalVisible(false);
  });

  const usdToIdr = getFxRateToIdr('USD', fxRatesToIdr, exchangeRate);

  const walletById = useMemo(() => {
    const map = new Map<string, Wallet>();
    wallets.forEach((w) => map.set(w.id, w));
    return map;
  }, [wallets]);

  const metrics = useMemo(() => {
    if (!asset) return null;

    const isFx = asset.type === 'fx';
    const isDeposit = asset.type === 'deposit';
    const isUsd = !isFx && !isDeposit && asset.currency === 'USD';
    const fxCode = isFx ? normalizeFxCode(asset.unitLabel || asset.currency) : 'IDR';
    const fxMeta = isFx ? getFxCurrencyMeta(fxCode) : null;
    const typeMeta = getInvestmentTypeMeta(asset.type);
    const liveRate = isFx ? getFxRateToIdr(fxCode, fxRatesToIdr, exchangeRate) : usdToIdr;
    const qty = asset.quantity && asset.quantity > 0 ? asset.quantity : 0;

    const depositMetrics = isDeposit
      ? computeDepositMetrics({
          principal: asset.currentValue,
          interestRate: asset.interestRate,
          taxRate: asset.taxRate,
          startDate: asset.startDate,
          maturityDate: asset.maturityDate,
          tenorDays: asset.tenorDays,
          todayStr,
          currency: 'IDR',
        })
      : null;

    const valueIdr = isFx
      ? qty > 0
        ? roundCurrencyAmount(qty * liveRate, 'IDR')
        : roundCurrencyAmount(
            asset.currency === 'USD' ? asset.currentValue * usdToIdr : asset.currentValue,
            'IDR'
          )
      : isUsd
        ? roundCurrencyAmount(asset.currentValue * usdToIdr, 'IDR')
        : roundCurrencyAmount(asset.currentValue, 'IDR');

    const costIdr = isFx
      ? roundCurrencyAmount(
          asset.currency === 'USD' ? asset.costBasis * usdToIdr : asset.costBasis,
          'IDR'
        )
      : isUsd
        ? roundCurrencyAmount(asset.costBasis * usdToIdr, 'IDR')
        : roundCurrencyAmount(asset.costBasis, 'IDR');

    const hasCost = costIdr > 0;
    const pnlIdr = hasCost ? roundCurrencyAmount(valueIdr - costIdr, 'IDR') : 0;
    const pnlPct = hasCost && costIdr > 0 ? (pnlIdr / costIdr) * 100 : 0;
    const avgBuyRate = isFx && hasCost && qty > 0 ? costIdr / qty : 0;
    const avgUnitCostNative = !isFx && !isDeposit && hasCost && qty > 0 ? asset.costBasis / qty : 0;

    return {
      isFx,
      isDeposit,
      depositMetrics,
      isUsd,
      fxCode,
      fxMeta,
      typeMeta,
      liveRate,
      qty,
      valueIdr,
      costIdr,
      hasCost,
      pnlIdr,
      pnlPct,
      avgBuyRate,
      avgUnitCostNative,
    };
  }, [asset, fxRatesToIdr, exchangeRate, usdToIdr, todayStr]);

  const assetTransactions = useMemo(() => {
    if (!asset) return [];
    return transactions
      .filter((tx) => tx.investmentAssetId === asset.id)
      .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }, [asset, transactions]);

  if (!asset || !metrics) return null;

  const {
    isFx,
    isDeposit,
    depositMetrics,
    isUsd,
    fxCode,
    fxMeta,
    typeMeta,
    liveRate,
    qty,
    valueIdr,
    costIdr,
    hasCost,
    pnlIdr,
    pnlPct,
    avgBuyRate,
    avgUnitCostNative,
  } = metrics;

  const isPositive = pnlIdr >= 0;
  const deltaColor =
    privacyMode || !hasCost
      ? Palette.muted
      : pnlIdr > 0
        ? Palette.success
        : pnlIdr < 0
          ? Palette.error
          : Palette.muted;

  const canSell = valueIdr > 0 || qty > 0;
  const canQuickUpdate = Boolean(!isDeposit && !isFx && onQuickUpdateValue);
  const showLiveRateRefresh = Boolean((isFx || isUsd) && onRefreshExchangeRate);
  const accentColor = isFx ? fxMeta?.color || Palette.accentTeal : typeMeta.color;

  const displayTitle = isFx
    ? asset.name.trim().toUpperCase() === fxCode
      ? `${fxCode} · ${fxMeta?.name || fxCode}`
      : asset.name.trim()
    : asset.name.trim();

  const identitySubtitle = isFx
    ? [fxCode, asset.platform?.trim() || 'Foreign Currency'].filter(Boolean).join(' · ')
    : [typeMeta.label, asset.platform?.trim()].filter(Boolean).join(' · ');

  const depositRolloverLabel = getDepositRolloverLabel(asset.rolloverMode);

  const detailRows: DetailRowItem[] = [];
  if (isDeposit && depositMetrics) {
    if (depositMetrics.interestRate > 0) {
      detailRows.push({
        key: 'rate',
        label: 'Interest Rate',
        value: `${depositMetrics.interestRate}% p.a.`,
        mono: true,
      });
    }
    if (asset.maturityDate) {
      detailRows.push({
        key: 'maturity',
        label: 'Maturity',
        value: `${formatDate(asset.maturityDate)} · ${depositRolloverLabel}`,
      });
    } else {
      detailRows.push({
        key: 'instruction',
        label: 'At Maturity',
        value: depositRolloverLabel,
      });
    }
    if (depositMetrics.netInterest > 0) {
      detailRows.push({
        key: 'net-interest',
        label: 'Est. Net Interest',
        value: privacyMode
          ? '••••••'
          : `+${formatCurrency(depositMetrics.netInterest, 'IDR', false)}`,
        mono: true,
      });
      detailRows.push({
        key: 'maturity-total',
        label: 'At Maturity',
        value: formatCurrency(depositMetrics.maturityValue, 'IDR', privacyMode),
        mono: true,
      });
    }
  } else if (isFx) {
    if (qty > 0) {
      detailRows.push({
        key: 'balance',
        label: 'Holding',
        value: formatForeignAmount(qty, fxCode, privacyMode),
        mono: true,
      });
    }
    detailRows.push({
      key: 'live-rate',
      label: 'Rate',
      value: `1 ${fxCode} = ${formatFxRateIdr(liveRate)}`,
      mono: true,
    });
    if (hasCost) {
      detailRows.push({
        key: 'cost-basis',
        label: 'Cost Basis',
        value: formatCurrency(costIdr, 'IDR', privacyMode),
        mono: true,
      });
    }
    if (avgBuyRate > 0) {
      detailRows.push({
        key: 'avg-rate',
        label: 'Avg. Buy Rate',
        value: privacyMode ? '••••••' : formatFxRateIdr(avgBuyRate),
        mono: true,
      });
    }
  } else {
    if (hasCost) {
      detailRows.push({
        key: 'cost-basis',
        label: 'Cost Basis',
        value: formatCurrency(costIdr, 'IDR', privacyMode),
        mono: true,
      });
    }
    if (qty > 0) {
      const unitSuffix = asset.unitLabel?.trim() ? ` ${asset.unitLabel.trim()}` : '';
      detailRows.push({
        key: 'quantity',
        label: 'Quantity',
        value: privacyMode ? '••••' : `${formatAssetQuantity(qty)}${unitSuffix}`,
        mono: true,
      });
    }
    if (avgUnitCostNative > 0) {
      const unitSuffix = asset.unitLabel?.trim() ? ` / ${asset.unitLabel.trim()}` : '';
      detailRows.push({
        key: 'avg-cost',
        label: 'Avg. Cost',
        value: privacyMode
          ? '••••••'
          : `${formatCurrency(avgUnitCostNative, asset.currency, false)}${unitSuffix}`,
        mono: true,
      });
    }
    if (isUsd) {
      detailRows.push({
        key: 'usd-value',
        label: 'USD Value',
        value: formatCurrency(asset.currentValue, 'USD', privacyMode),
        mono: true,
      });
    }
  }

  if (asset.platform?.trim()) {
    detailRows.push({
      key: 'platform',
      label: 'Platform',
      value: asset.platform.trim(),
    });
  }

  const displayedTxs = assetTransactions.slice(0, visibleActivityCount);
  const remainingTxs = Math.max(0, assetTransactions.length - displayedTxs.length);
  const nextBatchSize = Math.min(20, remainingTxs);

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

  return (
    <BottomSheetModal
      visible={Boolean(propAsset)}
      onClose={onClose}
      fullPage
      presentation="push"
      sheetStyle={styles.fullPageCanvas}
    >
      {/* Clean Top Navigation Bar (1:1 AccountDetailModal) */}
      <View style={[styles.topNavBar, { paddingTop: insets.top + 10 }]}>
        <ScalePressable
          contentStyle={styles.navCircleBtn}
          scaleTo={0.9}
          onPress={() => {
            AppHaptics.light();
            onClose();
          }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={19} color={Palette.ink} strokeWidth={2.1} />
        </ScalePressable>

        <View style={styles.topNavRightCluster}>
          {showLiveRateRefresh ? (
            <ScalePressable
              contentStyle={styles.navCircleBtn}
              scaleTo={0.9}
              onPress={handleRefreshRates}
              disabled={refreshingRates}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Refresh live exchange rate"
            >
              {refreshingRates ? (
                <ActivityIndicator size="small" color={Palette.primary} />
              ) : (
                <RefreshCw size={16} color={Palette.ink} strokeWidth={2} />
              )}
            </ScalePressable>
          ) : null}
        </View>
      </View>

      <ScrollView
        style={styles.scrollView}
        scrollEnabled={!isScrubbingChart}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 20) + 32 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. Balance-First Identity Header (1:1 Sister to AccountDetailModal Opsi A) */}
        <View style={styles.heroHeader}>
          <View style={styles.identityRow}>
            {isFx ? (
              <View style={styles.flagCircleWrap}>
                <CurrencyFlagIcon code={fxCode} size={44} />
              </View>
            ) : (
              <View style={[styles.iconCircleLg, { backgroundColor: typeMeta.tintBg }]}>
                {renderInvestmentIcon(asset.type, 20, typeMeta.color)}
              </View>
            )}
            <View style={styles.identityTextCol}>
              <Text style={styles.identityTitle} numberOfLines={1}>
                {displayTitle}
              </Text>
              <Text style={styles.identitySubtitle} numberOfLines={1}>
                {identitySubtitle}
              </Text>
            </View>
          </View>

          <Text
            style={styles.heroBalanceAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {formatCurrency(valueIdr, 'IDR', privacyMode)}
          </Text>

          {isDeposit && depositMetrics ? (
            <>
              <View style={styles.deltaRow}>
                <Text
                  style={[
                    styles.deltaText,
                    {
                      color:
                        depositMetrics.status === 'matured' || depositMetrics.status === 'maturing_today'
                          ? Palette.primary
                          : depositMetrics.status === 'maturing_soon'
                            ? Palette.accentAmber
                            : Palette.muted,
                    },
                  ]}
                  numberOfLines={1}
                >
                  {depositMetrics.hasSchedule && asset.maturityDate
                    ? `${depositMetrics.countdownLabel} · ${formatDate(asset.maturityDate)}`
                    : depositMetrics.countdownLabel}
                </Text>
              </View>

              {depositMetrics.hasSchedule ? (
                <AnimatedProgressBar
                  percentage={depositMetrics.progressPct}
                  fillColor={
                    depositMetrics.status === 'matured' || depositMetrics.status === 'maturing_today'
                      ? Palette.primary
                      : depositMetrics.status === 'maturing_soon'
                        ? Palette.accentAmber
                        : accentColor
                  }
                  trackColor={Palette.surfaceSoft}
                  height={3.5}
                  borderRadius={2}
                  style={styles.depositProgressBar}
                />
              ) : null}
            </>
          ) : (
            <View style={styles.deltaRow}>
              {hasCost ? (
                <>
                  {!privacyMode ? (
                    isPositive ? (
                      <ArrowUpRight size={14} color={deltaColor} strokeWidth={2.4} />
                    ) : (
                      <ArrowDownRight size={14} color={deltaColor} strokeWidth={2.4} />
                    )
                  ) : null}
                  <Text style={[styles.deltaText, { color: deltaColor }]} numberOfLines={1}>
                    {privacyMode
                      ? '••••••'
                      : `${isPositive ? '+' : '-'}${formatCurrency(Math.abs(pnlIdr), 'IDR', false)} (${isPositive ? '+' : ''}${pnlPct.toFixed(1)}%)`}
                  </Text>
                </>
              ) : isFx && qty > 0 ? (
                <Text style={styles.deltaMuted} numberOfLines={1}>
                  {formatForeignAmount(qty, fxCode, privacyMode)}
                </Text>
              ) : null}
            </View>
          )}

          {!isDeposit ? (
            <InvestmentTrendChart
              asset={asset}
              snapshots={investmentSnapshots}
              todayStr={todayStr}
              liveFxRate={isFx ? liveRate : undefined}
              fxCode={isFx ? fxCode : undefined}
              privacyMode={privacyMode}
              onScrubStateChange={setIsScrubbingChart}
            />
          ) : null}
        </View>

        {/* 2. Symmetrical Quick Actions Bar (Deposit: Disburse/Rollover/Edit | Investment: Buy/Sell/Update/Edit | FX: Buy/Sell/Edit) */}
        <View style={[styles.quickActionBar, !isDeposit && styles.quickActionBarWithChart]}>
          {isDeposit && onOpenDepositAction ? (
            <>
              <ScalePressable
                style={styles.quickActionCol}
                contentStyle={styles.quickActionInner}
                scaleTo={0.92}
                onPress={() => {
                  AppHaptics.light();
                  onOpenDepositAction(asset, 'disburse');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Disburse ${displayTitle}`}
              >
                <View style={styles.quickCirclePrimary}>
                  <ArrowDownLeft size={19} color={Palette.white} strokeWidth={2.2} />
                </View>
                <Text style={styles.quickActionLabel} numberOfLines={1}>
                  Disburse
                </Text>
              </ScalePressable>

              <ScalePressable
                style={styles.quickActionCol}
                contentStyle={styles.quickActionInner}
                scaleTo={0.92}
                onPress={() => {
                  AppHaptics.light();
                  onOpenDepositAction(asset, 'rollover');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Rollover ${displayTitle}`}
              >
                <View style={styles.quickCircleNeutral}>
                  <RefreshCw size={18} color={Palette.ink} strokeWidth={2.1} />
                </View>
                <Text style={styles.quickActionLabel} numberOfLines={1}>
                  Rollover
                </Text>
              </ScalePressable>
            </>
          ) : (
            <>
              <ScalePressable
                style={styles.quickActionCol}
                contentStyle={styles.quickActionInner}
                scaleTo={0.92}
                onPress={() => {
                  AppHaptics.light();
                  onOpenTrade(asset, 'buy');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Buy more ${displayTitle}`}
              >
                <View style={styles.quickCirclePrimary}>
                  <ArrowUpRight size={19} color={Palette.white} strokeWidth={2.2} />
                </View>
                <Text style={styles.quickActionLabel} numberOfLines={1}>
                  Buy
                </Text>
              </ScalePressable>

              <ScalePressable
                style={styles.quickActionCol}
                contentStyle={[styles.quickActionInner, !canSell && styles.quickActionDisabled]}
                scaleTo={0.92}
                disabled={!canSell}
                onPress={() => {
                  AppHaptics.light();
                  onOpenTrade(asset, 'sell');
                }}
                accessibilityRole="button"
                accessibilityLabel={`Sell ${displayTitle}`}
                accessibilityState={{ disabled: !canSell }}
              >
                <View style={styles.quickCircleNeutral}>
                  <ArrowDownLeft size={19} color={Palette.ink} strokeWidth={2.1} />
                </View>
                <Text style={styles.quickActionLabel} numberOfLines={1}>
                  Sell
                </Text>
              </ScalePressable>

              {canQuickUpdate ? (
                <ScalePressable
                  style={styles.quickActionCol}
                  contentStyle={[
                    styles.quickActionInner,
                    updatingValue && styles.quickActionDisabled,
                  ]}
                  scaleTo={0.92}
                  disabled={updatingValue}
                  onPress={() => {
                    AppHaptics.light();
                    setUpdateValueModalVisible(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Update current value for ${displayTitle}`}
                >
                  <View style={styles.quickCircleNeutral}>
                    {updatingValue ? (
                      <ActivityIndicator size="small" color={Palette.primary} />
                    ) : (
                      <TrendingUp size={18} color={Palette.ink} strokeWidth={2} />
                    )}
                  </View>
                  <Text style={styles.quickActionLabel} numberOfLines={1}>
                    Update
                  </Text>
                </ScalePressable>
              ) : null}
            </>
          )}

          <ScalePressable
            style={styles.quickActionCol}
            contentStyle={styles.quickActionInner}
            scaleTo={0.92}
            onPress={() => {
              AppHaptics.light();
              onEdit(asset);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${displayTitle}`}
          >
            <View style={styles.quickCircleNeutral}>
              <Edit3 size={18} color={Palette.ink} strokeWidth={2} />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={1}>
              Edit
            </Text>
          </ScalePressable>
        </View>

        {/* 3. Position Details (Clean Hairline Key-Value List) */}
        {detailRows.length > 0 ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Details</Text>
            </View>
            <View style={styles.detailCard}>
              {detailRows.map((row, idx) => {
                const isLast = idx === detailRows.length - 1;
                return (
                  <View key={row.key}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel} numberOfLines={1}>
                        {row.label}
                      </Text>
                      <Text
                        style={[styles.detailValue, row.mono && styles.detailValueMono]}
                        numberOfLines={1}
                      >
                        {row.value}
                      </Text>
                    </View>
                    {!isLast ? <View style={styles.detailDivider} /> : null}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}

        {/* 4. Optional Notes (only when populated) */}
        {asset.notes?.trim() ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionTitle}>Notes</Text>
            </View>
            <View style={styles.notesCard}>
              <Text style={styles.notesText}>{asset.notes.trim()}</Text>
            </View>
          </View>
        ) : null}

        {/* 5. Trade Activity (Unified Ledger Rows — 1:1 AccountDetailModal) */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Activity</Text>
            {assetTransactions.length > 0 ? (
              <Text style={styles.sectionCount}>
                {privacyMode ? '••' : `${assetTransactions.length}`}
              </Text>
            ) : null}
          </View>

          {assetTransactions.length === 0 ? (
            <Text style={styles.emptyActivityText}>
              {isDeposit ? 'No deposit activity logged yet' : 'No buy or sell activity logged yet'}
            </Text>
          ) : (
            <View>
              {displayedTxs.map((tx, idx) => {
                const sourceWallet = walletById.get(tx.walletId);
                return (
                  <TransactionItemRow
                    key={tx.id}
                    transaction={tx}
                    categoryIcon={getCategoryIconName(tx.category, tx.type, {
                      merchantName: tx.merchantName,
                      notes: tx.notes,
                    })}
                    walletName={sourceWallet?.name || tx.deletedWalletName}
                    privacyMode={privacyMode}
                    isLastInSection={idx === displayedTxs.length - 1}
                    onPress={onSelectTransaction}
                  />
                );
              })}

              {remainingTxs > 0 ? (
                <TouchableOpacity
                  style={styles.loadMoreRow}
                  onPress={() => {
                    AppHaptics.light();
                    setVisibleActivityCount((prev) => prev + 20);
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel={`Load ${nextBatchSize} more transactions`}
                >
                  <Text style={styles.loadMoreText}>
                    {`Show ${nextBatchSize} more (${remainingTxs} left)`}
                  </Text>
                  <ChevronDown size={15} color={Palette.primary} />
                </TouchableOpacity>
              ) : assetTransactions.length > 15 ? (
                <TouchableOpacity
                  style={styles.loadMoreRow}
                  onPress={() => {
                    AppHaptics.light();
                    setVisibleActivityCount(15);
                  }}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityLabel="Collapse activity list"
                >
                  <Text style={styles.loadMoreText}>Show less</Text>
                  <ChevronUp size={15} color={Palette.primary} />
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>

      {canQuickUpdate ? (
        <AmountInputModal
          visible={updateValueModalVisible}
          title={displayTitle}
          subtitle={
            qty > 0
              ? `Current Total Value (${asset.currency})`
              : `Current Value (${asset.currency})`
          }
          initialAmount={formatCurrencyNumberForInput(
            asset.currentValue,
            asset.currency,
            asset.currency === 'IDR' ? 13 : 9
          )}
          privacyMode={privacyMode}
          currency={asset.currency}
          maxDigits={asset.currency === 'IDR' ? 13 : 9}
          onConfirm={async (formattedStr) => {
            setUpdateValueModalVisible(false);
            if (!onQuickUpdateValue || updatingValue) return;
            const parsed = parseAmount(formattedStr, asset.currency);
            if (!Number.isFinite(parsed) || parsed < 0) return;
            setUpdatingValue(true);
            try {
              await onQuickUpdateValue(asset.id, parsed);
            } finally {
              setUpdatingValue(false);
            }
          }}
          onClose={() => setUpdateValueModalVisible(false)}
        />
      ) : null}
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  fullPageCanvas: {
    backgroundColor: Palette.canvas,
    paddingTop: 0,
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  topNavRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },

  /* ── 1. Balance-First Identity Header ───────────────────────────────── */
  heroHeader: {
    paddingTop: 4,
    paddingBottom: 6,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconCircleLg: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  flagCircleWrap: {
    flexShrink: 0,
  },
  identityTextCol: {
    flex: 1,
    minWidth: 0,
  },
  identityTitle: {
    ...Typography.editorialTitle,
    fontSize: 19,
    lineHeight: 24,
    color: Palette.ink,
  },
  identitySubtitle: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 17,
    color: Palette.muted,
    marginTop: 2,
  },
  heroBalanceAmount: {
    ...Typography.display,
    fontSize: 33,
    lineHeight: 40,
    fontWeight: '700',
    color: Palette.ink,
    marginTop: 20,
    includeFontPadding: false,
  },
  deltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 8,
  },
  deltaText: {
    ...Typography.mono,
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  deltaMuted: {
    ...Typography.caption,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.muted,
  },
  depositProgressBar: {
    marginTop: 14,
  },

  /* ── 2. 3-Circle Quick Actions ──────────────────────────────────────── */
  quickActionBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-around',
    marginTop: 24,
    marginBottom: 26,
    paddingHorizontal: 16,
  },
  quickActionBarWithChart: {
    marginTop: 18,
    paddingHorizontal: 8,
  },
  quickActionCol: {
    flex: 1,
  },
  quickActionInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  quickActionDisabled: {
    opacity: 0.4,
  },
  quickCirclePrimary: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCircleNeutral: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
    textAlign: 'center',
  },

  /* ── 3. Position Details & Notes ────────────────────────────────────── */
  sectionBlock: {
    marginBottom: 24,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
  },
  sectionCount: {
    ...Typography.code,
    fontSize: 12,
    color: Palette.mutedSoft,
  },
  detailCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 13,
  },
  detailLabel: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
    flexShrink: 0,
  },
  detailValue: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    textAlign: 'right',
    flex: 1,
  },
  detailValueMono: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  detailDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
  },
  notesCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  notesText: {
    ...Typography.body,
    fontSize: 13.5,
    lineHeight: 20,
    color: Palette.bodyStrong,
  },

  /* ── 4. Trade Activity ──────────────────────────────────────────────── */
  emptyActivityText: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
    paddingVertical: 10,
  },
  loadMoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 14,
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  loadMoreText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },
});
