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
  Transaction,
  Wallet,
} from '../../types';
import {
  computeDepositMetrics,
  getDepositRolloverLabel,
} from '../../utils/deposits';
import { formatCurrency, formatDate, roundCurrencyAmount } from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { BottomSheetModal } from '../BottomSheetModal';
import { CurrencyFlagIcon } from '../CurrencyFlagIcon';
import { AnimatedProgressBar, ScalePressable } from '../MotionPrimitives';
import { TransactionItemRow } from '../TransactionItemRow';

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
  onEdit: (asset: InvestmentAsset) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onRefreshExchangeRate?: () => Promise<ExchangeRateResult | null>;
  onClose: () => void;
}

export const InvestmentDetailModal: React.FC<InvestmentDetailModalProps> = ({
  asset: propAsset,
  allAssets,
  transactions,
  wallets,
  exchangeRate,
  fxRatesToIdr,
  exchangeRateInfo,
  privacyMode,
  getCategoryIconName,
  onOpenTrade,
  onOpenDepositAction,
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

  useSyncOnChange([propAsset?.id], () => {
    setVisibleActivityCount(15);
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

    // Group total (pure investments | deposits | currencies) for Portfolio Share %
    let groupTotalIdr = 0;
    allAssets.forEach((item) => {
      const itemIsFx = item.type === 'fx';
      const itemIsDeposit = item.type === 'deposit';
      if (itemIsFx !== isFx || itemIsDeposit !== isDeposit) return;
      if (itemIsFx) {
        const code = normalizeFxCode(item.unitLabel || item.currency);
        const rate = getFxRateToIdr(code, fxRatesToIdr, exchangeRate);
        const q = item.quantity && item.quantity > 0 ? item.quantity : 0;
        groupTotalIdr +=
          q > 0
            ? roundCurrencyAmount(q * rate, 'IDR')
            : roundCurrencyAmount(
                item.currency === 'USD' ? item.currentValue * usdToIdr : item.currentValue,
                'IDR'
              );
      } else {
        groupTotalIdr +=
          item.currency === 'USD'
            ? roundCurrencyAmount(item.currentValue * usdToIdr, 'IDR')
            : roundCurrencyAmount(item.currentValue, 'IDR');
      }
    });

    const sharePct = groupTotalIdr > 0 && valueIdr > 0 ? (valueIdr / groupTotalIdr) * 100 : 0;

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
      sharePct,
      groupTotalIdr,
    };
  }, [asset, allAssets, fxRatesToIdr, exchangeRate, usdToIdr, todayStr]);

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
    sharePct,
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
  const nativeLine = isDeposit && depositMetrics
    ? [
        depositMetrics.interestRate > 0 ? `${depositMetrics.interestRate}% p.a.` : '',
        depositMetrics.tenorLabel,
        depositRolloverLabel,
      ]
        .filter(Boolean)
        .join(' · ')
    : isFx
      ? qty > 0
        ? `${formatForeignAmount(qty, fxCode, privacyMode)} · 1 ${fxCode} = ${formatFxRateIdr(liveRate)}`
        : `1 ${fxCode} = ${formatFxRateIdr(liveRate)}`
      : isUsd
        ? `${formatCurrency(asset.currentValue, 'USD', privacyMode)} · 1 USD = ${formatFxRateIdr(usdToIdr)}`
        : '';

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
    if (depositMetrics.tenorDays > 0) {
      detailRows.push({
        key: 'tenor',
        label: 'Tenor',
        value: depositMetrics.tenorLabel
          ? `${depositMetrics.tenorLabel} (${depositMetrics.tenorDays} days)`
          : `${depositMetrics.tenorDays} days`,
      });
    }
    if (asset.startDate) {
      detailRows.push({
        key: 'placed-on',
        label: 'Placed On',
        value: formatDate(asset.startDate),
      });
    }
    if (asset.maturityDate) {
      detailRows.push({
        key: 'maturity-date',
        label: 'Maturity Date',
        value: formatDate(asset.maturityDate),
      });
    }
    detailRows.push({
      key: 'instruction',
      label: 'At Maturity',
      value:
        asset.rolloverMode === 'aro_plus'
          ? 'ARO+ (Compound)'
          : asset.rolloverMode === 'aro'
            ? 'ARO (Renew Principal)'
            : 'Non-ARO (Disburse All)',
    });
    if (depositMetrics.grossInterest > 0) {
      detailRows.push({
        key: 'gross-interest',
        label: 'Est. Gross Interest',
        value: formatCurrency(depositMetrics.grossInterest, 'IDR', privacyMode),
        mono: true,
      });
      detailRows.push({
        key: 'tax',
        label: 'PPh Final Tax',
        value:
          depositMetrics.taxRate > 0
            ? privacyMode
              ? `${depositMetrics.taxRate}%`
              : `${depositMetrics.taxRate}% (-${formatCurrency(depositMetrics.taxAmount, 'IDR', false)})`
            : 'Tax-free (0%)',
        mono: true,
      });
    }
  } else if (isFx) {
    detailRows.push({
      key: 'currency',
      label: 'Currency',
      value: fxMeta ? `${fxMeta.name} (${fxCode})` : fxCode,
    });
    if (qty > 0) {
      detailRows.push({
        key: 'balance',
        label: 'Balance',
        value: formatForeignAmount(qty, fxCode, privacyMode),
        mono: true,
      });
    }
    detailRows.push({
      key: 'live-rate',
      label: exchangeRateInfo?.isLive ? 'Live Rate' : 'Reference Rate',
      value: `1 ${fxCode} = ${formatFxRateIdr(liveRate)}`,
      mono: true,
    });
    if (avgBuyRate > 0) {
      detailRows.push({
        key: 'avg-rate',
        label: 'Avg. Buy Rate',
        value: privacyMode ? '••••••' : formatFxRateIdr(avgBuyRate),
        mono: true,
      });
    }
  } else {
    detailRows.push({
      key: 'class',
      label: 'Asset Class',
      value: typeMeta.label,
    });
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
        label: 'Avg. Unit Cost',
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
      detailRows.push({
        key: 'usd-rate',
        label: exchangeRateInfo?.isLive ? 'Live USD Rate' : 'Reference Rate',
        value: `1 USD = ${formatFxRateIdr(usdToIdr)}`,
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

  if (sharePct > 0) {
    detailRows.push({
      key: 'share',
      label: 'Portfolio Share',
      value: privacyMode
        ? '••%'
        : `${sharePct.toFixed(1)}% of ${isFx ? 'Currencies' : isDeposit ? 'Deposits' : 'Investments'}`,
      mono: true,
    });
  }

  if (asset.updatedAt) {
    detailRows.push({
      key: 'updated',
      label: 'Updated',
      value: formatDate(asset.updatedAt),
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

          {nativeLine ? (
            <Text style={styles.nativeSubText} numberOfLines={1}>
              {nativeLine}
            </Text>
          ) : null}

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

              <View style={styles.balanceSplitBlock}>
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
                    style={styles.shareTrack}
                  />
                ) : null}
                <View style={styles.splitRow}>
                  <View style={styles.splitCol}>
                    <Text style={styles.splitLabel}>Est. Net Interest</Text>
                    <Text
                      style={[
                        styles.splitValue,
                        depositMetrics.netInterest > 0
                          ? { color: privacyMode ? Palette.muted : Palette.success }
                          : styles.splitMuted,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {depositMetrics.netInterest > 0
                        ? privacyMode
                          ? '••••••'
                          : `+${formatCurrency(depositMetrics.netInterest, 'IDR', false)}`
                        : '—'}
                    </Text>
                  </View>

                  <View style={styles.splitDivider} />

                  <View style={styles.splitCol}>
                    <Text style={styles.splitLabel}>At Maturity</Text>
                    <Text
                      style={styles.splitValue}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {formatCurrency(depositMetrics.maturityValue, 'IDR', privacyMode)}
                    </Text>
                  </View>
                </View>
              </View>
            </>
          ) : (
            <>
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
                ) : (
                  <Text style={styles.deltaMuted} numberOfLines={1}>
                    Cost basis not set
                  </Text>
                )}
              </View>

              {/* Subtle Portfolio Weight Track + 50/50 Cost Basis | Return Split */}
              <View style={styles.balanceSplitBlock}>
                {sharePct > 0 ? (
                  <AnimatedProgressBar
                    percentage={privacyMode ? 0 : Math.min(100, sharePct)}
                    fillColor={accentColor}
                    trackColor={Palette.surfaceSoft}
                    height={3.5}
                    borderRadius={2}
                    style={styles.shareTrack}
                  />
                ) : null}
                <View style={styles.splitRow}>
                  <View style={styles.splitCol}>
                    <Text style={styles.splitLabel}>Cost Basis</Text>
                    <Text
                      style={[styles.splitValue, !hasCost && styles.splitMuted]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {hasCost ? formatCurrency(costIdr, 'IDR', privacyMode) : '—'}
                    </Text>
                  </View>

                  <View style={styles.splitDivider} />

                  <View style={styles.splitCol}>
                    <Text style={styles.splitLabel}>
                      {isFx
                        ? isPositive
                          ? 'FX Gain'
                          : 'FX Loss'
                        : isPositive
                          ? 'Unrealized Gain'
                          : 'Unrealized Loss'}
                    </Text>
                    <Text
                      style={[
                        styles.splitValue,
                        hasCost ? { color: deltaColor } : styles.splitMuted,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {!hasCost
                        ? '—'
                        : privacyMode
                          ? '••••••'
                          : `${isPositive ? '+' : '-'}${formatCurrency(Math.abs(pnlIdr), 'IDR', false)}`}
                    </Text>
                  </View>
                </View>
              </View>
            </>
          )}
        </View>

        {/* 2. Symmetrical 3-Circle Quick Actions Bar (Deposit: Disburse/Rollover/Edit | Other: Buy/Sell/Edit) */}
        <View style={styles.quickActionBar}>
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
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Position</Text>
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
    fontSize: 32,
    lineHeight: 39,
    fontWeight: '700',
    color: Palette.ink,
    marginTop: 18,
    includeFontPadding: false,
  },
  nativeSubText: {
    ...Typography.code,
    fontSize: 12.5,
    lineHeight: 17,
    color: Palette.muted,
    marginTop: 4,
  },
  deltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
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
    fontSize: 12.5,
    lineHeight: 18,
    color: Palette.mutedSoft,
  },
  balanceSplitBlock: {
    marginTop: 16,
  },
  shareTrack: {
    marginBottom: 12,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  splitCol: {
    flex: 1,
    minWidth: 0,
  },
  splitDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: Palette.hairline,
    marginHorizontal: 14,
  },
  splitLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginBottom: 3,
  },
  splitValue: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  splitMuted: {
    color: Palette.mutedSoft,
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
