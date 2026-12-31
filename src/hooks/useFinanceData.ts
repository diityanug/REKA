import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Wallet,
  Pocket,
  InvestmentAsset,
  InvestmentSnapshot,
  Transaction,
  Category,
  AllocationPlan,
  RoutineBundle,
  CurrencyType,
  AccountType,
  TransactionType,
  CategoryBudgetsMap,
  BillingCycleConfig,
  CategoryIconContext,
  isReservedTransferCategory,
} from '../types';
import {
  getWallets,
  getPockets,
  getTransactions,
  getCategories,
  createWallet,
  updateWalletName,
  updateWalletsOrder,
  adjustWalletBalance,
  reconcileWalletBalance,
  ReconcileWalletBalanceOptions,
  deleteWallet,
  createPocket,
  updatePocketName,
  adjustPocketBalance,
  setPocketBalanceDirect,
  applyAllocationPlanToWallet,
  deletePocket,
  createCategory,
  updateCategory,
  deleteCategory,
  deleteTransaction,
  deleteTransactionsBatch,
  updateTransactionsMerchantBatch,
  updateTransactionImageUri,
  recordLentRepayment,
  RecordLentRepaymentParams,
  transferFunds,
  updateTransferFunds,
  UpdateTransferFundsParams,
  getMonthlyBudget,
  clearAndSetMonthlyBudget,
  getCategoryBudgets,
  setCategoryBudgets,
  getBillingCycleConfig,
  setBillingCycleConfig,
  getAllocationPlans,
  saveAllocationPlans,
  getDailyRoutines,
  saveDailyRoutines,
  getInvestmentAssets,
  getInvestmentSnapshots,
  saveInvestmentAsset,
  updateInvestmentAssetValue,
  syncFxInvestmentSnapshots,
  deleteInvestmentAsset,
  executeInvestmentTrade,
  createAndBuyInvestmentAsset,
  disburseDepositAsset,
  rolloverDepositAsset,
  SaveInvestmentAssetInput,
  DeleteInvestmentAssetOptions,
  ExecuteInvestmentTradeParams,
  ExecuteInvestmentTradeResult,
  CreateAndBuyInvestmentParams,
  CreateAndBuyInvestmentResult,
  DisburseDepositParams,
  DisburseDepositResult,
  RolloverDepositParams,
  RolloverDepositResult,
  runRoutineBundle,
  RunRoutineItemInput,
  exportAllData,
  exportTransactionsCSV,
  importAllData,
  wipeAllData,
  getPreRestoreSnapshotInfo,
  PreRestoreSnapshotInfo,
  restorePreRestoreSnapshot,
  setSetting,
  InsufficientFundsError,
} from '../services/database';
import { AppHaptics } from '../utils/haptics';
import { parseAmount, formatCurrency, roundCurrencyAmount } from '../utils/formatters';
import { evaluateMathExpression, hasMathOperator } from '../utils/calculator';
import { toUserFriendlyErrorMessage } from '../utils/errorHandling';
import { getUniqueEntityColor } from '../utils/colors';
import { sanitizeRoutineBundle } from '../utils/routines';
import { resolveContextualCategoryIcon } from '../utils/categoryIconMatch';
import { useCurrentDate } from './useCurrentDate';
import {
  DEFAULT_BILLING_CYCLE,
  getCurrentPeriodKey,
  getPeriodKeyForTimestamp,
  shiftPeriodKey,
} from '../utils/billingCycle';
import { getLiveExchangeRate, ExchangeRateResult } from '../services/currencyService';
import { DEFAULT_FX_RATES_TO_IDR } from '../constants/currencies';
import {
  getLockSettings,
  checkBiometricCapabilities,
  setLockEnabled,
  setBiometricsEnabled,
  clearAuthData,
  LockSettings,
  BiometricCapabilities,
} from '../services/authService';
import { generateAndShareStatementPdf } from '../services/statementPdfGenerator';
import { clearAutoBackupWipeGuardNotice } from '../services/autoBackupService';
import { classifyDepositTransaction } from '../utils/deposits';
import { clearSensitiveTempFiles } from '../utils/fileStorage';

interface UseFinanceDataProps {
  showAlert: (
    title: string,
    message?: string,
    buttons?: any[],
    type?: 'info' | 'warning' | 'error' | 'success' | 'confirm'
  ) => void;
  privacyMode?: boolean;
}

const SEMANTIC_CATEGORY_ICON_FALLBACKS: Record<string, string> = {
  // Shopping & Retail
  shopping: 'ShoppingCart',
  belanja: 'ShoppingCart',
  groceries: 'ShoppingCart',
  grocery: 'ShoppingCart',
  supermarket: 'ShoppingCart',
  minimarket: 'ShoppingCart',
  retail: 'ShoppingCart',
  mall: 'ShoppingCart',
  ecommerce: 'ShoppingCart',
  marketplace: 'ShoppingCart',
  toko: 'ShoppingCart',

  // Snacks & Camilan
  snacks: 'Cookie',
  snack: 'Cookie',
  camilan: 'Cookie',
  dessert: 'Cookie',
  bakery: 'Cookie',
  pastry: 'Cookie',
  roti: 'Cookie',
  kue: 'Cookie',

  // Coffee & Drinks
  coffee: 'Coffee',
  cafe: 'Coffee',
  kopi: 'Coffee',
  tea: 'Coffee',
  teh: 'Coffee',
  bar: 'Beer',

  // Food & Dining
  'food & dining': 'Utensils',
  'food & beverages': 'Utensils',
  'coffee & snacks': 'Coffee',
  food: 'Utensils',
  makanan: 'Utensils',
  beverages: 'Utensils',
  minuman: 'Utensils',
  dining: 'Utensils',
  restaurant: 'Utensils',
  resto: 'Utensils',
  lunch: 'Utensils',
  dinner: 'Utensils',
  breakfast: 'Utensils',
  sarapan: 'Utensils',

  // Utilities & Bills
  'bills & utilities': 'Zap',
  bills: 'Zap',
  utilities: 'Zap',
  tagihan: 'Zap',
  listrik: 'Zap',
  electricity: 'Zap',
  water: 'Droplet',
  air: 'Droplet',
  pdam: 'Droplet',

  // Subscriptions & Entertainment
  subscriptions: 'Film',
  subscription: 'Film',
  langganan: 'Film',
  entertainment: 'Film',
  streaming: 'Film',
  hiburan: 'Film',
  movie: 'Film',
  cinema: 'Film',
  bioskop: 'Film',
  netflix: 'Film',
  spotify: 'Music2',
  music: 'Music2',
  musik: 'Music2',
  game: 'Gamepad2',
  gaming: 'Gamepad2',

  // Transport & Travel
  'vehicle & fuel': 'Fuel',
  vehicle: 'Fuel',
  fuel: 'Fuel',
  bensin: 'Fuel',
  gas: 'Fuel',
  spbu: 'Fuel',
  pertamina: 'Fuel',
  shell: 'Fuel',
  parking: 'CircleParking',
  parkir: 'CircleParking',
  transport: 'Route',
  transportation: 'Route',
  commute: 'Route',
  ojol: 'mci:motorbike',
  gojek: 'mci:motorbike',
  motor: 'mci:motorbike',
  motorbike: 'mci:motorbike',
  grab: 'Car',
  taxi: 'Car',
  taksi: 'Car',
  car: 'Car',
  travel: 'Plane',
  flight: 'Plane',
  pesawat: 'Plane',
  train: 'mci:train',
  kereta: 'mci:train',
  krl: 'mci:train',
  mrt: 'mci:subway-variant',
  lrt: 'mci:tram',
  bus: 'Bus',
  transjakarta: 'mci:bus-side',

  // Housing & KPR
  'housing & kpr': 'mci:home-percent-outline',
  'housing / rent': 'mci:home-percent-outline',
  kpr: 'mci:home-percent-outline',
  housing: 'Home',
  rent: 'Home',
  sewa: 'Home',
  kost: 'Home',
  kontrakan: 'Home',

  // Personal, Family, Charity & Insurance
  personal: 'mci:account-heart-outline',
  family: 'mci:human-male-female-child',
  keluarga: 'mci:human-male-female-child',
  'charity & gifts': 'mci:hand-heart-outline',
  charity: 'mci:hand-heart-outline',
  zakat: 'mci:mosque-outline',
  sedekah: 'mci:hand-heart-outline',
  'insurance & tax': 'mci:scale-balance',
  'freelance / business': 'Briefcase',
  freelance: 'Briefcase',
  business: 'Briefcase',

  // Health
  'health & medical': 'HeartPulse',
  health: 'HeartPulse',
  medical: 'HeartPulse',
  kesehatan: 'HeartPulse',
  pharmacy: 'Pill',
  apotek: 'Pill',
  doctor: 'Stethoscope',
  dokter: 'Stethoscope',
  rumahsakit: 'HeartPulse',
  hospital: 'HeartPulse',

  // Fitness
  'fitness & gym': 'Dumbbell',
  fitness: 'Dumbbell',
  gym: 'Dumbbell',
  olahraga: 'Dumbbell',
  sports: 'Dumbbell',

  // Income
  salary: 'DollarSign',
  gaji: 'DollarSign',
  wage: 'DollarSign',
  income: 'DollarSign',
  pendapatan: 'DollarSign',
  allowance: 'HandCoins',
  uangsaku: 'HandCoins',
  investments: 'TrendingUp',
  investment: 'TrendingUp',
  investasi: 'TrendingUp',
  interest: 'Percent',
  bunga: 'Percent',
  bonus: 'Award',
  gift: 'Gift',
  hadiah: 'Gift',

  // Others
  transfer: 'ArrowLeftRight',
  others: 'CircleEllipsis',
  lainnya: 'CircleEllipsis',
  general: 'Tag',
  umum: 'Tag',
};

