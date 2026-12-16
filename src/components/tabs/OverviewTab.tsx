import React, { useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import {
  TrendingUp,
  TrendingDown,
  Edit3,
  Camera,
  ImageIcon,
  ArrowLeftRight,
  Plus,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Receipt,
  FileText,
  Zap,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import {
  Wallet,
  Transaction,
  RoutineBundle,
  CurrencyType,
  BillingCycleConfig,
  CategoryIconContext,
  isTransferTransaction,
} from '../../types';
import { isRoutineLoggedOnDate } from '../../utils/routines';
import { CategoryIcon } from '../CategoryIcon';
import { formatCurrency, formatMonthYear, getPrevMonthKey, getNextMonthKey, roundCurrencyAmount } from '../../utils/formatters';
import {
  DEFAULT_BILLING_CYCLE,
  getCurrentPeriodKey,
  isTimestampInPeriod,
  formatCycleRangeShort,
  shiftPeriodKey,
} from '../../utils/billingCycle';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { AppHaptics } from '../../utils/haptics';
import { AccountCardItem } from '../AccountCardItem';
import { TransactionItemRow } from '../TransactionItemRow';
import { ScalePressable } from '../MotionPrimitives';

interface RoutineCardProps {
  routine: RoutineBundle;
  todayStr: string;
  walletById: Map<string, Wallet>;
  privacyMode: boolean;
  onRun: (routine: RoutineBundle) => void;
  onEdit?: (routine: RoutineBundle) => void;
}

const RoutineCard = React.memo<RoutineCardProps>(
  ({ routine, todayStr, walletById, privacyMode, onRun, onEdit }) => {
    const doneToday = isRoutineLoggedOnDate(routine, todayStr);
    const iconBoxBg = doneToday ? Palette.accentTeal : Palette.primary;

    const totals = routine.items.reduce(
      (acc, it) => {
        const w = walletById.get(it.walletId);
        if (!w) return acc;
        acc[w.currency] = roundCurrencyAmount(acc[w.currency] + it.amount, w.currency);
        return acc;
      },
      { IDR: 0, USD: 0 } as Record<CurrencyType, number>
    );
    const totalLabel = privacyMode
      ? '••••••'
      : totals.IDR > 0 && totals.USD > 0
        ? `${formatCurrency(totals.IDR, 'IDR', false)} + ${formatCurrency(totals.USD, 'USD', false)}`
        : totals.USD > 0
          ? formatCurrency(totals.USD, 'USD', false)
          : formatCurrency(totals.IDR, 'IDR', false);

    const itemCountLabel = `${routine.items.length} ${routine.items.length === 1 ? 'item' : 'items'}`;

    return (
      <ScalePressable
        style={styles.routineCardOuter}
        contentStyle={styles.routineCard}
        scaleTo={0.975}
        activeOpacity={0.94}
        onPress={() => {
          AppHaptics.light();
          onRun(routine);
        }}
        onLongPress={
          onEdit
            ? () => {
                AppHaptics.medium();
                onEdit(routine);
              }
            : undefined
        }
        accessibilityRole="button"
        accessibilityLabel={`${routine.name}, ${itemCountLabel}${doneToday ? ', done today' : ''}`}
        accessibilityHint={onEdit ? 'Tap to open, long press to edit' : 'Tap to open'}
      >
        <View style={styles.routineTopRow}>
          <View style={styles.routineLeft}>
            <View style={[styles.routineIconBox, { backgroundColor: iconBoxBg }]}>
              <CategoryIcon name={routine.icon || 'Bus'} size={19} color={Palette.white} />
            </View>
            <View style={styles.routineTextCol}>
              <Text style={styles.routineTitle} numberOfLines={2}>
                {routine.name}
              </Text>
              <Text style={styles.routineSubText} numberOfLines={1}>
                {itemCountLabel}
              </Text>
            </View>
          </View>

          <View style={styles.routineRight}>
            {doneToday ? (
              <View style={[styles.routineStateBadge, styles.routineStateBadgeDone]}>
                <Text style={[styles.routineStateText, styles.routineStateTextDone]}>
                  Done
                </Text>
              </View>
            ) : null}
            <ChevronRight size={16} color={Palette.mutedSoft} />
          </View>
        </View>

        <View style={styles.routineBottomRow}>
          <Text style={styles.routineCaption}>{doneToday ? 'Done today' : 'Total'}</Text>
          <Text
            style={styles.routineTotal}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {totalLabel}
          </Text>
        </View>
      </ScalePressable>
    );
  }
);
RoutineCard.displayName = 'RoutineCard';

interface OverviewTabProps {
  wallets: Wallet[];
  transactions: Transaction[];
  dailyRoutines?: RoutineBundle[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  selectedMonth: string; // 'YYYY-MM' or 'all'
  billingCycle?: BillingCycleConfig;
  availableMonths?: string[];
  scanning: boolean;
  onNavigateToAccounts?: () => void;
  onNavigateToHistory?: () => void;
  onSelectMonth: (month: string) => void;
  onOpenMonthPicker: () => void;
  onOpenTransferModal: () => void;
  onOpenManualModal: () => void;
  onScanReceipt: () => void;
  onPickFromGallery: () => void;
  onImportStatement?: () => void;
  onOpenCreateRoutine?: () => void;
  onOpenEditRoutine?: (routine: RoutineBundle) => void;
  onOpenRunRoutine?: (routine: RoutineBundle) => void;
  onOpenAccountDetail: (w: Wallet) => void;
  onOpenAddAccount: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onCurrencyChange?: (currency: CurrencyType) => void;
  getCategoryIconName: (
    category: string,
    type?: Transaction['type'],
    context?: CategoryIconContext
  ) => string;
  getPocketName: (pocketId?: string) => string;
}

export const OverviewTab = React.memo<OverviewTabProps>(({
  wallets,
  transactions,
  dailyRoutines = [],
  activeCurrency,
  privacyMode,
  selectedMonth,
  billingCycle = DEFAULT_BILLING_CYCLE,
  availableMonths = [],
  scanning,
  onNavigateToAccounts,
  onNavigateToHistory,
  onSelectMonth,
  onOpenMonthPicker,
  onOpenTransferModal,
  onOpenManualModal,
  onScanReceipt,
  onPickFromGallery,
  onImportStatement,
  onOpenCreateRoutine,
  onOpenEditRoutine,
  onOpenRunRoutine,
  onOpenAccountDetail,
  onOpenAddAccount,
  onSelectTransaction,
  onCurrencyChange,
  getCategoryIconName,
  getPocketName,
}) => {
  const idrWallets = useMemo(
    () => wallets.filter((w) => w.currency === 'IDR'),
    [wallets]
  );
  const walletById = useMemo(() => {
    const map = new Map<string, Wallet>();
    wallets.forEach((w) => map.set(w.id, w));
    return map;
  }, [wallets]);
  const usdWallets = useMemo(
    () => wallets.filter((w) => w.currency === 'USD'),
    [wallets]
  );
  const idrTotalBalance = useMemo(
    () => idrWallets.reduce((sum, w) => sum + w.balance, 0),
    [idrWallets]
  );
  const usdTotalBalance = useMemo(
    () => usdWallets.reduce((sum, w) => sum + w.balance, 0),
    [usdWallets]
  );
  const activeTotalBalance =
    activeCurrency === 'USD' ? usdTotalBalance : idrTotalBalance;

  // Same period-key rule the finance hook uses, updated live so the stepper can be bounded
  const { todayStr } = useCurrentDate();

  // Keep user's routines in stable order (no jumping on tap)
  const sortedRoutines = dailyRoutines;
  const currentPeriodKey = useMemo(() => {
    const parts = todayStr.split('-');
    const nowDate =
      parts.length === 3
        ? new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
        : new Date();
    return getCurrentPeriodKey(billingCycle, nowDate);
  }, [todayStr, billingCycle]);

  // Deduplicate paired transfers (both same-currency and cross-currency) in O(N) via Set lookup
  const unifiedTransactions = useMemo(() => {
    const txIds = new Set<string>();
    for (let i = 0; i < transactions.length; i++) {
      txIds.add(transactions[i].id);
    }
    return transactions.filter((tx) => {
      if (
        tx.type === 'income' &&
        tx.transferPairId &&
        (isTransferTransaction(tx) || tx.merchantName.toLowerCase().startsWith('transfer '))
      ) {
        if (txIds.has(tx.transferPairId)) {
          return false;
        }
      }
      return true;
    });
  }, [transactions]);

  // Filter unified transactions for the selected period (respecting Payday Cycle)
  const monthTransactions = useMemo(() => {
    if (selectedMonth === 'all') return unifiedTransactions;
    return unifiedTransactions.filter((tx) =>
      isTimestampInPeriod(tx.timestamp, selectedMonth, billingCycle)
    );
  }, [unifiedTransactions, selectedMonth, billingCycle]);

  // Monthly stats for the active currency in the Hero Card (excluding internal transfers from In vs Out)
  const currentMonthlyStats = useMemo(() => {
    let rawIncome = 0;
    let rawExpense = 0;
    monthTransactions.forEach((tx) => {
      if (isTransferTransaction(tx)) return;
      if (tx.currency === activeCurrency) {
        if (tx.type === 'income') rawIncome += tx.amount;
        if (tx.type === 'expense') rawExpense += tx.amount;
      }
    });
    const income = roundCurrencyAmount(rawIncome, activeCurrency);
    const expense = roundCurrencyAmount(rawExpense, activeCurrency);
    const totalVolume = roundCurrencyAmount(income + expense, activeCurrency);
    const incomePct = totalVolume > 0 ? (income / totalVolume) * 100 : 50;
    const expensePct = totalVolume > 0 ? (expense / totalVolume) * 100 : 50;
    const incomePctLabel = totalVolume > 0 ? Math.round(incomePct) : 50;
    const expensePctLabel = totalVolume > 0 ? 100 - incomePctLabel : 50;
    const net = roundCurrencyAmount(income - expense, activeCurrency);
    return {
      income,
      expense,
      net,
      totalVolume,
      incomePct,
      expensePct,
      incomePctLabel,
      expensePctLabel,
    };
  }, [monthTransactions, activeCurrency]);

  const recentTransactions = useMemo(() => {
    return monthTransactions.slice(0, 10);
  }, [monthTransactions]);

  // Stepper navigation logic (aligned with AnalyticsTab bounds & respects Payday Cycle)
  const { minPeriodKey, maxPeriodKey } = useMemo(() => {
    let minKey = shiftPeriodKey(currentPeriodKey, -11);
    let maxKey = currentPeriodKey;
    availableMonths.forEach((k) => {
      if (k && k !== 'all') {
        if (k < minKey) minKey = k;
        if (k > maxKey) maxKey = k;
      }
    });
    return { minPeriodKey: minKey, maxPeriodKey: maxKey };
  }, [availableMonths, currentPeriodKey]);

  const isNextDisabled = selectedMonth === 'all' || selectedMonth >= maxPeriodKey;
  const isPrevDisabled = selectedMonth !== 'all' && selectedMonth <= minPeriodKey;

  const handlePrevMonth = () => {
    if (isPrevDisabled) return;
    AppHaptics.selection();
    if (selectedMonth === 'all') {
      const target = shiftPeriodKey(currentPeriodKey, -1);
      onSelectMonth(target < minPeriodKey ? minPeriodKey : target);
      return;
    }
    onSelectMonth(getPrevMonthKey(selectedMonth));
  };

  const handleNextMonth = () => {
    if (isNextDisabled) return;
    AppHaptics.selection();
    onSelectMonth(getNextMonthKey(selectedMonth));
  };

  const periodTitle =
    selectedMonth === 'all'
      ? 'All Time'
      : formatMonthYear(selectedMonth);
  const cycleRangeSubtitle = formatCycleRangeShort(selectedMonth, billingCycle);

  return (
    <View style={styles.container}>
      {/* Total Balance Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <Text style={styles.heroLabel}>Total Balance</Text>
          {onCurrencyChange ? (
            <View style={styles.heroCurrencySwitch}>
              {(['IDR', 'USD'] as const).map((curr) => {
                const isSelected = activeCurrency === curr;
                return (
                  <TouchableOpacity
                    key={curr}
                    style={[
                      styles.heroCurrencyBtn,
                      isSelected && styles.heroCurrencyBtnActive,
                    ]}
                    onPress={() => {
                      AppHaptics.selection();
                      onCurrencyChange(curr);
                    }}
                    activeOpacity={0.75}
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Show ${curr} overview`}
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text
                      style={[
                        styles.heroCurrencyBtnText,
                        isSelected && styles.heroCurrencyBtnTextActive,
                      ]}
                    >
                      {curr}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <View style={styles.currencyBadge}>
              <Text style={styles.currencyBadgeText}>{activeCurrency}</Text>
            </View>
          )}
        </View>

        <Text style={styles.heroAmount} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {formatCurrency(activeTotalBalance, activeCurrency, privacyMode)}
        </Text>

        <View style={styles.heroDivider} />

        {/* Monthly Period Navigator */}
        <View style={styles.periodBar}>
          <TouchableOpacity
            style={[styles.stepperBtn, isPrevDisabled && styles.stepperBtnDisabled]}
            onPress={handlePrevMonth}
            activeOpacity={0.7}
            disabled={isPrevDisabled}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Previous month"
            accessibilityState={{ disabled: isPrevDisabled }}
          >
            <ChevronLeft size={16} color={Palette.ink} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.periodCenterBtn}
            onPress={() => {
              AppHaptics.light();
              onOpenMonthPicker();
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Select period, currently ${periodTitle}`}
          >
            <View style={styles.periodCenterRow}>
              <Calendar size={13} color={Palette.primary} />
              <Text style={styles.periodTitleText} numberOfLines={1}>{periodTitle}</Text>
            </View>
            <Text
              style={styles.periodSubtitleText}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {selectedMonth === 'all'
                ? 'All-Time Flow'
                : cycleRangeSubtitle
                  ? `${cycleRangeSubtitle} • Payday cycle`
                  : 'Tap to change month'}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.stepperBtn, isNextDisabled && styles.stepperBtnDisabled]}
            onPress={handleNextMonth}
            activeOpacity={0.7}
            disabled={isNextDisabled}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Next month"
            accessibilityState={{ disabled: isNextDisabled }}
          >
            <ChevronRight size={16} color={Palette.ink} />
          </TouchableOpacity>
        </View>

        {/* Dual Flow Metric Tiles for Selected Month */}
        <View style={styles.flowMetricsRow}>
          <View style={[styles.flowPill, { backgroundColor: '#EAF8ED' }]}>
            <View style={[styles.flowIndicator, { backgroundColor: '#D1F4D9' }]}>
              <TrendingUp size={14} color={Palette.success} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.flowLabel} numberOfLines={1}>Inflow</Text>
              <Text
                style={[styles.flowValue, { color: Palette.success }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(currentMonthlyStats.income, activeCurrency, privacyMode)}
              </Text>
            </View>
          </View>

          <View style={[styles.flowPill, { backgroundColor: '#FDF2F2' }]}>
            <View style={[styles.flowIndicator, { backgroundColor: '#FCD8D8' }]}>
              <TrendingDown size={14} color={Palette.error} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.flowLabel} numberOfLines={1}>Outflow</Text>
              <Text
                style={[styles.flowValue, { color: Palette.error }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(currentMonthlyStats.expense, activeCurrency, privacyMode)}
              </Text>
            </View>
          </View>
        </View>

        {/* Minimalist Flow Ratio Track */}
        <View style={styles.flowRatioSection}>
          <View style={styles.dualFlowTrack}>
            {!privacyMode && currentMonthlyStats.totalVolume > 0 ? (
              <>
                {currentMonthlyStats.income > 0 ? (
                  <View
                    style={[
                      styles.dualFlowSegment,
                      {
                        flex: currentMonthlyStats.income,
                        backgroundColor: Palette.success,
                      },
                    ]}
                  />
                ) : null}
                {currentMonthlyStats.expense > 0 ? (
                  <View
                    style={[
                      styles.dualFlowSegment,
                      {
                        flex: currentMonthlyStats.expense,
                        backgroundColor: Palette.error,
                      },
                    ]}
                  />
                ) : null}
              </>
            ) : (
              <View style={styles.dualFlowNeutral} />
            )}
          </View>
          <View style={styles.flowRatioMetaRow}>
            <Text
              style={[styles.flowRatioMetaText, styles.flowRatioNetText]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              Net:{' '}
              <Text
                style={{
                  fontWeight: '700',
                  color: privacyMode
                    ? Palette.ink
                    : currentMonthlyStats.net >= 0
                      ? Palette.success
                      : Palette.error,
                }}
              >
                {formatCurrency(currentMonthlyStats.net, activeCurrency, privacyMode)}
              </Text>
            </Text>
            <Text style={[styles.flowRatioMetaText, styles.flowRatioPctText]} numberOfLines={1}>
              {privacyMode
                ? 'Ratio hidden'
                : currentMonthlyStats.totalVolume > 0
                  ? `${currentMonthlyStats.incomePctLabel}% In / ${currentMonthlyStats.expensePctLabel}% Out`
                  : 'No monthly flow'}
            </Text>
          </View>
        </View>
      </View>

      {/* Quick Actions */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>Quick Actions</Text>
      </View>

      <View style={styles.quickActionsGrid}>
        <View style={styles.quickActionsRow}>
          {/* Transfer Button */}
          <ScalePressable
            style={styles.actionTileOuter}
            contentStyle={styles.actionTile}
            scaleTo={0.93}
            onPress={() => {
              AppHaptics.light();
              onOpenTransferModal();
            }}
            accessibilityRole="button"
            accessibilityLabel="Transfer funds between accounts or pockets"
          >
            <View style={[styles.actionIconBadge, { backgroundColor: Palette.surfaceDark }]}>
              <ArrowLeftRight size={17} color={Palette.white} />
            </View>
            <Text style={styles.actionTileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Transfer</Text>
            <Text style={styles.actionTileSub} numberOfLines={1}>Move</Text>
          </ScalePressable>

          {/* Manual Entry Button */}
          <ScalePressable
            style={styles.actionTileOuter}
            contentStyle={styles.actionTile}
            scaleTo={0.93}
            onPress={() => {
              AppHaptics.light();
              onOpenManualModal();
            }}
            accessibilityRole="button"
            accessibilityLabel="Add manual income or expense"
          >
            <View style={[styles.actionIconBadge, { backgroundColor: Palette.primary }]}>
              <Edit3 size={17} color={Palette.white} />
            </View>
            <Text style={styles.actionTileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Manual</Text>
            <Text style={styles.actionTileSub} numberOfLines={1}>Entry</Text>
          </ScalePressable>

          {/* Scan Slip Button */}
          <ScalePressable
            style={styles.actionTileOuter}
            contentStyle={styles.actionTile}
            scaleTo={0.93}
            onPress={() => {
              AppHaptics.light();
              onScanReceipt();
            }}
            disabled={scanning}
            accessibilityRole="button"
            accessibilityLabel="Scan receipt with camera"
            accessibilityState={{ disabled: scanning }}
          >
            <View style={[styles.actionIconBadge, { backgroundColor: Palette.accentTeal }]}>
              <Camera size={17} color={Palette.white} />
            </View>
            <Text style={styles.actionTileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Scan</Text>
            <Text style={styles.actionTileSub} numberOfLines={1}>Camera</Text>
          </ScalePressable>
        </View>

        <View style={styles.quickActionsRow}>
          {/* Upload Button */}
          <ScalePressable
            style={styles.actionTileOuter}
            contentStyle={styles.actionTile}
            scaleTo={0.93}
            onPress={() => {
              AppHaptics.light();
              onPickFromGallery();
            }}
            disabled={scanning}
            accessibilityRole="button"
            accessibilityLabel="Upload receipt from gallery"
            accessibilityState={{ disabled: scanning }}
          >
            <View style={[styles.actionIconBadge, { backgroundColor: '#6D28D9' }]}>
              <ImageIcon size={17} color={Palette.white} />
            </View>
            <Text style={styles.actionTileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Upload</Text>
            <Text style={styles.actionTileSub} numberOfLines={1}>Gallery</Text>
          </ScalePressable>

          {/* e-Statement Button */}
          {onImportStatement ? (
            <ScalePressable
              style={styles.actionTileOuter}
              contentStyle={styles.actionTile}
              scaleTo={0.93}
              onPress={() => {
                AppHaptics.light();
                onImportStatement();
              }}
              disabled={scanning}
              accessibilityRole="button"
              accessibilityLabel="Import e-Statement PDF or CSV"
              accessibilityState={{ disabled: scanning }}
            >
              <View style={[styles.actionIconBadge, { backgroundColor: Palette.accentAmber }]}>
                <FileText size={17} color={Palette.white} />
              </View>
              <Text style={styles.actionTileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>Import</Text>
              <Text style={styles.actionTileSub} numberOfLines={1}>e-Bank</Text>
            </ScalePressable>
          ) : (
            <View style={styles.actionTileOuter} />
          )}
        </View>
      </View>

      {/* Daily Routines — 1-Tap Commute & Recurring Shortcuts */}
      {onOpenCreateRoutine && onOpenRunRoutine ? (
        <>
          <View style={styles.sectionTitleRow}>
            <Text style={styles.sectionTitle}>Daily Routines</Text>
            <TouchableOpacity
              onPress={() => {
                AppHaptics.light();
                onOpenCreateRoutine();
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Create new daily routine"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.viewAllPlansLink}>+ New</Text>
            </TouchableOpacity>
          </View>

          {sortedRoutines.length === 0 ? (
            <ScalePressable
              contentStyle={styles.routineEmptyCard}
              scaleTo={0.98}
              onPress={() => {
                AppHaptics.light();
                onOpenCreateRoutine();
              }}
              accessibilityRole="button"
              accessibilityLabel="Set up your first daily routine shortcut"
            >
              <View style={styles.routineEmptyIcon}>
                <Zap size={17} color={Palette.primary} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.routineEmptyTitle}>Create a Daily Routine</Text>
                <Text style={styles.routineEmptySub} numberOfLines={2}>
                  Bundle KRL, MRT, parking, or daily habits into a 1-tap shortcut.
                </Text>
              </View>
              <ChevronRight size={16} color={Palette.mutedSoft} />
            </ScalePressable>
          ) : (
            <View style={styles.routinesList}>
              {sortedRoutines.map((routine) => (
                <RoutineCard
                  key={routine.id}
                  routine={routine}
                  todayStr={todayStr}
                  walletById={walletById}
                  privacyMode={privacyMode}
                  onRun={onOpenRunRoutine}
                  onEdit={onOpenEditRoutine}
                />
              ))}
            </View>
          )}
        </>
      ) : null}

      {/* Accounts & Wallets */}
      <View style={styles.sectionTitleRow}>
        <Text style={styles.sectionTitle}>Accounts & Wallets</Text>
        {onNavigateToAccounts ? (
          <TouchableOpacity
            onPress={() => {
              AppHaptics.selection();
              onNavigateToAccounts();
            }}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="See all accounts"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Text style={styles.viewAllPlansLink}>See all</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {wallets.length === 0 ? (
        <TouchableOpacity
          style={styles.emptyAddCard}
          onPress={onOpenAddAccount}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Create your first account"
        >
          <View style={styles.emptyAddIconCircle}>
            <Plus size={22} color={Palette.primary} />
          </View>
          <Text style={styles.emptyAddTitle}>Create Your First Account</Text>
          <Text style={styles.emptyAddDesc}>
            Add a bank account, cash wallet, or e-wallet to start tracking.
          </Text>
        </TouchableOpacity>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.accountsScroll}
          contentContainerStyle={styles.accountsScrollContent}
        >
          {wallets.map((w) => (
            <AccountCardItem
              key={w.id}
              wallet={w}
              privacyMode={privacyMode}
              onPress={onOpenAccountDetail}
              variant="horizontal"
            />
          ))}

          <TouchableOpacity
            style={styles.addAccountCardHorizontal}
            onPress={onOpenAddAccount}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Add new account"
          >
            <View style={styles.addAccountIconCircle}>
              <Plus size={20} color={Palette.primary} />
            </View>
            <Text style={styles.addAccountCardTitle} numberOfLines={1}>
              Add Account
            </Text>
          </TouchableOpacity>
        </ScrollView>
      )}

      {/* Monthly Transactions */}
      <View style={styles.txSectionHeader}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.sectionTitle}>Recent Transactions</Text>
          <Text style={styles.txSectionPeriod}>
            {selectedMonth === 'all' ? 'All Time' : periodTitle}
          </Text>
        </View>
        {onNavigateToHistory ? (
          <TouchableOpacity
            onPress={() => {
              AppHaptics.light();
              onNavigateToHistory();
            }}
            activeOpacity={0.7}
            hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
            accessibilityRole="button"
            accessibilityLabel="See all transactions in history"
          >
            <Text style={styles.viewAllPlansLink}>See all</Text>
          </TouchableOpacity>
        ) : null}
      </View>

      {monthTransactions.length === 0 ? (
        <View style={styles.emptyTransactionsCard}>
          <View style={styles.emptyTransactionsIconCircle}>
            <Receipt size={20} color={Palette.primary} />
          </View>
          <Text style={styles.emptyTitle}>
            {selectedMonth === 'all'
              ? 'No transactions yet'
              : `No transactions in ${periodTitle}`}
          </Text>
          <Text style={styles.emptyDesc}>Add your first expense or income for this period.</Text>
          <TouchableOpacity
            style={styles.emptyPrimaryBtn}
            onPress={() => {
              AppHaptics.light();
              onOpenManualModal();
            }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Add transaction"
          >
            <Plus size={15} color={Palette.white} style={{ marginRight: 6 }} />
            <Text style={styles.emptyPrimaryBtnText}>Add Transaction</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          {recentTransactions.map((tx) => {
            const w = tx.walletId ? walletById.get(tx.walletId) : undefined;
            return (
              <TransactionItemRow
                key={tx.id}
                transaction={tx}
                categoryIcon={getCategoryIconName(tx.category, tx.type, {
                  merchantName: tx.merchantName,
                  notes: tx.notes,
                })}
                walletName={w ? w.name?.trim() || w.type : undefined}
                walletType={w?.type}
                pocketName={getPocketName(tx.pocketId)}
                privacyMode={privacyMode}
                onPress={onSelectTransaction}
              />
            );
          })}

          {monthTransactions.length > recentTransactions.length && onNavigateToHistory ? (
            <TouchableOpacity
              style={styles.seeAllBottomBtn}
              onPress={() => {
                AppHaptics.light();
                onNavigateToHistory();
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={
                privacyMode
                  ? 'See all transactions in history'
                  : `See all ${monthTransactions.length} transactions in history`
              }
            >
              <Text style={styles.seeAllBottomBtnText}>
                {privacyMode
                  ? 'See All Transactions'
                  : `See All ${monthTransactions.length} Transactions`}
              </Text>
              <ChevronRight size={15} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}
        </>
      )}
    </View>
  );
});

OverviewTab.displayName = 'OverviewTab';

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  heroCard: {
    backgroundColor: Palette.white,
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 32,
  },
  heroLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  currencyBadge: {
    backgroundColor: Palette.surfaceSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyBadgeText: {
    ...Typography.caption,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    color: Palette.ink,
    includeFontPadding: false,
  },
  heroAmount: {
    ...Typography.display,
    fontSize: 28,
    lineHeight: 34,
    minHeight: 36,
    fontWeight: '700',
    color: Palette.ink,
    marginTop: 10,
    marginBottom: 6,
    includeFontPadding: false,
  },
  heroCurrencySwitch: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    padding: 3,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  heroCurrencyBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    minHeight: 26,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCurrencyBtnActive: {
    backgroundColor: Palette.white,
  },
  heroCurrencyBtnText: {
    ...Typography.caption,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: Palette.muted,
    includeFontPadding: false,
  },
  heroCurrencyBtnTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  heroDivider: {
    height: 1,
    backgroundColor: Palette.hairline,
    marginVertical: 12,
  },
  periodBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 9,
    minHeight: 56,
    marginBottom: 12,
  },
  stepperBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  stepperBtnDisabled: {
    opacity: 0.35,
  },
  periodCenterBtn: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  periodCenterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  periodTitleText: {
    ...Typography.heading,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: Palette.ink,
    includeFontPadding: false,
  },
  periodSubtitleText: {
    ...Typography.caption,
    fontSize: 10.5,
    lineHeight: 14,
    color: Palette.muted,
    marginTop: 4,
    textAlign: 'center',
  },
  flowMetricsRow: {
    flexDirection: 'row',
    gap: 10,
    minHeight: 56,
    marginBottom: 12,
  },
  flowPill: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 14,
    gap: 8,
  },
  flowIndicator: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  flowLabel: {
    ...Typography.caption,
    fontSize: 10,
    color: Palette.muted,
    fontWeight: '500',
  },
  flowValue: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '700',
    marginTop: 1,
    lineHeight: 18,
  },
  flowRatioSection: {
    marginTop: 2,
  },
  dualFlowTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Palette.surfaceSoft,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  dualFlowSegment: {
    height: '100%',
  },
  dualFlowNeutral: {
    flex: 1,
    height: '100%',
    backgroundColor: Palette.hairline,
  },
  flowRatioMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  flowRatioMetaText: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
  },
  flowRatioNetText: {
    flex: 1,
    minWidth: 0,
  },
  flowRatioPctText: {
    flexShrink: 0,
  },
  sectionHeader: {
    marginBottom: 10,
    marginTop: 4,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 10,
  },
  txSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 16,
    marginBottom: 10,
    gap: 10,
  },
  txSectionPeriod: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
  },
  viewAllPlansLink: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
  },
  quickActionsGrid: {
    gap: 8,
    marginBottom: 16,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionTileOuter: {
    flex: 1,
    minWidth: 0,
  },
  actionTile: {
    width: '100%',
    minWidth: 0,
    backgroundColor: Palette.white,
    borderRadius: 14,
    paddingVertical: 11,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 78,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  actionIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  actionTileTitle: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.ink,
    textAlign: 'center',
    width: '100%',
  },
  actionTileSub: {
    ...Typography.caption,
    fontSize: 10,
    color: Palette.muted,
    marginTop: 1,
    textAlign: 'center',
  },
  accountsScroll: {
    marginHorizontal: -20,
    height: 142,
    marginBottom: 6,
  },
  accountsScrollContent: {
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  addAccountCardHorizontal: {
    width: 144,
    height: 136,
    backgroundColor: Palette.white,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  addAccountIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  addAccountCardTitle: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '600',
    color: Palette.primary,
    textAlign: 'center',
  },
  emptyAddCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyAddIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FDF0ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyAddTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 4,
  },
  emptyAddDesc: {
    ...Typography.body,
    fontSize: 12,
    color: Palette.muted,
    textAlign: 'center',
  },
  emptyTransactionsCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
  },
  emptyTransactionsIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FDF0ED',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    marginTop: 12,
  },
  emptyPrimaryBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.white,
  },
  emptyTitle: {
    ...Typography.subheading,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 4,
  },
  emptyDesc: {
    ...Typography.body,
    fontSize: 12,
    color: Palette.muted,
    textAlign: 'center',
  },
  seeAllBottomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 14,
    paddingVertical: 12,
    marginTop: 4,
    marginBottom: 8,
  },
  seeAllBottomBtnText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.primary,
  },
  routineEmptyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 20,
  },
  routineEmptyIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#FFF4EF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  routineEmptyTitle: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  routineEmptySub: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
    lineHeight: 15,
  },
  routinesList: {
    marginBottom: 12,
  },
  routineCardOuter: {
    marginBottom: 10,
  },
  routineCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  routineTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 13,
  },
  routineLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  routineIconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  routineTextCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  routineTitle: {
    ...Typography.subheading,
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
  },
  routineSubText: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 3,
  },
  routineRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  routineStateBadge: {
    backgroundColor: Palette.surfaceSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  routineStateBadgeDone: {
    backgroundColor: Palette.tintIncome,
  },
  routineStateText: {
    ...Typography.caption,
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.muted,
  },
  routineStateTextDone: {
    color: Palette.success,
  },
  routineBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  routineCaption: {
    ...Typography.label,
    fontSize: 10.5,
    color: Palette.muted,
    flexShrink: 0,
  },
  routineTotal: {
    ...Typography.mono,
    fontSize: 16,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
});
