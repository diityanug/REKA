import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  SectionList,
  StyleSheet,
  Keyboard,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Search,
  X,
  Receipt,
  RotateCcw,
  SlidersHorizontal,
  Plus,
  Trash2,
  Pencil,
  CheckSquare,
  HandCoins,
  ChevronRight,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import {
  Transaction,
  CurrencyType,
  FilterType,
  Wallet,
  Pocket,
  BillingCycleConfig,
  CategoryIconContext,
  isTransferTransaction,
} from '../../types';
import { formatCurrency, formatMonthYear, formatMonthShort, formatDate } from '../../utils/formatters';
import {
  DEFAULT_BILLING_CYCLE,
  getPeriodKeyForTimestamp,
  formatCycleRangeShort,
} from '../../utils/billingCycle';
import { AppHaptics } from '../../utils/haptics';
import { TransactionItemRow } from '../TransactionItemRow';
import { HistoryFilterModal } from '../modals/HistoryFilterModal';
import { BatchRenameMerchantModal } from '../modals/BatchRenameMerchantModal';

interface HistoryTabProps {
  transactions: Transaction[];
  allTransactions?: Transaction[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  searchQuery: string;
  historyFilter: FilterType;
  historyCategory: string;
  historyMonth: string;
  historyLentFilter?: 'all' | 'outstanding' | 'settled';
  historyWalletId?: string;
  historyPocketId?: string;
  historyPaymentMethod?: string;
  historyDateFrom?: string;
  historyDateTo?: string;
  wallets?: Wallet[];
  pockets?: Pocket[];
  filterWallets?: Wallet[];
  filterPockets?: Pocket[];
  billingCycle?: BillingCycleConfig;
  availablePaymentMethods?: string[];
  outstandingLentCount?: number;
  outstandingLentTotal?: number;
  availableCategories: string[];
  availableExpenseCategories?: string[];
  availableIncomeCategories?: string[];
  availableMonths: string[];
  historyFlowStats: {
    income: number;
    expense: number;
    incomePct: number;
    expensePct: number;
    usdIncome?: number;
    usdExpense?: number;
  };
  onChangeSearch: (query: string) => void;
  onClearSearch: () => void;
  onChangeFilter: (filter: FilterType) => void;
  onChangeCategory: (category: string) => void;
  onChangeMonth: (month: string) => void;
  onChangeLentFilter?: (filter: 'all' | 'outstanding' | 'settled') => void;
  onChangeWalletId?: (walletId: string) => void;
  onChangePocketId?: (pocketId: string) => void;
  onChangePaymentMethod?: (method: string) => void;
  onChangeDateFrom?: (dateStr: string) => void;
  onChangeDateTo?: (dateStr: string) => void;
  onOpenMonthPicker: () => void;
  onResetAllFilters: () => void;
  onOpenManualModal?: () => void;
  onSelectTransaction: (tx: Transaction) => void;
  onDeleteTransactionsBatch?: (ids: string[], onDeleted?: () => void) => void | Promise<void>;
  onBatchRenameMerchant?: (
    ids: string[],
    newMerchantName: string,
    onRenamed?: () => void
  ) => Promise<boolean>;
  getCategoryIconName: (
    category: string,
    type?: Transaction['type'],
    context?: CategoryIconContext
  ) => string;
  getPocketName: (pocketId?: string) => string;
}

export const HistoryTab = React.memo<HistoryTabProps>(({
  transactions,
  allTransactions,
  activeCurrency,
  privacyMode,
  searchQuery,
  historyFilter,
  historyCategory,
  historyMonth,
  historyLentFilter = 'all',
  historyWalletId = 'all',
  historyPocketId = 'all',
  historyPaymentMethod = 'all',
  historyDateFrom = '',
  historyDateTo = '',
  wallets = [],
  pockets = [],
  filterWallets,
  filterPockets,
  billingCycle = DEFAULT_BILLING_CYCLE,
  availablePaymentMethods = [],
  outstandingLentCount = 0,
  outstandingLentTotal = 0,
  availableCategories,
  availableExpenseCategories = [],
  availableIncomeCategories = [],
  availableMonths,
  historyFlowStats,
  onChangeSearch,
  onClearSearch,
  onChangeFilter,
  onChangeCategory,
  onChangeMonth,
  onChangeLentFilter,
  onChangeWalletId,
  onChangePocketId,
  onChangePaymentMethod,
  onChangeDateFrom,
  onChangeDateTo,
  onOpenMonthPicker,
  onResetAllFilters,
  onOpenManualModal,
  onSelectTransaction,
  onDeleteTransactionsBatch,
  onBatchRenameMerchant,
  getCategoryIconName,
  getPocketName,
}) => {
  const insets = useSafeAreaInsets();
  const [filterModalVisible, setFilterModalVisible] = useState<boolean>(false);
  const [localSearch, setLocalSearch] = useState<string>(searchQuery);
  const [lastEmittedSearch, setLastEmittedSearch] = useState<string | null>(null);
  const [prevSearchQuery, setPrevSearchQuery] = useState<string>(searchQuery);

  // Sync the local (debounced) input only on external changes, never overwriting keys
  // typed right after our own debounced commit.
  if (searchQuery !== prevSearchQuery) {
    setPrevSearchQuery(searchQuery);
    if (searchQuery === lastEmittedSearch) {
      setLastEmittedSearch(null);
    } else {
      setLastEmittedSearch(null);
      setLocalSearch(searchQuery);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      if (localSearch !== searchQuery) {
        setLastEmittedSearch(localSearch);
        onChangeSearch(localSearch);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [localSearch, searchQuery, onChangeSearch]);

  // Multi-Select Batch Actions State
  const [isSelectionMode, setIsSelectionMode] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [renameModalVisible, setRenameModalVisible] = useState<boolean>(false);

  const walletById = useMemo(() => {
    const map = new Map<string, Wallet>();
    wallets.forEach((w) => map.set(w.id, w));
    return map;
  }, [wallets]);

  const sourceTxsForArchive = allTransactions ?? transactions;

  const txById = useMemo(() => {
    const map = new Map<string, Transaction>();
    for (let i = 0; i < sourceTxsForArchive.length; i++) {
      map.set(sourceTxsForArchive[i].id, sourceTxsForArchive[i]);
    }
    return map;
  }, [sourceTxsForArchive]);

  const archivedChildParentIds = useMemo(() => {
    const set = new Set<string>();
    for (let i = 0; i < sourceTxsForArchive.length; i++) {
      const t = sourceTxsForArchive[i];
      if (t.lentParentTxId && (t.deletedWalletName || t.deletedPocketName)) {
        set.add(t.lentParentTxId);
      }
    }
    return set;
  }, [sourceTxsForArchive]);

  const isTxArchived = useCallback(
    (tx: Transaction) => {
      if (
        tx.deletedWalletName ||
        tx.deletedPocketName ||
        tx.pairedDeletedWalletName ||
        tx.pairedDeletedPocketName
      ) {
        return true;
      }
      if (tx.transferPairId) {
        const paired = txById.get(tx.transferPairId);
        if (paired && (paired.deletedWalletName || paired.deletedPocketName)) {
          return true;
        }
      }
      if (tx.lentParentTxId) {
        const parent = txById.get(tx.lentParentTxId);
        if (parent && (parent.deletedWalletName || parent.deletedPocketName)) {
          return true;
        }
      }
      if (tx.isLent && archivedChildParentIds.has(tx.id)) {
        return true;
      }
      return false;
    },
    [txById, archivedChildParentIds]
  );

  const isTxTransfer = useCallback((tx: Transaction) => isTransferTransaction(tx), []);

  // Archived regular (non-transfer) transactions can be selected for Rename only (never deleted)
  const isTxMultiSelectable = useCallback(
    (tx: Transaction) => !isTxArchived(tx) || !isTxTransfer(tx),
    [isTxArchived, isTxTransfer]
  );

  const selectableIds = useMemo(
    () => transactions.filter((t) => isTxMultiSelectable(t)).map((t) => t.id),
    [transactions, isTxMultiSelectable]
  );
  const selectableCount = selectableIds.length;

  // Prune selectedIds whenever visible transactions change so hidden rows are never deleted
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const visibleSet = new Set(selectableIds);
    let hasStale = false;
    selectedIds.forEach((id) => {
      if (!visibleSet.has(id)) hasStale = true;
    });
    if (!hasStale) return;
    setSelectedIds((prev) => {
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visibleSet.has(id)) next.add(id);
      });
      return next;
    });
  }, [selectableIds, selectedIds]);

  const handleToggleSelectTransaction = useCallback((tx: Transaction) => {
    if (!isTxMultiSelectable(tx)) {
      onSelectTransaction(tx);
      return;
    }
    AppHaptics.selection();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(tx.id)) {
        next.delete(tx.id);
      } else {
        next.add(tx.id);
      }
      return next;
    });
  }, [isTxMultiSelectable, onSelectTransaction]);

  const handleLongPressTransaction = useCallback((tx: Transaction) => {
    if (!isTxMultiSelectable(tx)) {
      onSelectTransaction(tx);
      return;
    }
    AppHaptics.heavy();
    if (!isSelectionMode) {
      setIsSelectionMode(true);
      setSelectedIds(new Set([tx.id]));
    } else {
      handleToggleSelectTransaction(tx);
    }
  }, [isSelectionMode, handleToggleSelectTransaction, isTxMultiSelectable, onSelectTransaction]);

  const handleSelectAll = useCallback(() => {
    AppHaptics.selection();
    if (selectableIds.length > 0 && selectedIds.size === selectableIds.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(selectableIds));
    }
  }, [selectedIds.size, selectableIds]);

  const handleExitSelectionMode = useCallback(() => {
    AppHaptics.light();
    setIsSelectionMode(false);
    setSelectedIds(new Set());
  }, []);

  // Split selected rows into rename-eligible (non-transfer, including archived) vs delete-eligible (non-archived only)
  const {
    renamableSelectedIds,
    renamableExistingNames,
    skippedSelectedTransferCount,
    deletableSelectedIds,
  } = useMemo(() => {
    if (selectedIds.size === 0) {
      return {
        renamableSelectedIds: [] as string[],
        renamableExistingNames: [] as string[],
        skippedSelectedTransferCount: 0,
        deletableSelectedIds: [] as string[],
      };
    }
    const eligibleRenameIds: string[] = [];
    const eligibleDeleteIds: string[] = [];
    const names: string[] = [];
    let skippedTransfers = 0;
    for (const tx of transactions) {
      if (!selectedIds.has(tx.id)) continue;
      if (!isTxArchived(tx)) {
        eligibleDeleteIds.push(tx.id);
      }
      if (isTxTransfer(tx)) {
        skippedTransfers += 1;
      } else {
        eligibleRenameIds.push(tx.id);
        if (tx.merchantName) names.push(tx.merchantName);
      }
    }
    return {
      renamableSelectedIds: eligibleRenameIds,
      renamableExistingNames: names,
      skippedSelectedTransferCount: skippedTransfers,
      deletableSelectedIds: eligibleDeleteIds,
    };
  }, [transactions, selectedIds, isTxArchived, isTxTransfer]);

  const handleBatchDelete = useCallback(() => {
    if (deletableSelectedIds.length === 0 || !onDeleteTransactionsBatch) return;
    AppHaptics.heavy();
    onDeleteTransactionsBatch(deletableSelectedIds, handleExitSelectionMode);
  }, [deletableSelectedIds, onDeleteTransactionsBatch, handleExitSelectionMode]);

  const handleClearSearch = useCallback(() => {
    setLocalSearch('');
    setLastEmittedSearch('');
    onChangeSearch('');
    onClearSearch();
  }, [onChangeSearch, onClearSearch]);

  // Clear localSearch immediately alongside filter reset so a pending 250ms debounce can never re-apply it
  const handleResetAll = useCallback(() => {
    setLocalSearch('');
    setLastEmittedSearch('');
    onResetAllFilters();
  }, [onResetAllFilters]);

  const activeFilterCount =
    (historyFilter !== 'all' ? 1 : 0) +
    (historyCategory !== 'all' ? 1 : 0) +
    (historyMonth !== 'all' ? 1 : 0) +
    (historyLentFilter !== 'all' ? 1 : 0) +
    (historyWalletId !== 'all' ? 1 : 0) +
    (historyPocketId !== 'all' ? 1 : 0) +
    (historyPaymentMethod !== 'all' ? 1 : 0) +
    (historyDateFrom || historyDateTo ? 1 : 0);

  const isFilterActive = activeFilterCount > 0 || searchQuery.trim().length > 0;

  // Group transactions chronologically by period (respects Payday Cycle when configured)
  const monthGroups = useMemo(() => {
    const groups: {
      monthKey: string;
      monthTitle: string;
      rangeBadge: string;
      count: number;
      totalExpense: number;
      totalIncome: number;
      totalUsdExpense: number;
      totalUsdIncome: number;
      transactions: Transaction[];
    }[] = [];
    const map = new Map<string, (typeof groups)[0]>();

    for (const tx of transactions) {
      const resolvedKey = getPeriodKeyForTimestamp(tx.timestamp, billingCycle);
      const key = resolvedKey || 'Other';
      const rangeBadge = resolvedKey ? formatCycleRangeShort(resolvedKey, billingCycle) : '';
      const title = resolvedKey ? formatMonthYear(resolvedKey) : 'Other';

      if (!map.has(key)) {
        const g = {
          monthKey: key,
          monthTitle: title,
          rangeBadge,
          count: 0,
          totalExpense: 0,
          totalIncome: 0,
          totalUsdExpense: 0,
          totalUsdIncome: 0,
          transactions: [],
        };
        map.set(key, g);
        groups.push(g);
      }
      const group = map.get(key)!;
      group.transactions.push(tx);
      group.count += 1;
      // Only non-transfer rows contribute to cashflow totals
      if (!isTransferTransaction(tx)) {
        if (tx.currency === 'USD') {
          if (tx.type === 'expense') group.totalUsdExpense += tx.amount;
          if (tx.type === 'income') group.totalUsdIncome += tx.amount;
        } else {
          if (tx.type === 'expense') group.totalExpense += tx.amount;
          if (tx.type === 'income') group.totalIncome += tx.amount;
        }
      }
    }
    return groups;
  }, [transactions, billingCycle]);

  const sections = useMemo(() => {
    return monthGroups.map((g) => ({
      title: g.monthTitle,
      rangeBadge: g.rangeBadge,
      count: g.count,
      totalIncome: g.totalIncome,
      totalExpense: g.totalExpense,
      totalUsdIncome: g.totalUsdIncome,
      totalUsdExpense: g.totalUsdExpense,
      hasOnlyTransfers: g.transactions.every((tx) => isTransferTransaction(tx)),
      monthKey: g.monthKey,
      data: g.transactions,
    }));
  }, [monthGroups]);

  const hasIdrHistoryFlow =
    historyFlowStats.income > 0 || historyFlowStats.expense > 0;
  const hasUsdHistoryFlow =
    (historyFlowStats.usdIncome || 0) > 0 || (historyFlowStats.usdExpense || 0) > 0;
  const hasAnyHistoryFlow =
    historyFlowStats.income +
      historyFlowStats.expense +
      (historyFlowStats.usdIncome || 0) +
      (historyFlowStats.usdExpense || 0) >
    0;
  const isUsdPrimaryFlow = activeCurrency === 'USD';
  const primaryFlowCurrency: CurrencyType = isUsdPrimaryFlow ? 'USD' : 'IDR';
  const secondaryFlowCurrency: CurrencyType = isUsdPrimaryFlow ? 'IDR' : 'USD';
  const primaryFlowIn = isUsdPrimaryFlow
    ? historyFlowStats.usdIncome || 0
    : historyFlowStats.income;
  const primaryFlowOut = isUsdPrimaryFlow
    ? historyFlowStats.usdExpense || 0
    : historyFlowStats.expense;
  const secondaryFlowIn = isUsdPrimaryFlow
    ? historyFlowStats.income
    : historyFlowStats.usdIncome || 0;
  const secondaryFlowOut = isUsdPrimaryFlow
    ? historyFlowStats.expense
    : historyFlowStats.usdExpense || 0;
  const showSecondaryHistoryFlow = isUsdPrimaryFlow
    ? hasIdrHistoryFlow
    : hasUsdHistoryFlow;

  // Memoize as a React element (not a function component) so SectionList reconciles
  // the header in place instead of unmounting/remounting TextInput on each keystroke.
  const listHeader = useMemo(() => (
    <View>
      {/* Title */}
      <View style={styles.bannerHeader}>
        <Text style={styles.bannerTitle}>History</Text>
        <Text style={styles.bannerSubtitle}>
          {privacyMode
            ? 'Privacy mode active'
            : `${transactions.length} record${transactions.length === 1 ? '' : 's'}`}
        </Text>
      </View>

      {/* Cash Flow Summary Bar */}
      <View style={styles.flowSummaryCard}>
        <View style={styles.flowMetaRow}>
          <Text
            style={[styles.flowMetaText, styles.flowMetaLeft, { color: Palette.success }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            In: {formatCurrency(primaryFlowIn, primaryFlowCurrency, privacyMode)}
          </Text>
          <Text
            style={[styles.flowMetaText, styles.flowMetaRight, { color: Palette.error }]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            Out: {formatCurrency(primaryFlowOut, primaryFlowCurrency, privacyMode)}
          </Text>
        </View>
        {showSecondaryHistoryFlow ? (
          <View style={[styles.flowMetaRow, { marginTop: 5 }]}>
            <Text
              style={[styles.flowMetaText, styles.flowMetaLeft, { color: Palette.success, fontSize: 11 }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {secondaryFlowCurrency} In: {formatCurrency(secondaryFlowIn, secondaryFlowCurrency, privacyMode)}
            </Text>
            <Text
              style={[styles.flowMetaText, styles.flowMetaRight, { color: Palette.error, fontSize: 11 }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.78}
            >
              {secondaryFlowCurrency} Out: {formatCurrency(secondaryFlowOut, secondaryFlowCurrency, privacyMode)}
            </Text>
          </View>
        ) : null}
        <View style={styles.dualFlowTrack}>
          {!privacyMode && hasAnyHistoryFlow && (historyFlowStats.incomePct > 0 || historyFlowStats.expensePct > 0) ? (
            <>
              {historyFlowStats.incomePct > 0 ? (
                <View
                  style={[
                    styles.dualFlowSegment,
                    {
                      flex: Math.max(historyFlowStats.incomePct, 4),
                      backgroundColor: Palette.success,
                    },
                  ]}
                />
              ) : null}
              {historyFlowStats.expensePct > 0 ? (
                <View
                  style={[
                    styles.dualFlowSegment,
                    {
                      flex: Math.max(historyFlowStats.expensePct, 4),
                      backgroundColor: Palette.error,
                    },
                  ]}
                />
              ) : null}
            </>
          ) : (
            <View
              style={[
                styles.dualFlowSegment,
                {
                  flex: 1,
                  backgroundColor: Palette.hairline,
                },
              ]}
            />
          )}
        </View>
      </View>

      {/* Outstanding Lent Banner (if uncollected loans exist in active currency) */}
      {outstandingLentTotal > 0 && historyLentFilter !== 'outstanding' ? (
        <TouchableOpacity
          style={styles.lentBanner}
          onPress={() => {
            AppHaptics.light();
            onChangeLentFilter?.('outstanding');
          }}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={
            privacyMode
              ? 'Outstanding Lent: details hidden in privacy mode. Tap to filter.'
              : `Outstanding Lent: ${outstandingLentCount} unsettled ${activeCurrency} loans totaling ${formatCurrency(outstandingLentTotal, activeCurrency, false)}. Tap to filter.`
          }
        >
          <View style={styles.lentBannerLeft}>
            <View style={styles.lentBannerIconBox}>
              <HandCoins size={14} color={Palette.accentAmber} />
            </View>
            <Text style={styles.lentBannerTitle} numberOfLines={1}>
              Outstanding Lent
            </Text>
            {!privacyMode ? (
              <View style={styles.lentCountPill}>
                <Text style={styles.lentCountPillText}>{outstandingLentCount}</Text>
              </View>
            ) : null}
          </View>
          <View style={styles.lentBannerRight}>
            <Text
              style={styles.lentBannerAmount}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {formatCurrency(outstandingLentTotal, activeCurrency, privacyMode)}
            </Text>
            <ChevronRight size={15} color={Palette.mutedSoft} />
          </View>
        </TouchableOpacity>
      ) : null}

      {/* Search Bar & Filter Toggle Button */}
      <View style={styles.searchAndFilterRow}>
        <View style={styles.searchBar}>
          <Search size={16} color={Palette.muted} style={{ marginRight: 8 }} />
          <StableTextInput
            style={styles.searchInput}
            placeholder="Search merchant, notes..."
            placeholderTextColor={Palette.mutedSoft}
            value={localSearch}
            onChangeText={setLocalSearch}
            returnKeyType="search"
            onSubmitEditing={Keyboard.dismiss}
            accessibilityRole="search"
            accessibilityLabel="Search transactions"
          />
          {localSearch.length > 0 ? (
            <TouchableOpacity
              onPress={handleClearSearch}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Clear search"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <X size={16} color={Palette.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <TouchableOpacity
          style={[
            styles.filterToggleBtn,
            activeFilterCount > 0 && styles.filterToggleBtnActive,
            transactions.length === 0 && activeFilterCount === 0 && !searchQuery && { opacity: 0.45 },
          ]}
          onPress={() => {
            AppHaptics.light();
            setFilterModalVisible(true);
          }}
          disabled={transactions.length === 0 && activeFilterCount === 0 && !searchQuery}
          activeOpacity={0.7}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel="Filter transactions"
          accessibilityState={{
            selected: activeFilterCount > 0,
            disabled: transactions.length === 0 && activeFilterCount === 0 && !searchQuery,
          }}
        >
          <SlidersHorizontal
            size={16}
            color={activeFilterCount > 0 ? Palette.white : Palette.ink}
          />
          {activeFilterCount > 0 ? (
            <View style={styles.filterBadge}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          ) : null}
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.selectModeToggleBtn,
            isSelectionMode && styles.selectModeToggleBtnActive,
            !isSelectionMode && selectableCount === 0 && { opacity: 0.45 },
          ]}
          onPress={() => {
            AppHaptics.light();
            if (isSelectionMode) {
              handleExitSelectionMode();
            } else {
              setIsSelectionMode(true);
            }
          }}
          disabled={!isSelectionMode && selectableCount === 0}
          activeOpacity={0.7}
          hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel="Toggle multi-select mode"
          accessibilityState={{
            selected: isSelectionMode,
            disabled: !isSelectionMode && selectableCount === 0,
          }}
        >
          <CheckSquare
            size={16}
            color={isSelectionMode ? Palette.white : Palette.ink}
          />
        </TouchableOpacity>
      </View>

      {/* Multi-Select Control Bar */}
      {isSelectionMode ? (
        <View style={styles.selectionControlRow}>
          <TouchableOpacity
            style={styles.selectionControlBtn}
            onPress={handleExitSelectionMode}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Cancel multi-select"
          >
            <Text style={styles.selectionControlBtnText}>Cancel</Text>
          </TouchableOpacity>
          <Text style={styles.selectionCountText} numberOfLines={1}>
            {selectedIds.size} of {selectableCount} selected
          </Text>
          <TouchableOpacity
            style={styles.selectionControlBtn}
            onPress={handleSelectAll}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel={
              selectableCount > 0 && selectedIds.size === selectableCount
                ? 'Deselect all transactions'
                : 'Select all transactions'
            }
          >
            <Text style={styles.selectionControlBtnText}>
              {selectableCount > 0 && selectedIds.size === selectableCount ? 'Deselect All' : 'Select All'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Active Filter Tags (Minimal & Dismissible) */}
      {activeFilterCount > 0 ? (
        <View style={styles.activeFiltersRow}>
          {historyFilter !== 'all' ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangeFilter('all');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel="Remove transaction type filter"
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {historyFilter === 'expense' ? 'Expenses' : 'Income'}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          {historyMonth !== 'all' ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangeMonth('all');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel="Remove month filter"
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {formatMonthShort(historyMonth)}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          {historyCategory !== 'all' ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangeCategory('all');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel={`Remove category filter ${historyCategory}`}
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {historyCategory}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          {historyLentFilter !== 'all' ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangeLentFilter?.('all');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel="Remove lent status filter"
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {historyLentFilter === 'outstanding' ? 'Outstanding Lent' : 'Settled Lent'}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          {historyWalletId !== 'all' ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangeWalletId?.('all');
                onChangePocketId?.('all');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel="Remove account filter"
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {wallets.find((w) => w.id === historyWalletId)?.name || 'Account'}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          {historyPocketId !== 'all' ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangePocketId?.('all');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel="Remove pocket filter"
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {historyPocketId === '__main__'
                  ? 'Main Balance'
                  : pockets.find((p) => p.id === historyPocketId)?.name || 'Pocket'}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          {historyPaymentMethod !== 'all' ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangePaymentMethod?.('all');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel={`Remove payment method filter ${historyPaymentMethod}`}
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {historyPaymentMethod}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          {historyDateFrom || historyDateTo ? (
            <TouchableOpacity
              style={styles.activeTag}
              onPress={() => {
                AppHaptics.selection();
                onChangeDateFrom?.('');
                onChangeDateTo?.('');
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 5, bottom: 5, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel="Remove date range filter"
            >
              <Text style={styles.activeTagText} numberOfLines={1}>
                {historyDateFrom ? formatDate(historyDateFrom) : '…'} –{' '}
                {historyDateTo ? formatDate(historyDateTo) : '…'}
              </Text>
              <X size={11} color={Palette.primary} />
            </TouchableOpacity>
          ) : null}

          <TouchableOpacity
            style={styles.clearAllBtn}
            onPress={() => {
              AppHaptics.light();
              handleResetAll();
            }}
            activeOpacity={0.7}
            hitSlop={{ top: 5, bottom: 5, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel="Clear all filters"
          >
            <RotateCcw size={11} color={Palette.muted} />
            <Text style={styles.clearAllBtnText}>Clear</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  ), [
    transactions.length,
    selectableCount,
    searchQuery,
    historyFlowStats,
    primaryFlowCurrency,
    secondaryFlowCurrency,
    primaryFlowIn,
    primaryFlowOut,
    secondaryFlowIn,
    secondaryFlowOut,
    showSecondaryHistoryFlow,
    hasAnyHistoryFlow,
    privacyMode,
    outstandingLentTotal,
    outstandingLentCount,
    historyLentFilter,
    onChangeLentFilter,
    historyWalletId,
    onChangeWalletId,
    historyPocketId,
    onChangePocketId,
    historyPaymentMethod,
    onChangePaymentMethod,
    historyDateFrom,
    historyDateTo,
    onChangeDateFrom,
    onChangeDateTo,
    wallets,
    pockets,
    activeCurrency,
    localSearch,
    handleClearSearch,
    activeFilterCount,
    historyFilter,
    onChangeFilter,
    historyMonth,
    onChangeMonth,
    historyCategory,
    onChangeCategory,
    handleResetAll,
    isSelectionMode,
    selectedIds.size,
    handleExitSelectionMode,
    handleSelectAll,
  ]);

  // Two distinct empty states: filters/search hid everything vs. no records at all
  const emptyComponent = useMemo(() => {
    if (isFilterActive) {
      return (
        <View style={styles.emptyCard}>
          <Receipt size={32} color={Palette.mutedSoft} />
          <Text style={styles.emptyTitle}>No matching transactions</Text>
          <Text style={styles.emptyDesc}>Try adjusting search query or active filters.</Text>
          <TouchableOpacity
            style={styles.emptyResetBtn}
            onPress={handleResetAll}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Clear all filters"
          >
            <Text style={styles.emptyResetBtnText}>Clear All Filters</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.emptyCard}>
        <Receipt size={32} color={Palette.mutedSoft} />
        <Text style={styles.emptyTitle}>No transactions yet</Text>
        <Text style={styles.emptyDesc}>
          Record your first expense or income to build your history.
        </Text>
        {onOpenManualModal ? (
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
        ) : null}
      </View>
    );
  }, [isFilterActive, handleResetAll, onOpenManualModal]);

  const renderSectionHeader = useCallback(({ section }: { section: any }) => {
    const idrTotal = section.totalIncome + section.totalExpense;
    const usdTotal = section.totalUsdIncome + section.totalUsdExpense;
    const txCountLabel = privacyMode
      ? '•• transactions'
      : `${section.count} ${section.count === 1 ? 'transaction' : 'transactions'}`;
    const subLeftLabel = section.rangeBadge
      ? `${txCountLabel} · ${section.rangeBadge}`
      : txCountLabel;

    let primaryTotalLabel = '';
    let secondaryTotalLabel = '';
    if (section.hasOnlyTransfers) {
      primaryTotalLabel = 'Transfers';
    } else if (privacyMode) {
      primaryTotalLabel = '••••••';
    } else if (idrTotal > 0 && usdTotal > 0) {
      primaryTotalLabel = formatCurrency(idrTotal, 'IDR', false);
      secondaryTotalLabel = formatCurrency(usdTotal, 'USD', false);
    } else if (usdTotal > 0) {
      primaryTotalLabel = formatCurrency(usdTotal, 'USD', false);
    } else {
      primaryTotalLabel = formatCurrency(idrTotal, 'IDR', false);
    }

    return (
      <View style={styles.monthHeaderBlock}>
        <View style={styles.monthHeaderRow}>
          <Text style={styles.monthHeaderTitle} numberOfLines={1}>
            {section.title}
          </Text>
          <View style={styles.monthAmountsCol}>
            <Text
              style={styles.monthHeaderMeta}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {primaryTotalLabel}
            </Text>
          </View>
        </View>
        <View style={styles.monthSubRow}>
          <Text style={styles.monthSubMeta} numberOfLines={1}>
            {subLeftLabel}
          </Text>
          {secondaryTotalLabel ? (
            <Text style={styles.monthSubAmount} numberOfLines={1}>
              {secondaryTotalLabel}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }, [privacyMode]);

  const renderItem = useCallback(({ item }: { item: Transaction }) => {
    const w = item.walletId ? walletById.get(item.walletId) : undefined;
    return (
      <TransactionItemRow
        transaction={item}
        categoryIcon={getCategoryIconName(item.category, item.type, {
          merchantName: item.merchantName,
          notes: item.notes,
        })}
        walletName={w ? w.name?.trim() || w.type : undefined}
        walletType={w?.type}
        pocketName={getPocketName(item.pocketId)}
        privacyMode={privacyMode}
        selectionMode={isSelectionMode}
        isSelected={selectedIds.has(item.id)}
        onPress={isSelectionMode ? handleToggleSelectTransaction : onSelectTransaction}
        onLongPress={handleLongPressTransaction}
      />
    );
  }, [
    walletById,
    getCategoryIconName,
    getPocketName,
    privacyMode,
    isSelectionMode,
    selectedIds,
    handleToggleSelectTransaction,
    onSelectTransaction,
    handleLongPressTransaction,
  ]);

  return (
    <View style={styles.container}>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        renderSectionHeader={renderSectionHeader}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={emptyComponent}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingBottom:
              Math.max(insets.bottom, 16) +
              (isSelectionMode && selectedIds.size > 0 ? 168 : 96),
          },
        ]}
        showsVerticalScrollIndicator={false}
        stickySectionHeadersEnabled={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={15}
        maxToRenderPerBatch={20}
        windowSize={7}
      />

      {/* Floating Batch Action Bar — sits cleanly above BottomTabBar (70px height + 10px gap) */}
      {isSelectionMode && selectedIds.size > 0 ? (
        <View style={[styles.floatingBatchBar, { bottom: Math.max(insets.bottom, 16) + 80 }]}>
          <Text style={styles.floatingBatchText} numberOfLines={1}>
            {selectedIds.size} selected
          </Text>
          <View style={styles.floatingBatchActions}>
            {onBatchRenameMerchant && renamableSelectedIds.length > 0 ? (
              <TouchableOpacity
                style={styles.batchRenameBtn}
                onPress={() => {
                  AppHaptics.light();
                  setRenameModalVisible(true);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Rename ${renamableSelectedIds.length} selected transactions`}
              >
                <Pencil size={14} color={Palette.white} style={{ marginRight: 5 }} />
                <Text style={styles.batchActionBtnText}>Rename</Text>
              </TouchableOpacity>
            ) : null}
            {deletableSelectedIds.length > 0 ? (
              <TouchableOpacity
                style={styles.batchDeleteBtn}
                onPress={handleBatchDelete}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={`Delete ${deletableSelectedIds.length} selected transactions`}
              >
                <Trash2 size={14} color={Palette.white} style={{ marginRight: 5 }} />
                <Text style={styles.batchDeleteBtnText}>Delete ({deletableSelectedIds.length})</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Batch Rename Merchant Modal (regular income/expense only; skips internal transfers) */}
      <BatchRenameMerchantModal
        visible={renameModalVisible}
        eligibleCount={renamableSelectedIds.length}
        skippedTransferCount={skippedSelectedTransferCount}
        existingNames={renamableExistingNames}
        onConfirm={async (newName) => {
          if (!onBatchRenameMerchant || renamableSelectedIds.length === 0) return false;
          return onBatchRenameMerchant(renamableSelectedIds, newName, handleExitSelectionMode);
        }}
        onClose={() => setRenameModalVisible(false)}
      />

      {/* Filter Modal */}
      <HistoryFilterModal
        visible={filterModalVisible}
        filter={historyFilter}
        category={historyCategory}
        month={historyMonth}
        lentFilter={historyLentFilter}
        walletId={historyWalletId}
        pocketId={historyPocketId}
        paymentMethod={historyPaymentMethod}
        dateFrom={historyDateFrom}
        dateTo={historyDateTo}
        wallets={filterWallets ?? wallets}
        pockets={filterPockets ?? pockets}
        availablePaymentMethods={availablePaymentMethods}
        availableCategories={availableCategories}
        availableExpenseCategories={availableExpenseCategories}
        availableIncomeCategories={availableIncomeCategories}
        availableMonths={availableMonths}
        getCategoryIconName={getCategoryIconName}
        onChangeFilter={onChangeFilter}
        onChangeCategory={onChangeCategory}
        onChangeMonth={onChangeMonth}
        onChangeLentFilter={onChangeLentFilter}
        onChangeWalletId={onChangeWalletId}
        onChangePocketId={onChangePocketId}
        onChangePaymentMethod={onChangePaymentMethod}
        onChangeDateFrom={onChangeDateFrom}
        onChangeDateTo={onChangeDateTo}
        onReset={handleResetAll}
        onClose={() => setFilterModalVisible(false)}
      />
    </View>
  );
});

HistoryTab.displayName = 'HistoryTab';

const styles = StyleSheet.create({
  container: {
    flex: 1,
    width: '100%',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  bannerHeader: {
    marginBottom: 12,
  },
  bannerTitle: {
    ...Typography.editorialTitle,
    fontSize: 22,
    color: Palette.ink,
  },
  bannerSubtitle: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 2,
  },
  flowSummaryCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  lentBanner: {
    backgroundColor: Palette.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 48,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  lentBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  lentBannerIconBox: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: Palette.tintWarning,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  lentBannerTitle: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    flexShrink: 1,
  },
  lentCountPill: {
    backgroundColor: Palette.tintWarning,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    flexShrink: 0,
  },
  lentCountPillText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.accentAmber,
  },
  lentBannerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  lentBannerAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.accentAmber,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  flowMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    gap: 10,
  },
  flowMetaText: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '600',
  },
  flowMetaLeft: {
    flex: 1,
    minWidth: 0,
    textAlign: 'left',
  },
  flowMetaRight: {
    flex: 1,
    minWidth: 0,
    textAlign: 'right',
  },
  dualFlowTrack: {
    height: 5,
    borderRadius: 2.5,
    backgroundColor: Palette.surfaceSoft,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  dualFlowSegment: {
    height: '100%',
  },
  searchAndFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  searchInput: {
    flex: 1,
    ...Typography.body,
    fontSize: 14,
    color: Palette.ink,
    padding: 0,
  },
  filterToggleBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  filterToggleBtnActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Palette.error,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: Palette.white,
  },
  filterBadgeText: {
    ...Typography.caption,
    fontSize: 10,
    fontWeight: '700',
    color: Palette.white,
  },
  selectModeToggleBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectModeToggleBtnActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  selectionControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  selectionControlBtn: {
    minHeight: 34,
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  selectionControlBtnText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
  },
  selectionCountText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
    flexShrink: 1,
  },
  floatingBatchBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    backgroundColor: Palette.surfaceDarkElevated,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 999,
  },
  floatingBatchText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.onDark,
    flexShrink: 1,
    marginRight: 6,
  },
  floatingBatchActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  batchRenameBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    backgroundColor: Palette.primary,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  batchActionBtnText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.white,
  },
  batchDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 40,
    backgroundColor: Palette.error,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  batchDeleteBtnText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.white,
  },
  activeFiltersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
  },
  activeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: '100%',
    minHeight: 34,
    backgroundColor: Palette.tintExpense,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: Palette.tintExpenseBorder,
  },
  activeTagText: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.primary,
    flexShrink: 1,
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 34,
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  clearAllBtnText: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    fontWeight: '600',
  },
  monthHeaderBlock: {
    marginTop: 18,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  monthHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 16,
  },
  monthHeaderTitle: {
    ...Typography.subheading,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: Palette.ink,
    flexShrink: 1,
  },
  monthSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 3,
  },
  monthSubMeta: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.muted,
    flexShrink: 1,
  },
  monthSubAmount: {
    ...Typography.mono,
    fontSize: 12,
    lineHeight: 16,
    color: Palette.muted,
    fontWeight: '600',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  monthAmountsCol: {
    flexShrink: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  monthHeaderMeta: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 20,
    color: Palette.ink,
    fontWeight: '600',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  emptyCard: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginTop: 6,
  },
  emptyTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
    marginTop: 8,
  },
  emptyDesc: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 12,
  },
  emptyResetBtn: {
    backgroundColor: Palette.white,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  emptyResetBtnText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
  },
  emptyPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyPrimaryBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.white,
  },
});