export function useFinanceData({ showAlert, privacyMode = false }: UseFinanceDataProps) {
  const [wallets, setWallets] = useState<Wallet[]>([]);
  const [pockets, setPockets] = useState<Pocket[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [allocationPlansMap, setAllocationPlansMap] = useState<Record<CurrencyType, AllocationPlan[]>>({
    IDR: [],
    USD: [],
  });
  const [dailyRoutines, setDailyRoutines] = useState<RoutineBundle[]>([]);
  const [investmentAssets, setInvestmentAssets] = useState<InvestmentAsset[]>([]);
  const [investmentSnapshots, setInvestmentSnapshots] = useState<InvestmentSnapshot[]>([]);
  const [monthlyBudgetsMap, setMonthlyBudgetsMap] = useState<Record<CurrencyType, number>>({
    IDR: 0,
    USD: 0,
  });
  const [categoryBudgetsMap, setCategoryBudgetsMap] = useState<
    Record<CurrencyType, CategoryBudgetsMap>
  >({
    IDR: {},
    USD: {},
  });
  const [billingCycle, setBillingCycle] = useState<BillingCycleConfig>(DEFAULT_BILLING_CYCLE);
  const [loading, setLoading] = useState<boolean>(true);
  const [initialAppReady, setInitialAppReady] = useState<boolean>(false);
  const [activeCurrency] = useState<CurrencyType>('IDR');

  // Unified Period State across Overview & Analytics (respects Payday Cycle & live date rollover)
  const { todayStr } = useCurrentDate();
  const currentPeriodKey = useMemo(() => {
    const parts = todayStr.split('-');
    const nowDate =
      parts.length === 3
        ? new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10))
        : new Date();
    return getCurrentPeriodKey(billingCycle, nowDate);
  }, [todayStr, billingCycle]);

  const [selectedMonth, setSelectedMonth] = useState<string>(() => currentPeriodKey);
  const selectedMonthRef = useRef<string>(selectedMonth);
  const prevPeriodKeyRef = useRef<string>(currentPeriodKey);

  const allocationPlansMapRef = useRef<Record<CurrencyType, AllocationPlan[]>>(allocationPlansMap);
  const allocationQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const enqueueAllocationOp = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = allocationQueueRef.current.then(task, task);
    allocationQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  const dailyRoutinesRef = useRef<RoutineBundle[]>(dailyRoutines);
  const routineQueueRef = useRef<Promise<unknown>>(Promise.resolve());
  const enqueueRoutineOp = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = routineQueueRef.current.then(task, task);
    routineQueueRef.current = next.catch(() => {});
    return next;
  }, []);

  useEffect(() => {
    selectedMonthRef.current = selectedMonth;
  }, [selectedMonth]);

  useEffect(() => {
    allocationPlansMapRef.current = allocationPlansMap;
  }, [allocationPlansMap]);

  useEffect(() => {
    dailyRoutinesRef.current = dailyRoutines;
  }, [dailyRoutines]);

  useEffect(() => {
    if (prevPeriodKeyRef.current !== currentPeriodKey) {
      const prevKey = prevPeriodKeyRef.current;
      prevPeriodKeyRef.current = currentPeriodKey;
      setSelectedMonth((curr) => (curr === prevKey ? currentPeriodKey : curr));
    }
  }, [currentPeriodKey]);

  // Budgets always belong to exactly one period (never "all")
  const budgetMonthKey = useMemo(
    () => (selectedMonth === 'all' ? currentPeriodKey : selectedMonth),
    [selectedMonth, currentPeriodKey]
  );

  // Live exchange rate & status info for cross-currency transfers, US investments & FX holdings
  const [exchangeRate, setExchangeRate] = useState<number>(16000);
  const [exchangeRateInfo, setExchangeRateInfo] = useState<ExchangeRateResult>({
    rate: 16000,
    ratesToIdr: { ...DEFAULT_FX_RATES_TO_IDR },
    lastUpdated: '',
    isLive: false,
    fromCache: true,
  });
  const fxRatesToIdr = exchangeRateInfo.ratesToIdr;

  // App Lock & Biometrics security settings
  const [lockSettingsLoaded, setLockSettingsLoaded] = useState<boolean>(false);
  const [lockSettings, setLockSettings] = useState<LockSettings>({
    isLockEnabled: false,
    isBiometricsEnabled: true,
    hasPin: false,
  });
  const [biometricCaps, setBiometricCaps] = useState<BiometricCapabilities>({
    hasHardware: false,
    isEnrolled: false,
    biometricType: 'None',
  });

  // Unified allocation plans across both IDR and USD
  const allocationPlans = useMemo(() => {
    const idr = (allocationPlansMap.IDR || []).map((p) => ({
      ...p,
      currency: (p.currency || 'IDR') as CurrencyType,
    }));
    const usd = (allocationPlansMap.USD || []).map((p) => ({
      ...p,
      currency: (p.currency || 'USD') as CurrencyType,
    }));
    return [...idr, ...usd];
  }, [allocationPlansMap]);

  const categoryBudgets = useMemo(() => {
    return categoryBudgetsMap[activeCurrency] || {};
  }, [categoryBudgetsMap, activeCurrency]);

  const monthlyBudget = useMemo(() => {
    const catValues = Object.values(categoryBudgets);
    if (catValues.length > 0) {
      const sum = roundCurrencyAmount(
        catValues.reduce((acc, v) => acc + (Number(v) || 0), 0),
        activeCurrency
      );
      if (sum > 0) return sum;
    }
    return roundCurrencyAmount(monthlyBudgetsMap[activeCurrency] || 0, activeCurrency);
  }, [categoryBudgets, monthlyBudgetsMap, activeCurrency]);

  const loadSeqRef = useRef<number>(0);

  // Load database state (pre-populating both currencies for instant switching)
  const loadData = useCallback(async () => {
    const reqSeq = ++loadSeqRef.current;
    // Load app lock settings FIRST in an isolated try/catch so a SQLite or network error
    // can never skip or delay the startup lock gate.
    try {
      const [fetchedLockSettings, fetchedBioCaps] = await Promise.all([
        getLockSettings(),
        checkBiometricCapabilities(),
      ]);
      if (reqSeq !== loadSeqRef.current) return;
      setLockSettings(fetchedLockSettings);
      setBiometricCaps(fetchedBioCaps);
    } catch {
      // Keep safe defaults if SecureStore is unavailable
    } finally {
      if (reqSeq === loadSeqRef.current) {
        setLockSettingsLoaded(true);
      }
    }

    try {
      const cycleCfg = await getBillingCycleConfig();
      if (reqSeq !== loadSeqRef.current) return;
      setBillingCycle(cycleCfg);
      const currentSelectedMonth = selectedMonthRef.current;
      const activeBudgetPeriod =
        currentSelectedMonth === 'all' ? getCurrentPeriodKey(cycleCfg) : currentSelectedMonth;

      const [
        wList,
        pList,
        txList,
        catList,
        idrBudget,
        usdBudget,
        idrCatBudgets,
        usdCatBudgets,
        idrPlans,
        usdPlans,
        fetchedRoutines,
        fetchedInvestments,
        fetchedSnapshots,
      ] = await Promise.all([
        getWallets(),
        getPockets(),
        getTransactions(),
        getCategories(),
        getMonthlyBudget('IDR', activeBudgetPeriod),
        getMonthlyBudget('USD', activeBudgetPeriod),
        getCategoryBudgets('IDR', activeBudgetPeriod),
        getCategoryBudgets('USD', activeBudgetPeriod),
        getAllocationPlans('IDR'),
        getAllocationPlans('USD'),
        getDailyRoutines(),
        getInvestmentAssets(),
        getInvestmentSnapshots(),
      ]);
      if (reqSeq !== loadSeqRef.current) return;
      setWallets(wList);
      setPockets(pList);
      setTransactions(txList);
      setCategories(catList);
      setMonthlyBudgetsMap({ IDR: idrBudget, USD: usdBudget });
      setCategoryBudgetsMap({ IDR: idrCatBudgets, USD: usdCatBudgets });
      const nextPlansMap = { IDR: idrPlans, USD: usdPlans };
      const cleanRoutines = fetchedRoutines
        .map((r, idx) => sanitizeRoutineBundle(r, idx))
        .filter((r): r is RoutineBundle => r !== null);
      allocationPlansMapRef.current = nextPlansMap;
      dailyRoutinesRef.current = cleanRoutines;
      setAllocationPlansMap(nextPlansMap);
      setDailyRoutines(cleanRoutines);
      setInvestmentAssets(fetchedInvestments);
      setInvestmentSnapshots(fetchedSnapshots);

      // Load cached exchange rate first for instant render, then refresh in background
      const rateResult = await getLiveExchangeRate(false);
      if (reqSeq === loadSeqRef.current && rateResult.rate > 0) {
        setExchangeRate(rateResult.rate);
        setExchangeRateInfo(rateResult);
        if (rateResult.isLive && fetchedInvestments.some((a) => a.type === 'fx')) {
          try {
            const synced = await syncFxInvestmentSnapshots(rateResult.ratesToIdr);
            if (synced && reqSeq === loadSeqRef.current) {
              const refreshedSnaps = await getInvestmentSnapshots();
              if (reqSeq === loadSeqRef.current) {
                setInvestmentSnapshots(refreshedSnaps);
              }
            }
          } catch {
            // Non-blocking: live rate UI stays intact even if snapshot write skips
          }
        }
      }
    } catch (err: any) {
      if (reqSeq === loadSeqRef.current) {
        showAlert('Storage Notice', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
      }
    } finally {
      if (reqSeq === loadSeqRef.current) {
        setLoading(false);
        setInitialAppReady(true);
      }
    }
  }, [showAlert]);

  const isInitialMount = useRef(true);
  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      loadData();
      return;
    }
    // Period changed: reload budgets (both global & per-category) for IDR & USD with stale-response guard
    let cancelled = false;
    Promise.all([
      getMonthlyBudget('IDR', budgetMonthKey),
      getMonthlyBudget('USD', budgetMonthKey),
      getCategoryBudgets('IDR', budgetMonthKey),
      getCategoryBudgets('USD', budgetMonthKey),
    ])
      .then(([idrB, usdB, idrCatB, usdCatB]) => {
        if (cancelled) return;
        setMonthlyBudgetsMap({ IDR: idrB, USD: usdB });
        setCategoryBudgetsMap({ IDR: idrCatB, USD: usdCatB });
      })
      .catch((err) => {
        if (!cancelled && __DEV__) {
          console.warn('Failed to update month budgets:', err);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [budgetMonthKey, loadData]);

  // Outstanding lent money summary (unsettled or partial receivables unified in IDR)
  const outstandingLentSummary = useMemo(() => {
    const safeRate = Number.isFinite(exchangeRate) && exchangeRate > 0 ? exchangeRate : 16000;
    const lentTxs = transactions.filter(
      (tx) =>
        tx.isLent &&
        tx.type === 'expense' &&
        tx.lentStatus !== 'settled'
    );
    const rawOutstanding = lentTxs.reduce((acc, tx) => {
      const repaid = tx.lentRepaidAmount || 0;
      const remaining = Math.max(0, tx.amount - repaid);
      const txRate = tx.exchangeRate && tx.exchangeRate > 0 ? tx.exchangeRate : safeRate;
      return acc + (tx.currency === 'USD' ? remaining * txRate : remaining);
    }, 0);
    const totalOutstanding = roundCurrencyAmount(rawOutstanding, 'IDR');
    return {
      count: lentTxs.length,
      totalOutstanding,
      transactions: lentTxs,
    };
  }, [transactions, exchangeRate]);

  // Funds in an account that have not been assigned to a pocket yet
  const getUnallocated = useCallback(
    (walletId: string): number => {
      const wallet = wallets.find((w) => w.id === walletId);
      if (!wallet) return 0;
      const allocated = pockets
        .filter((p) => p.walletId === walletId)
        .reduce((acc, p) => acc + p.balance, 0);
      return roundCurrencyAmount(Math.max(wallet.balance - allocated, 0), wallet.currency);
    },
    [wallets, pockets]
  );

  // Helpers
  const getPocketName = useCallback(
    (pocketId?: string): string => {
      if (!pocketId) return '';
      const found = pockets.find((p) => p.id === pocketId);
      return found ? found.name : '';
    },
    [pockets]
  );

  const getCategoryIconName = useCallback(
    (
      catName: string,
      type?: TransactionType,
      context?: CategoryIconContext
    ): string => {
      const lower = (catName || '').toLowerCase().trim();
      if (lower === 'transfer') return 'ArrowLeftRight';
      if (lower === 'others') return 'CircleEllipsis';

      // Contextual smart icon (e.g. KRL/MRT/Gojek/Parkir inside Transport)
      const contextualIcon = resolveContextualCategoryIcon(catName, type, context);
      if (contextualIcon) return contextualIcon;

      // 1. Exact match in user's category list with matching type (respects user-chosen icons on custom categories)
      if (type) {
        const foundWithType = categories.find(
          (c) => c.name.toLowerCase() === lower && c.type === type
        );
        if (foundWithType) {
          if (foundWithType.isDefault && foundWithType.name.toLowerCase() === 'shopping' && (foundWithType.icon === 'ShoppingBag' || foundWithType.icon === 'Gift')) {
            return 'ShoppingCart';
          }
          if (foundWithType.isDefault && (foundWithType.name.toLowerCase() === 'snacks' || foundWithType.name.toLowerCase() === 'snack') && foundWithType.icon === 'Coffee') {
            return 'Cookie';
          }
          return foundWithType.icon;
        }
      }

      // 2. Exact match in user's category list
      const found = categories.find((c) => c.name.toLowerCase() === lower);
      if (found) {
        if (found.isDefault && found.name.toLowerCase() === 'shopping' && (found.icon === 'ShoppingBag' || found.icon === 'Gift')) {
          return 'ShoppingCart';
        }
        if (found.isDefault && (found.name.toLowerCase() === 'snacks' || found.name.toLowerCase() === 'snack') && found.icon === 'Coffee') {
          return 'Cookie';
        }
        return found.icon;
      }

      // 3. Semantic fallback mapping (for legacy/deleted categories not in user's category table)
      if (lower === 'shopping' || lower === 'belanja') return 'ShoppingCart';
      if (lower === 'snacks' || lower === 'snack' || lower === 'camilan') return 'Cookie';
      if (SEMANTIC_CATEGORY_ICON_FALLBACKS[lower]) {
        return SEMANTIC_CATEGORY_ICON_FALLBACKS[lower];
      }

      // 5. Partial keyword matching
      if (lower.includes('shop') || lower.includes('belanja') || lower.includes('store') || lower.includes('market')) {
        return 'ShoppingCart';
      }
      if (lower.includes('snack') || lower.includes('camilan') || lower.includes('kue') || lower.includes('roti') || lower.includes('cookie') || lower.includes('biscuit')) {
        return 'Cookie';
      }
      if (lower.includes('kopi') || lower.includes('coffee') || lower.includes('cafe')) {
        return 'Coffee';
      }
      if (lower.includes('makan') || lower.includes('food') || lower.includes('resto') || lower.includes('dining')) {
        return 'Utensils';
      }

      return 'CircleEllipsis';
    },
    [categories]
  );

  // Available filter options extracted dynamically from real transactions (across both currencies & respecting payday cycle)
  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((tx) => {
      const key = getPeriodKeyForTimestamp(tx.timestamp, billingCycle);
      if (key) {
        set.add(key);
      }
    });
    return Array.from(set).sort().reverse();
  }, [transactions, billingCycle]);

  const availableExpenseCategories = useMemo(() => {
    const set = new Set<string>();
    transactions
      .filter(
        (tx) =>
          tx.type === 'expense' &&
          !tx.transferPairId &&
          !isReservedTransferCategory(tx.category)
      )
      .forEach((tx) => {
        const cat = (tx.category || '').trim();
        if (cat) set.add(cat);
      });
    return Array.from(set).sort();
  }, [transactions]);

  const availableIncomeCategories = useMemo(() => {
    const set = new Set<string>();
    transactions
      .filter(
        (tx) =>
          tx.type === 'income' &&
          !tx.transferPairId &&
          !isReservedTransferCategory(tx.category)
      )
      .forEach((tx) => {
        const cat = (tx.category || '').trim();
        if (cat) set.add(cat);
      });
    return Array.from(set).sort();
  }, [transactions]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>([
      ...availableExpenseCategories,
      ...availableIncomeCategories,
    ]);
    const hasTransfers = transactions.some(
      (tx) => isReservedTransferCategory(tx.category) || Boolean(tx.transferPairId)
    );
    if (hasTransfers) {
      set.add('Transfer');
    }
    return Array.from(set).sort();
  }, [availableExpenseCategories, availableIncomeCategories, transactions]);

  // CRUD & Actions
  const handleSaveExchangeRate = useCallback(async (rate: number) => {
    if (!Number.isFinite(rate) || rate <= 5000 || rate >= 100000) return;
    const roundedRate = Math.round(rate);
    setExchangeRate(roundedRate);
    setExchangeRateInfo((prev) => ({
      rate: roundedRate,
      ratesToIdr: { ...prev.ratesToIdr, USD: roundedRate },
      lastUpdated: '',
      isLive: false,
      fromCache: true,
    }));
    try {
      await setSetting('usd_idr_rate', String(roundedRate));
      // Clear cached live timestamp so manual overrides are never misreported as live API rates
      await setSetting('usd_idr_rate_updated_at', '');
    } catch {
      // rate persistence is a convenience, never block a transfer on it
    }
  }, []);

  const handleCreateAccount = useCallback(
    async (params: {
      name: string;
      type: AccountType;
      balance: string;
      currency: CurrencyType;
      accountNumber: string;
      cardSkin?: string;
    }): Promise<string> => {
      const trimmedName = params.name.trim();
      if (!trimmedName) {
        showAlert('Missing Account Name', 'Please enter a name for your account.', undefined, 'warning');
        throw new Error('Missing account name');
      }
      const rawBal = (params.balance || '').trim();
      if (rawBal) {
        if (hasMathOperator(rawBal) && !Number.isFinite(evaluateMathExpression(rawBal, params.currency))) {
          showAlert('Invalid Balance', 'Please check the starting balance formula (e.g. division by zero).', undefined, 'warning');
          throw new Error('Invalid starting balance expression');
        }
        const parsedBalCheck = parseAmount(rawBal, params.currency);
        if (!Number.isFinite(parsedBalCheck) || parsedBalCheck < 0) {
          showAlert('Invalid Balance', 'Starting balance cannot be negative.', undefined, 'warning');
          throw new Error('Starting balance cannot be negative');
        }
      }
      const parsedBal = parseAmount(rawBal, params.currency);
      const initialBal = Number.isFinite(parsedBal) ? parsedBal : 0;

      const usedColors = [...wallets.map((w) => w.color), ...pockets.map((p) => p.color)];
      const assignedColor = getUniqueEntityColor(usedColors);

      try {
        const createdId = await createWallet({
          name: trimmedName,
          type: params.type,
          balance: initialBal,
          currency: params.currency,
          color: assignedColor,
          accountNumber: params.accountNumber.trim(),
          cardSkin: (params.cardSkin || '').trim(),
        });
        await loadData();
        AppHaptics.success();
        return createdId;
      } catch (err: any) {
        showAlert('Error', err.message || 'Failed to create account.', undefined, 'error');
        throw err;
      }
    },
    [wallets, pockets, showAlert, loadData]
  );

  const handleRenameWallet = useCallback(
    async (
      walletId: string,
      newName: string,
      newType?: AccountType | string,
      newAccountNumber?: string,
      newCardSkin?: string
    ): Promise<boolean> => {
      try {
        await updateWalletName(walletId, newName, newType, newAccountNumber, newCardSkin);
        AppHaptics.success();
        await loadData();
        return true;
      } catch (err: any) {
        showAlert('Error', err?.message || 'Could not update account.', undefined, 'error');
        return false;
      }
    },
    [showAlert, loadData]
  );

  const handleAdjustWalletBalance = useCallback(
    async (walletId: string, newBalance: number): Promise<boolean> => {
      try {
        await adjustWalletBalance(walletId, newBalance);
        AppHaptics.success();
        await loadData();
        return true;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          const targetWallet = wallets.find((w) => w.id === walletId);
          const availLabel = formatCurrency(
            err.available,
            targetWallet?.currency || activeCurrency,
            privacyMode
          );
          showAlert(
            'Balance Too Low',
            `${err.message} Allocated: ${availLabel}`,
            undefined,
            'warning'
          );
        } else {
          showAlert('Error', err?.message || 'Could not adjust account balance.', undefined, 'error');
        }
        return false;
      }
    },
    [wallets, activeCurrency, privacyMode, showAlert, loadData]
  );

  const handleReconcileWalletBalance = useCallback(
    async (
      walletId: string,
      targetBalance: number,
      mode: 'main' | 'total',
      options?: ReconcileWalletBalanceOptions
    ): Promise<boolean> => {
      try {
        await reconcileWalletBalance(walletId, targetBalance, mode, options);
        AppHaptics.success();
        await loadData();
        return true;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          const targetWallet = wallets.find((w) => w.id === walletId);
          const availLabel = formatCurrency(
            err.available,
            targetWallet?.currency || activeCurrency,
            privacyMode
          );
          showAlert(
            'Balance Too Low',
            `${err.message} Allocated: ${availLabel}`,
            undefined,
            'warning'
          );
        } else {
          showAlert('Error', err?.message || 'Could not adjust account balance.', undefined, 'error');
        }
        return false;
      }
    },
    [wallets, activeCurrency, privacyMode, showAlert, loadData]
  );

  const handleDeleteAccount = useCallback(
    (wallet: Wallet, onDeleted?: () => void) => {
      if (wallets.length <= 1) {
        showAlert(
          'Cannot Delete Account',
          'This is your only account. Create another account first so the app always has somewhere to record transactions.',
          undefined,
          'warning'
        );
        return;
      }

      if (Math.abs(wallet.balance) > 0.005) {
        showAlert(
          'Cannot Delete Account',
          `"${wallet.name}" still has a balance of ${formatCurrency(wallet.balance, wallet.currency, privacyMode)}. Please transfer or clear all funds until the balance is 0 before deleting this account.`,
          undefined,
          'warning'
        );
        return;
      }

      const activePocketsWithBalance = pockets.filter(
        (p) => p.walletId === wallet.id && Math.abs(p.balance) > 0.005
      );
      if (activePocketsWithBalance.length > 0) {
        showAlert(
          'Cannot Delete Account',
          `"${wallet.name}" still has pockets holding allocated funds. Please release all pocket funds first.`,
          undefined,
          'warning'
        );
        return;
      }

      const unsettledLoans = transactions.filter(
        (t) => t.walletId === wallet.id && t.isLent && t.lentStatus !== 'settled'
      );
      if (unsettledLoans.length > 0) {
        showAlert(
          'Cannot Delete Account',
          `"${wallet.name}" still has ${unsettledLoans.length} unsettled loan or debt record${unsettledLoans.length === 1 ? '' : 's'}. Please settle them completely before deleting this account.`,
          undefined,
          'warning'
        );
        return;
      }

      const txCount = transactions.filter((t) => t.walletId === wallet.id).length;

      showAlert(
        'Delete Account',
        txCount > 0
          ? `Remove "${wallet.name}"? Its ${txCount} historical transaction${txCount === 1 ? '' : 's'} will be preserved in History as "${wallet.name} (Deleted Acc)" and locked as read-only.`
          : `Remove "${wallet.name}" from this device? This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteWallet(wallet.id);
                if (onDeleted) onDeleted();
                await loadData();
                AppHaptics.light();
              } catch (err: any) {
                showAlert('Error', err.message || 'Could not delete account.', undefined, 'error');
              }
            },
          },
        ],
        'confirm'
      );
    },
    [wallets, pockets, transactions, showAlert, loadData, privacyMode]
  );

  const handleUpdateWalletsOrder = useCallback(
    async (orderedIds: string[]) => {
      try {
        setWallets((prev) => {
          const idMap = new Map(prev.map((w) => [w.id, w]));
          return orderedIds.map((id) => idMap.get(id)).filter((w): w is Wallet => !!w);
        });
        await updateWalletsOrder(orderedIds);
      } catch (err: any) {
        showAlert('Error', err.message || 'Failed to update account order.', undefined, 'error');
        await loadData();
      }
    },
    [showAlert, loadData]
  );

  const handleCreatePocket = useCallback(
    async (params: {
      walletId: string;
      name: string;
      balance: string;
      target: string;
      icon: string;
    }): Promise<string> => {
      const trimmedName = params.name.trim();
      if (!trimmedName) {
        showAlert('Missing Pocket Name', 'Please enter a name for your pocket.', undefined, 'warning');
        throw new Error('Missing pocket name');
      }
      if (!params.walletId) {
        showAlert('Account Required', 'Please select a main account.', undefined, 'warning');
        throw new Error('Account required');
      }

      const parentWallet = wallets.find((w) => w.id === params.walletId);
      const pCurrency = parentWallet ? parentWallet.currency : activeCurrency;
      const rawBal = (params.balance || '').trim();
      const rawTarget = (params.target || '').trim();
      if (rawBal) {
        if (hasMathOperator(rawBal) && !Number.isFinite(evaluateMathExpression(rawBal, pCurrency))) {
          showAlert('Invalid Starting Balance', 'Please check the starting balance formula.', undefined, 'warning');
          throw new Error('Invalid pocket starting balance expression');
        }
        const checkBal = parseAmount(rawBal, pCurrency);
        if (!Number.isFinite(checkBal) || checkBal < 0) {
          showAlert('Invalid Starting Balance', 'Starting balance cannot be negative.', undefined, 'warning');
          throw new Error('Pocket starting balance cannot be negative');
        }
      }
      if (rawTarget) {
        if (hasMathOperator(rawTarget) && !Number.isFinite(evaluateMathExpression(rawTarget, pCurrency))) {
          showAlert('Invalid Target Goal', 'Please check the target goal formula.', undefined, 'warning');
          throw new Error('Invalid pocket target expression');
        }
        const checkTarget = parseAmount(rawTarget, pCurrency);
        if (!Number.isFinite(checkTarget) || checkTarget < 0) {
          showAlert('Invalid Target Goal', 'Target goal cannot be negative.', undefined, 'warning');
          throw new Error('Pocket target cannot be negative');
        }
      }
      const parsedBal = parseAmount(rawBal, pCurrency);
      const parsedTarget = parseAmount(rawTarget, pCurrency);
      const initialBal = Number.isFinite(parsedBal) ? parsedBal : 0;
      const targetAmt = Number.isFinite(parsedTarget) ? parsedTarget : 0;

      const unallocated = getUnallocated(params.walletId);
      if (initialBal > unallocated + 0.005) {
        showAlert(
          'Not Enough Funds',
          `Only ${formatCurrency(unallocated, pCurrency, privacyMode)} is available in this account. Your starting balance cannot exceed that amount.`,
          undefined,
          'warning'
        );
        throw new Error('Starting balance exceeds available funds');
      }

      const usedColors = [...wallets.map((w) => w.color), ...pockets.map((p) => p.color)];
      const assignedColor = getUniqueEntityColor(usedColors);

      try {
        const createdId = await createPocket({
          walletId: params.walletId,
          name: trimmedName,
          balance: initialBal,
          targetAmount: targetAmt,
          icon: params.icon,
          color: assignedColor,
        });
        await loadData();
        AppHaptics.success();
        return createdId;
      } catch (err: any) {
        showAlert('Error', err.message || 'Failed to create pocket.', undefined, 'error');
        throw err;
      }
    },
    [wallets, pockets, activeCurrency, getUnallocated, showAlert, loadData, privacyMode]
  );

  const handleRenamePocket = useCallback(
    async (
      pocketId: string,
      newName: string,
      newIcon?: string,
      newTargetAmount?: number
    ): Promise<boolean> => {
      try {
        await updatePocketName(pocketId, newName, newIcon, newTargetAmount);
        AppHaptics.success();
        await loadData();
        return true;
      } catch (err: any) {
        showAlert('Error', err?.message || 'Could not update pocket.', undefined, 'error');
        return false;
      }
    },
    [showAlert, loadData]
  );

  const handleAdjustPocket = useCallback(
    async (
      targetPocket: Pocket,
      mode: 'allocate' | 'release',
      amountStr: string
    ): Promise<boolean> => {
      const parentWallet = wallets.find((w) => w.id === targetPocket.walletId);
      const pCurrency = parentWallet ? parentWallet.currency : activeCurrency;
      const amt = parseAmount(amountStr, pCurrency);
      if (isNaN(amt) || amt <= 0) {
        showAlert('Invalid Amount', 'Please enter a valid amount.', undefined, 'warning');
        return false;
      }

      if (mode === 'allocate') {
        const unallocated = getUnallocated(targetPocket.walletId);
        if (amt > unallocated + 0.005) {
          showAlert(
            'Not Enough Funds',
            `Only ${formatCurrency(unallocated, pCurrency, privacyMode)} is available to allocate from this account.`,
            undefined,
            'warning'
          );
          return false;
        }
      } else if (amt > targetPocket.balance + 0.005) {
        showAlert(
          'Not Enough Funds',
          `You can release at most ${formatCurrency(targetPocket.balance, pCurrency, privacyMode)} from this pocket.`,
          undefined,
          'warning'
        );
        return false;
      }

      try {
        const delta = mode === 'allocate' ? amt : -amt;
        await adjustPocketBalance(targetPocket.id, delta);
        await loadData();
        AppHaptics.success();
        return true;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          showAlert(
            'Not Enough Funds',
            `Only ${formatCurrency(err.available, pCurrency, privacyMode)} is available for this action.`,
            undefined,
            'warning'
          );
        } else {
          showAlert('Error', err.message || 'Could not update pocket balance.', undefined, 'error');
        }
        return false;
      }
    },
    [wallets, activeCurrency, getUnallocated, showAlert, loadData, privacyMode]
  );

  const handleDirectAdjustPocketBalance = useCallback(
    async (
      pocket: Pocket,
      newBalance: number
    ): Promise<boolean> => {
      try {
        await setPocketBalanceDirect(pocket.id, newBalance);
        await loadData();
        AppHaptics.success();
        return true;
      } catch (err: any) {
        showAlert('Notice', toUserFriendlyErrorMessage(err), undefined, 'error');
        return false;
      }
    },
    [showAlert, loadData]
  );

  const handleDeletePocket = useCallback(
    (pocket: Pocket) => {
      const parentWallet = wallets.find((w) => w.id === pocket.walletId);
      const pCurrency = parentWallet ? parentWallet.currency : activeCurrency;

      if (Math.abs(pocket.balance) > 0.005) {
        showAlert(
          'Cannot Delete Pocket',
          `"${pocket.name}" still has a balance of ${formatCurrency(pocket.balance, pCurrency, privacyMode)}. Please release or move all funds to the main account until the pocket balance is 0 before deleting it.`,
          undefined,
          'warning'
        );
        return;
      }

      const unsettledPocketLoans = transactions.filter(
        (t) => t.pocketId === pocket.id && t.isLent && t.lentStatus !== 'settled'
      );
      if (unsettledPocketLoans.length > 0) {
        showAlert(
          'Cannot Delete Pocket',
          `"${pocket.name}" still has ${unsettledPocketLoans.length} unsettled loan or debt record${unsettledPocketLoans.length === 1 ? '' : 's'}. Please settle them completely before deleting this pocket.`,
          undefined,
          'warning'
        );
        return;
      }

      const txCount = transactions.filter((t) => t.pocketId === pocket.id).length;

      showAlert(
        'Delete Pocket',
        txCount > 0
          ? `Remove "${pocket.name}"? Its ${txCount} historical transaction${txCount === 1 ? '' : 's'} will be preserved in History as "${pocket.name} (Deleted Pocket)" and locked as read-only.`
          : `Remove "${pocket.name}" from this account?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                await deletePocket(pocket.id);
                await loadData();
                AppHaptics.light();
              } catch (err: any) {
                showAlert('Error', err.message || 'Could not delete pocket.', undefined, 'error');
              }
            },
          },
        ],
        'confirm'
      );
    },
    [wallets, activeCurrency, transactions, showAlert, loadData, privacyMode]
  );

  const handleApplyAllocationPlan = useCallback(
    async (
      walletId: string,
      distributions: { pocketId: string; amount: number }[]
    ): Promise<boolean> => {
      try {
        AppHaptics.heavy();
        await applyAllocationPlanToWallet(walletId, distributions);
        await loadData();
        AppHaptics.success();
        showAlert(
          'Allocation Applied',
          'Funds have been distributed to the selected pockets successfully.',
          undefined,
          'success'
        );
        return true;
      } catch (err: any) {
        showAlert('Allocation Error', err.message || 'Failed to distribute funds to pockets.', undefined, 'error');
        return false;
      }
    },
    [showAlert, loadData]
  );

  const handleCreateCategory = useCallback(
    async (params: {
      name: string;
      type: TransactionType;
      icon: string;
    }): Promise<boolean> => {
      const trimmed = params.name.trim();
      if (!trimmed) {
        showAlert('Missing Name', 'Please enter a category name.', undefined, 'warning');
        return false;
      }
      try {
        await createCategory({
          name: trimmed,
          type: params.type,
          icon: params.icon,
          color: params.type === 'expense' ? '#CC785C' : '#5DB8A6',
        });
        await loadData();
        AppHaptics.success();
        return true;
      } catch (err: any) {
        showAlert('Error', err.message || 'Failed to create category.', undefined, 'error');
        return false;
      }
    },
    [showAlert, loadData]
  );

  const handleUpdateCategory = useCallback(
    async (params: {
      id: string;
      icon: string;
      name?: string;
    }): Promise<boolean> => {
      try {
        await updateCategory(params);
        await loadData();
        AppHaptics.success();
        return true;
      } catch (err: any) {
        showAlert('Error', err.message || 'Failed to update category.', undefined, 'error');
        return false;
      }
    },
    [showAlert, loadData]
  );

  const handleDeleteCategory = useCallback(
    (id: string, name: string) => {
      showAlert('Delete Category', `Remove "${name}" from your categories?`, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteCategory(id);
              await loadData();
              AppHaptics.light();
            } catch (err: any) {
              showAlert('Cannot Delete', err.message, undefined, 'error');
            }
          },
        },
      ], 'confirm');
    },
    [showAlert, loadData]
  );

  const handleExecuteTransfer = useCallback(
    async (
      fromWalletId: string,
      toWalletId: string,
      amount: number,
      notes: string,
      targetAmount?: number,
      exchangeRate?: number,
      fromPocketId?: string,
      toPocketId?: string
    ) => {
      try {
        await transferFunds({
          fromWalletId,
          toWalletId,
          fromPocketId,
          toPocketId,
          amount,
          targetAmount,
          exchangeRate,
          currency: activeCurrency,
          notes,
        });
        if (exchangeRate && exchangeRate > 0) {
          await handleSaveExchangeRate(exchangeRate);
        }
        await loadData();
        AppHaptics.success();
      } catch (err: any) {
        throw err;
      }
    },
    [activeCurrency, handleSaveExchangeRate, loadData]
  );

  const handleUpdateTransfer = useCallback(
    async (params: UpdateTransferFundsParams) => {
      try {
        await updateTransferFunds(params);
        if (params.exchangeRate && params.exchangeRate > 0) {
          await handleSaveExchangeRate(params.exchangeRate);
        }
        await loadData();
        AppHaptics.success();
      } catch (err: any) {
        throw err;
      }
    },
    [handleSaveExchangeRate, loadData]
  );

  const handleDeleteTransaction = useCallback(
    (tx: Transaction, onDeleted?: () => void) => {
      const depositTx = classifyDepositTransaction(tx);
      const isInvestmentTrade = Boolean(tx.investmentAssetId);
      const isTransfer =
        !isInvestmentTrade &&
        (isReservedTransferCategory(tx.category) ||
          tx.paymentMethod === 'Transfer' ||
          Boolean(tx.transferPairId));

      const alertTitle = depositTx
        ? 'Delete Deposit Entry'
        : isInvestmentTrade
          ? 'Delete Investment Entry'
          : isTransfer
            ? 'Delete Transfer'
            : 'Delete Transaction';
      const alertMessage = depositTx
        ? `Delete "${tx.merchantName}"? Your wallet balance will be reverted, and any active deposit terms in Portfolio will NOT automatically roll back.`
        : isInvestmentTrade
          ? `Delete "${tx.merchantName}"? Your wallet balance will be reverted, but the investment asset's cost basis, quantity, and current value will NOT automatically roll back.`
          : isTransfer
            ? `Delete this transfer record? The amount will be reversed for both source and destination accounts.`
            : `Delete transaction from "${tx.merchantName}"? The amount will be reverted to your balance.`;

      showAlert(
        alertTitle,
        alertMessage,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                await deleteTransaction(tx.id);
                if (onDeleted) onDeleted();
                await loadData();
                AppHaptics.light();
              } catch (err: any) {
                showAlert('Error', err.message || 'Could not delete transaction.', undefined, 'error');
              }
            },
          },
        ],
        isInvestmentTrade ? 'warning' : 'confirm'
      );
    },
    [showAlert, loadData]
  );

  const handleDeleteTransactionsBatch = useCallback(
    (ids: string[], onDeleted?: () => void) => {
      if (!ids || ids.length === 0) return;
      const idSet = new Set(ids);
      const selectedLinked = transactions.filter(
        (tx) => idSet.has(tx.id) && Boolean(tx.investmentAssetId)
      );
      const hasDepositEntry = selectedLinked.some((tx) => Boolean(classifyDepositTransaction(tx)));
      const hasInvestmentTrade = selectedLinked.some((tx) => !classifyDepositTransaction(tx));
      const batchMessage =
        hasDepositEntry && hasInvestmentTrade
          ? 'Account balances will be restored. Linked investment and deposit entries will NOT automatically roll back their Portfolio positions.'
          : hasDepositEntry
            ? 'Account balances will be restored. Selected deposit entries will NOT automatically roll back active deposit terms in Portfolio.'
            : hasInvestmentTrade
              ? 'Account balances will be restored. Some selected entries are investment trades — their asset cost basis, quantity, and value will NOT automatically roll back.'
              : 'This will restore all corresponding account balances and cannot be undone.';
      showAlert(
        `Delete ${ids.length} Transaction${ids.length > 1 ? 's' : ''}?`,
        batchMessage,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: async () => {
              try {
                const { deletedCount, skippedCount } = await deleteTransactionsBatch(ids);
                if (deletedCount === 0 && skippedCount > 0) {
                  showAlert(
                    'Cannot Delete Archived Link',
                    'Selected transaction(s) are linked to archived records on a deleted account and cannot be deleted.',
                    undefined,
                    'warning'
                  );
                  return;
                }
                await loadData();
                if (onDeleted) onDeleted();
                AppHaptics.success();
                if (skippedCount > 0) {
                  showAlert(
                    'Partially Deleted',
                    `${skippedCount} transaction${skippedCount === 1 ? ' was' : 's were'} skipped because ${skippedCount === 1 ? 'it is' : 'they are'} linked to an archived account.`,
                    undefined,
                    'info'
                  );
                }
              } catch (err: any) {
                showAlert('Error', err.message || 'Failed to delete selected transactions.', undefined, 'error');
              }
            },
          },
        ],
        hasInvestmentTrade ? 'warning' : 'confirm'
      );
    },
    [showAlert, loadData, transactions]
  );

  const handleBatchRenameMerchant = useCallback(
    async (
      ids: string[],
      newMerchantName: string,
      onRenamed?: () => void
    ): Promise<boolean> => {
      const trimmed = newMerchantName.trim();
      if (!ids || ids.length === 0 || !trimmed) return false;
      try {
        const updated = await updateTransactionsMerchantBatch(ids, trimmed);
        if (updated === 0) {
          showAlert(
            'No Eligible Transactions',
            'Only regular income and expense transactions can be renamed.',
            undefined,
            'info'
          );
          return false;
        }
        await loadData();
        AppHaptics.success();
        if (onRenamed) onRenamed();
        return true;
      } catch (err: any) {
        showAlert(
          'Error',
          err?.message || 'Failed to rename selected transactions.',
          undefined,
          'error'
        );
        return false;
      }
    },
    [showAlert, loadData]
  );

  const handleRecordLentRepayment = useCallback(
    async (params: RecordLentRepaymentParams): Promise<string> => {
      try {
        const repaymentTxId = await recordLentRepayment(params);
        await loadData();
        AppHaptics.success();
        return repaymentTxId;
      } catch (err: any) {
        showAlert('Repayment Notice', toUserFriendlyErrorMessage(err, 'general'), undefined, 'error');
        throw err;
      }
    },
    [showAlert, loadData]
  );

  const handleSaveCategoryBudgets = useCallback(
    async (nextBudgets: CategoryBudgetsMap): Promise<boolean> => {
      try {
        AppHaptics.heavy();
        const { categoryBudgets: saved, totalBudget } = await setCategoryBudgets(
          nextBudgets,
          activeCurrency,
          budgetMonthKey
        );
        setCategoryBudgetsMap((prev) => ({ ...prev, [activeCurrency]: saved }));
        setMonthlyBudgetsMap((prev) => ({ ...prev, [activeCurrency]: totalBudget }));
        AppHaptics.success();
        return true;
      } catch (err: any) {
        showAlert('Error', err.message || 'Failed to save category budgets.', undefined, 'error');
        return false;
      }
    },
    [activeCurrency, budgetMonthKey, showAlert]
  );

  const handleCopyPrevMonthBudgets = useCallback(async (): Promise<CategoryBudgetsMap> => {
    const prevKey = shiftPeriodKey(budgetMonthKey, -1);
    return await getCategoryBudgets(activeCurrency, prevKey);
  }, [activeCurrency, budgetMonthKey]);

  const handleRemoveBudget = useCallback(async (): Promise<boolean> => {
    try {
      AppHaptics.light();
      await clearAndSetMonthlyBudget(0, activeCurrency, budgetMonthKey);
      setCategoryBudgetsMap((prev) => ({ ...prev, [activeCurrency]: {} }));
      setMonthlyBudgetsMap((prev) => ({ ...prev, [activeCurrency]: 0 }));
      return true;
    } catch (err: any) {
      showAlert('Error', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
      return false;
    }
  }, [activeCurrency, budgetMonthKey, showAlert]);

  const handleSaveBillingCycle = useCallback(
    async (nextConfig: BillingCycleConfig) => {
      try {
        AppHaptics.selection();
        const saved = await setBillingCycleConfig(nextConfig);
        setBillingCycle(saved);
        AppHaptics.success();
      } catch (err: any) {
        showAlert('Error', err?.message || 'Failed to save billing cycle settings.', undefined, 'error');
      }
    },
    [showAlert]
  );

  const handleUpdateTransactionImage = useCallback(
    async (txId: string, imageUri: string) => {
      try {
        await updateTransactionImageUri(txId, imageUri);
        await loadData();
        AppHaptics.light();
      } catch (err: any) {
        showAlert('Error', err?.message || 'Failed to update receipt photo.', undefined, 'error');
      }
    },
    [loadData, showAlert]
  );

  const handleRefreshExchangeRate = useCallback(async (force = true): Promise<ExchangeRateResult | null> => {
    try {
      AppHaptics.selection();
      const result = await getLiveExchangeRate(force);
      if (result.rate > 0) {
        setExchangeRate(result.rate);
        setExchangeRateInfo(result);
        if (result.isLive) {
          try {
            const synced = await syncFxInvestmentSnapshots(result.ratesToIdr);
            if (synced) {
              const refreshedSnaps = await getInvestmentSnapshots();
              setInvestmentSnapshots(refreshedSnaps);
            }
          } catch {
            // Non-blocking snapshot sync
          }
        }
        if (result.isLive && !result.fromCache) {
          AppHaptics.success();
        }
      }
      return result;
    } catch {
      return null;
    }
  }, []);

  const checkPreRestoreSnapshot = useCallback(async (): Promise<PreRestoreSnapshotInfo> => {
    try {
      return await getPreRestoreSnapshotInfo();
    } catch {
      return { available: false, reason: 'restore' };
    }
  }, []);

  const handleUndoRestore = useCallback(async () => {
    await restorePreRestoreSnapshot();
    await clearAutoBackupWipeGuardNotice();
    await loadData();
  }, [loadData]);

  const handleSaveAllocationPlan = useCallback(
    async (plan: AllocationPlan): Promise<boolean> => {
      return enqueueAllocationOp(async () => {
        try {
          AppHaptics.heavy();
          const currentMap = allocationPlansMapRef.current;
          const targetCurrency: CurrencyType = plan.currency || 'IDR';
          const otherCurrency: CurrencyType = targetCurrency === 'IDR' ? 'USD' : 'IDR';

          const currPlans = currentMap[targetCurrency] || [];
          const existsInTarget = currPlans.some((p) => p.id === plan.id);
          const updatedTarget = existsInTarget
            ? currPlans.map((p) => (p.id === plan.id ? plan : p))
            : [...currPlans, plan];

          const otherPlans = currentMap[otherCurrency] || [];
          const existsInOther = otherPlans.some((p) => p.id === plan.id);
          const updatedOther = existsInOther
            ? otherPlans.filter((p) => p.id !== plan.id)
            : otherPlans;

          await saveAllocationPlans(updatedTarget, targetCurrency);
          if (existsInOther) {
            await saveAllocationPlans(updatedOther, otherCurrency);
          }

          const nextMap = {
            [targetCurrency]: updatedTarget,
            [otherCurrency]: updatedOther,
          } as Record<CurrencyType, AllocationPlan[]>;
          allocationPlansMapRef.current = nextMap;
          setAllocationPlansMap(nextMap);
          AppHaptics.success();
          return true;
        } catch (err: any) {
          showAlert('Error', err?.message || 'Failed to save allocation plan.', undefined, 'error');
          return false;
        }
      });
    },
    [enqueueAllocationOp, showAlert]
  );

  const handleDeleteAllocationPlan = useCallback(
    async (planId: string): Promise<boolean> => {
      return enqueueAllocationOp(async () => {
        try {
          AppHaptics.light();
          const currentMap = allocationPlansMapRef.current;
          const idrPlans = currentMap.IDR || [];
          const usdPlans = currentMap.USD || [];
          const inIdr = idrPlans.some((p) => p.id === planId);
          const inUsd = usdPlans.some((p) => p.id === planId);

          const nextIdr = inIdr ? idrPlans.filter((p) => p.id !== planId) : idrPlans;
          const nextUsd = inUsd ? usdPlans.filter((p) => p.id !== planId) : usdPlans;

          if (inIdr) await saveAllocationPlans(nextIdr, 'IDR');
          if (inUsd) await saveAllocationPlans(nextUsd, 'USD');

          const nextMap = { IDR: nextIdr, USD: nextUsd };
          allocationPlansMapRef.current = nextMap;
          setAllocationPlansMap(nextMap);
          return true;
        } catch (err: any) {
          showAlert('Error', err?.message || 'Failed to delete allocation plan.', undefined, 'error');
          return false;
        }
      });
    },
    [enqueueAllocationOp, showAlert]
  );

  const handleDuplicateAllocationPlan = useCallback(
    async (plan: AllocationPlan): Promise<AllocationPlan | null> => {
      return enqueueAllocationOp(async () => {
        try {
          AppHaptics.heavy();
          const currentMap = allocationPlansMapRef.current;
          const targetCurrency: CurrencyType = plan.currency || 'IDR';
          const currPlans = currentMap[targetCurrency] || [];
          const newPlanId = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

          let newTitle = `${plan.title} (Copy)`;
          let copyIndex = 1;
          while (currPlans.some((p) => p.title.toLowerCase() === newTitle.toLowerCase())) {
            copyIndex += 1;
            newTitle = `${plan.title} (Copy ${copyIndex})`;
          }

          const duplicatedPlan: AllocationPlan = {
            id: newPlanId,
            title: newTitle,
            currency: targetCurrency,
            items: (plan.items || []).map((it) => ({
              id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
              label: it.label,
              amount: it.amount,
            })),
          };

          const updatedPlans = [...currPlans, duplicatedPlan];
          await saveAllocationPlans(updatedPlans, targetCurrency);
          const nextMap = {
            ...currentMap,
            [targetCurrency]: updatedPlans,
          };
          allocationPlansMapRef.current = nextMap;
          setAllocationPlansMap(nextMap);
          AppHaptics.success();
          showAlert(
            'Plan Duplicated',
            `Created "${newTitle}" with ${duplicatedPlan.items.length} items.`,
            undefined,
            'success'
          );
          return duplicatedPlan;
        } catch (err: any) {
          showAlert('Error', err?.message || 'Failed to duplicate allocation plan.', undefined, 'error');
          return null;
        }
      });
    },
    [enqueueAllocationOp, showAlert]
  );

  const handleSaveRoutine = useCallback(
    async (routine: RoutineBundle): Promise<boolean> => {
      return enqueueRoutineOp(async () => {
        try {
          const currentRoutines = dailyRoutinesRef.current;
          const clean = sanitizeRoutineBundle(routine, currentRoutines.length);
          if (!clean) {
            showAlert('Invalid Routine', 'Please add a name and at least one valid item.', undefined, 'warning');
            return false;
          }
          const exists = currentRoutines.some((r) => r.id === clean.id);
          const nextList = exists
            ? currentRoutines.map((r) => (r.id === clean.id ? clean : r))
            : [clean, ...currentRoutines];
          await saveDailyRoutines(nextList);
          dailyRoutinesRef.current = nextList;
          setDailyRoutines(nextList);
          AppHaptics.success();
          return true;
        } catch (err: any) {
          showAlert('Error', toUserFriendlyErrorMessage(err), undefined, 'error');
          return false;
        }
      });
    },
    [enqueueRoutineOp, showAlert]
  );

  const handleDeleteRoutine = useCallback(
    async (routineId: string): Promise<boolean> => {
      return enqueueRoutineOp(async () => {
        try {
          const currentRoutines = dailyRoutinesRef.current;
          const nextList = currentRoutines.filter((r) => r.id !== routineId);
          await saveDailyRoutines(nextList);
          dailyRoutinesRef.current = nextList;
          setDailyRoutines(nextList);
          AppHaptics.light();
          return true;
        } catch (err: any) {
          showAlert('Error', toUserFriendlyErrorMessage(err), undefined, 'error');
          return false;
        }
      });
    },
    [enqueueRoutineOp, showAlert]
  );

  const handleRunRoutine = useCallback(
    async (
      routineId: string,
      targetDateStr: string,
      selectedItems: RunRoutineItemInput[]
    ): Promise<boolean> => {
      return enqueueRoutineOp(async () => {
        try {
          await runRoutineBundle(routineId, targetDateStr, selectedItems);
          await loadData();
          AppHaptics.success();
          return true;
        } catch (err: any) {
          showAlert('Could Not Record Routine', toUserFriendlyErrorMessage(err), undefined, 'error');
          return false;
        }
      });
    },
    [enqueueRoutineOp, loadData, showAlert]
  );

  const handleExportBackup = useCallback(async () => {
    return await exportAllData();
  }, []);

  const handleExportCSV = useCallback(async () => {
    return await exportTransactionsCSV();
  }, []);

  const handleImportBackup = useCallback(
    async (jsonString: string) => {
      await importAllData(jsonString);
      await loadData();
    },
    [loadData]
  );

  const handleWipeAllData = useCallback(async () => {
    // Run sequentially so DB wipe completes before auth/SQLite hint cleanup
    await wipeAllData();
    await clearAuthData();
    await clearSensitiveTempFiles();
    await loadData();
  }, [loadData]);

  const handleReloadLockSettings = useCallback(async () => {
    try {
      const [s, caps] = await Promise.all([
        getLockSettings(),
        checkBiometricCapabilities(),
      ]);
      setLockSettings(s);
      setBiometricCaps(caps);
    } catch {
      // safe fallback
    }
  }, []);

  const handleToggleAppLock = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      try {
        await setLockEnabled(enabled);
        await handleReloadLockSettings();
        return true;
      } catch (err: any) {
        showAlert('Security Notice', err?.message || 'Could not update App Lock setting.', undefined, 'error');
        return false;
      }
    },
    [handleReloadLockSettings, showAlert]
  );

  const handleToggleBiometrics = useCallback(
    async (enabled: boolean): Promise<boolean> => {
      try {
        await setBiometricsEnabled(enabled);
        await handleReloadLockSettings();
        return true;
      } catch (err: any) {
        showAlert('Security Notice', err?.message || 'Could not update biometric setting.', undefined, 'error');
        return false;
      }
    },
    [handleReloadLockSettings, showAlert]
  );

  const handleSaveInvestmentAsset = useCallback(
    async (input: SaveInvestmentAssetInput): Promise<boolean> => {
      try {
        await saveInvestmentAsset(input);
        await loadData();
        AppHaptics.success();
        return true;
      } catch (err: any) {
        const noticeTitle =
          input.type === 'deposit'
            ? 'Deposit Notice'
            : input.type === 'fx'
              ? 'Currency Notice'
              : 'Investment Notice';
        showAlert(noticeTitle, toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
        return false;
      }
    },
    [loadData, showAlert]
  );

  const handleUpdateInvestmentValue = useCallback(
    async (assetId: string, newCurrentValue: number): Promise<boolean> => {
      try {
        await updateInvestmentAssetValue(assetId, newCurrentValue);
        await loadData();
        AppHaptics.success();
        return true;
      } catch (err: any) {
        showAlert(
          'Investment Notice',
          toUserFriendlyErrorMessage(err, 'database'),
          undefined,
          'error'
        );
        return false;
      }
    },
    [loadData, showAlert]
  );

  const handleDeleteInvestmentAsset = useCallback(
    async (id: string, options?: DeleteInvestmentAssetOptions): Promise<boolean> => {
      const targetAsset = investmentAssets.find((item) => item.id === id);
      const noticeTitle =
        targetAsset?.type === 'deposit'
          ? 'Deposit Notice'
          : targetAsset?.type === 'fx'
            ? 'Currency Notice'
            : 'Investment Notice';
      try {
        await deleteInvestmentAsset(id, options);
        await loadData();
        AppHaptics.success();
        return true;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          showAlert('Cannot Revert Balance', err.message, undefined, 'warning');
        } else {
          showAlert(
            noticeTitle,
            toUserFriendlyErrorMessage(err, 'database'),
            undefined,
            'error'
          );
        }
        return false;
      }
    },
    [investmentAssets, loadData, showAlert]
  );

  const handleExecuteInvestmentTrade = useCallback(
    async (params: ExecuteInvestmentTradeParams): Promise<ExecuteInvestmentTradeResult | null> => {
      try {
        const result = await executeInvestmentTrade(params);
        await loadData();
        AppHaptics.success();
        return result;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          const w = wallets.find((item) => item.id === params.walletId);
          const curr = w?.currency || activeCurrency;
          showAlert(
            'Not Enough Funds',
            `Only ${formatCurrency(err.available, curr, privacyMode)} is available in this account.`,
            undefined,
            'warning'
          );
        } else {
          showAlert('Trade Notice', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
        }
        return null;
      }
    },
    [loadData, showAlert, wallets, activeCurrency, privacyMode]
  );

  const handleCreateAndBuyInvestment = useCallback(
    async (params: CreateAndBuyInvestmentParams): Promise<CreateAndBuyInvestmentResult | null> => {
      try {
        const result = await createAndBuyInvestmentAsset(params);
        await loadData();
        AppHaptics.success();
        return result;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          const w = wallets.find((item) => item.id === params.walletId);
          const curr = w?.currency || activeCurrency;
          showAlert(
            'Not Enough Funds',
            `Only ${formatCurrency(err.available, curr, privacyMode)} is available in this account.`,
            undefined,
            'warning'
          );
        } else {
          const noticeTitle =
            params.type === 'deposit'
              ? 'Deposit Notice'
              : params.type === 'fx'
                ? 'Currency Notice'
                : 'Investment Notice';
          showAlert(noticeTitle, toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
        }
        return null;
      }
    },
    [loadData, showAlert, wallets, activeCurrency, privacyMode]
  );

  const handleDisburseDeposit = useCallback(
    async (params: DisburseDepositParams): Promise<DisburseDepositResult | null> => {
      try {
        const result = await disburseDepositAsset(params);
        await loadData();
        AppHaptics.success();
        return result;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          showAlert('Deposit Notice', err.message, undefined, 'warning');
        } else {
          showAlert('Deposit Notice', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
        }
        return null;
      }
    },
    [loadData, showAlert]
  );

  const handleRolloverDeposit = useCallback(
    async (params: RolloverDepositParams): Promise<RolloverDepositResult | null> => {
      try {
        const result = await rolloverDepositAsset(params);
        await loadData();
        AppHaptics.success();
        return result;
      } catch (err: any) {
        if (err instanceof InsufficientFundsError) {
          showAlert('Deposit Notice', err.message, undefined, 'warning');
        } else {
          showAlert('Deposit Notice', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
        }
        return null;
      }
    },
    [loadData, showAlert]
  );

  const handleExportStatementPdf = useCallback(
    async (month?: string): Promise<string> => {
      const targetMonth = month || selectedMonth;
      return await generateAndShareStatementPdf({
        monthKey: targetMonth,
        currency: activeCurrency,
        wallets,
        transactions,
        billingCycle,
        exchangeRate,
      });
    },
    [selectedMonth, activeCurrency, wallets, transactions, billingCycle, exchangeRate]
  );

  return useMemo(() => ({
    wallets,
    pockets,
    transactions,
    categories,
    allocationPlans,
    dailyRoutines,
    investmentAssets,
    investmentSnapshots,
    monthlyBudget,
    categoryBudgets,
    billingCycle,
    currentPeriodKey,
    loading,
    initialAppReady,
    activeCurrency,
    selectedMonth,
    setSelectedMonth,
    budgetMonthKey,
    exchangeRate,
    exchangeRateInfo,
    fxRatesToIdr,
    lockSettingsLoaded,
    lockSettings,
    biometricCaps,
    outstandingLentSummary,
    getUnallocated,
    availableMonths,
    availableExpenseCategories,
    availableIncomeCategories,
    availableCategories,
    getPocketName,
    getCategoryIconName,
    loadData,
    handleCreateAccount,
    handleRenameWallet,
    handleAdjustWalletBalance,
    handleReconcileWalletBalance,
    handleDeleteAccount,
    handleUpdateWalletsOrder,
    handleCreatePocket,
    handleRenamePocket,
    handleAdjustPocket,
    handleDirectAdjustPocketBalance,
    handleDeletePocket,
    handleCreateCategory,
    handleUpdateCategory,
    handleDeleteCategory,
    handleExecuteTransfer,
    handleUpdateTransfer,
    handleDeleteTransaction,
    handleDeleteTransactionsBatch,
    handleBatchRenameMerchant,
    handleRecordLentRepayment,
    handleSaveCategoryBudgets,
    handleCopyPrevMonthBudgets,
    handleRemoveBudget,
    handleSaveBillingCycle,
    handleUpdateTransactionImage,
    handleRefreshExchangeRate,
    handleToggleAppLock,
    handleToggleBiometrics,
    checkPreRestoreSnapshot,
    handleUndoRestore,
    handleSaveAllocationPlan,
    handleDeleteAllocationPlan,
    handleDuplicateAllocationPlan,
    handleApplyAllocationPlan,
    handleSaveRoutine,
    handleDeleteRoutine,
    handleRunRoutine,
    handleSaveInvestmentAsset,
    handleUpdateInvestmentValue,
    handleDeleteInvestmentAsset,
    handleExecuteInvestmentTrade,
    handleCreateAndBuyInvestment,
    handleDisburseDeposit,
    handleRolloverDeposit,
    handleExportBackup,
    handleExportCSV,
    handleExportStatementPdf,
    handleImportBackup,
    handleWipeAllData,
  }), [
    wallets,
    pockets,
    transactions,
    categories,
    allocationPlans,
    dailyRoutines,
    investmentAssets,
    investmentSnapshots,
    monthlyBudget,
    categoryBudgets,
    billingCycle,
    currentPeriodKey,
    loading,
    initialAppReady,
    activeCurrency,
    selectedMonth,
    budgetMonthKey,
    exchangeRate,
    exchangeRateInfo,
    fxRatesToIdr,
    lockSettingsLoaded,
    lockSettings,
    biometricCaps,
    outstandingLentSummary,
    getUnallocated,
    availableMonths,
    availableExpenseCategories,
    availableIncomeCategories,
    availableCategories,
    getPocketName,
    getCategoryIconName,
    loadData,
    handleCreateAccount,
    handleRenameWallet,
    handleAdjustWalletBalance,
    handleReconcileWalletBalance,
    handleDeleteAccount,
    handleUpdateWalletsOrder,
    handleCreatePocket,
    handleRenamePocket,
    handleAdjustPocket,
    handleDirectAdjustPocketBalance,
    handleDeletePocket,
    handleCreateCategory,
    handleUpdateCategory,
    handleDeleteCategory,
    handleExecuteTransfer,
    handleUpdateTransfer,
    handleDeleteTransaction,
    handleDeleteTransactionsBatch,
    handleBatchRenameMerchant,
    handleRecordLentRepayment,
    handleSaveCategoryBudgets,
    handleCopyPrevMonthBudgets,
    handleRemoveBudget,
    handleSaveBillingCycle,
    handleUpdateTransactionImage,
    handleRefreshExchangeRate,
    handleToggleAppLock,
    handleToggleBiometrics,
    checkPreRestoreSnapshot,
    handleUndoRestore,
    handleSaveAllocationPlan,
    handleDeleteAllocationPlan,
    handleDuplicateAllocationPlan,
    handleApplyAllocationPlan,
    handleSaveRoutine,
    handleDeleteRoutine,
    handleRunRoutine,
    handleSaveInvestmentAsset,
    handleUpdateInvestmentValue,
    handleDeleteInvestmentAsset,
    handleExecuteInvestmentTrade,
    handleCreateAndBuyInvestment,
    handleDisburseDeposit,
    handleRolloverDeposit,
    handleExportBackup,
    handleExportCSV,
    handleExportStatementPdf,
    handleImportBackup,
    handleWipeAllData,
  ]);
}
