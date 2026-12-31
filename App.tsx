import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StatusBar,
  Keyboard,
  StyleSheet,
  AppState,
  AppStateStatus,
  Platform,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShieldCheck } from 'lucide-react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ScreenCapture from 'expo-screen-capture';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import {
  PlayfairDisplay_500Medium,
  PlayfairDisplay_600SemiBold,
  PlayfairDisplay_700Bold,
} from '@expo-google-fonts/playfair-display';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_600SemiBold,
  JetBrainsMono_700Bold,
} from '@expo-google-fonts/jetbrains-mono';

// Domain Services & Utilities
import {
  insertTransactionWithItems,
  insertStatementTransactionsBatch,
  updateTransaction,
  getSetting,
  setSetting,
} from './src/services/database';
import {
  extractReceiptFromBase64,
  isReceiptScannerConfigured,
  convertScannedReceiptToIdr,
} from './src/services/receiptScanner';
import { maybeRunScheduledForegroundAutoBackup } from './src/services/autoBackupService';
import {
  pickStatementFile,
  extractStatementFromFile,
  matchWalletForStatement,
  convertScannedStatementToIdr,
  ExtractedStatementTx,
} from './src/services/statementScanner';
import { Palette, Typography } from './src/theme/tokens';
import {
  formatCurrency,
  parseAmount,
  getCurrentTimeStr,
  getDateStrFromTimestamp,
  convertAmountInputForCurrency,
} from './src/utils/formatters';
import { isTimestampInPeriod } from './src/utils/billingCycle';
import { saveReceiptImage, deleteReceiptImageIfLocal } from './src/utils/receiptStorage';
import {
  deleteTempCacheUri,
  withExternalSystemFlow,
  isExternalSystemFlowActive,
} from './src/utils/fileStorage';
import { PAYMENT_METHODS } from './src/constants/presets';
import { AppHaptics } from './src/utils/haptics';
import { classifyDepositTransaction } from './src/utils/deposits';
import { toUserFriendlyErrorMessage } from './src/utils/errorHandling';
import {
  TabType,
  FilterType,
  CurrencyType,
  TransactionType,
  Wallet,
  InvestmentAsset,
  InvestmentAssetType,
  Transaction,
  filterSelectableCategories,
  isReservedTransferCategory,
  isTransferTransaction,
} from './src/types';

// Custom Hooks
import { useFinanceData } from './src/hooks/useFinanceData';
import { useAppModals } from './src/hooks/useAppModals';
import { useLastDefined } from './src/hooks/useLastDefined';
import { KeyboardMetricsProvider } from './src/hooks/useKeyboardHeight';
import { OverlayProvider, OverlayHost } from './src/components/OverlayHost';

// Visual Components & Tabs
import { AppHeader } from './src/components/AppHeader';
import { BottomTabBar } from './src/components/BottomTabBar';
import { AnimatedTabPane } from './src/components/MotionPrimitives';
import { OverviewTab } from './src/components/tabs/OverviewTab';
import { PortfolioTab } from './src/components/tabs/PortfolioTab';
import { TrackerTab } from './src/components/tabs/TrackerTab';

// Modal Views
import { ReviewReceiptModal } from './src/components/modals/ReviewReceiptModal';
import { ReviewStatementModal } from './src/components/modals/ReviewStatementModal';
import { ScanningReceiptModal } from './src/components/modals/ScanningReceiptModal';
import { ManualTxModal } from './src/components/modals/ManualTxModal';
import { NewAccountModal } from './src/components/modals/NewAccountModal';
import { CategoryManagerModal } from './src/components/modals/CategoryManagerModal';
import { TxDetailModal } from './src/components/modals/TxDetailModal';
import { RecordLentRepaymentModal } from './src/components/modals/RecordLentRepaymentModal';
import { NewPocketModal } from './src/components/modals/NewPocketModal';
import { AdjustPocketModal } from './src/components/modals/AdjustPocketModal';
import { AccountDetailModal } from './src/components/modals/AccountDetailModal';
import { TransferModal } from './src/components/modals/TransferModal';
import { SettingsModal } from './src/components/modals/SettingsModal';
import { NfcEmoneyModal } from './src/components/modals/NfcEmoneyModal';
import { MonthPickerModal } from './src/components/modals/MonthPickerModal';
import { SetBudgetModal } from './src/components/modals/SetBudgetModal';
import { AllocationPlanModal } from './src/components/modals/AllocationPlanModal';
import { AllocationPlanDetailModal } from './src/components/modals/AllocationPlanDetailModal';
import { ApplyAllocationPlanModal } from './src/components/modals/ApplyAllocationPlanModal';
import { RoutineModal } from './src/components/modals/RoutineModal';
import { RunRoutineModal } from './src/components/modals/RunRoutineModal';
import { ManageAccountOrderModal } from './src/components/modals/ManageAccountOrderModal';
import { TransactionActionSheet } from './src/components/modals/TransactionActionSheet';
import { InvestmentModal } from './src/components/modals/InvestmentModal';
import { InvestmentDetailModal } from './src/components/modals/InvestmentDetailModal';
import { InvestmentTradeModal } from './src/components/modals/InvestmentTradeModal';
import { DepositActionModal } from './src/components/modals/DepositActionModal';
import { CustomAlertModal } from './src/components/CustomAlertModal';
import { AnimatedSplashScreen } from './src/components/AnimatedSplashScreen';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { AppLockScreen } from './src/components/AppLockScreen';
import { PinSetupModal, PinModalMode } from './src/components/modals/PinSetupModal';
import { authenticateWithBiometrics } from './src/services/authService';

// Pastikan splash bawaan tetap tampil sampai layar React siap
SplashScreen.preventAutoHideAsync().catch(() => {});

// Keep in sync with app.json "version"
const APP_VERSION = '1.0.0';

// Build an ISO timestamp from a local YYYY-MM-DD date and HH:mm time
function buildLocalTimestamp(dateStr: string, timeStr: string): string {
  const now = new Date();
  const dateParts = (dateStr || '').split('-').map(Number);
  const timeParts = (timeStr || '').split(':').map(Number);
  const hours =
    timeParts.length === 2 && !isNaN(timeParts[0]) ? Math.min(Math.max(timeParts[0], 0), 23) : now.getHours();
  const minutes =
    timeParts.length === 2 && !isNaN(timeParts[1]) ? Math.min(Math.max(timeParts[1], 0), 59) : now.getMinutes();

  if (dateParts.length === 3 && dateParts.every((n) => !isNaN(n))) {
    const [y, m, d] = dateParts;
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      const localDate = new Date(
        y,
        m - 1,
        d,
        hours,
        minutes,
        now.getSeconds(),
        now.getMilliseconds()
      );
      if (
        !isNaN(localDate.getTime()) &&
        localDate.getFullYear() === y &&
        localDate.getMonth() === m - 1 &&
        localDate.getDate() === d
      ) {
        return localDate.toISOString();
      }
    }
  }
  return new Date().toISOString();
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts([
    {
      fontFamily: 'PlayfairDisplay',
      fontDefinitions: [
        { path: PlayfairDisplay_500Medium, weight: 500 },
        { path: PlayfairDisplay_600SemiBold, weight: 600 },
        { path: PlayfairDisplay_700Bold, weight: 700 },
      ],
    },
    {
      fontFamily: 'PlusJakartaSans',
      fontDefinitions: [
        { path: PlusJakartaSans_400Regular, weight: 400 },
        { path: PlusJakartaSans_500Medium, weight: 500 },
        { path: PlusJakartaSans_600SemiBold, weight: 600 },
        { path: PlusJakartaSans_700Bold, weight: 700 },
      ],
    },
    {
      fontFamily: 'JetBrainsMono',
      fontDefinitions: [
        { path: JetBrainsMono_400Regular, weight: 400 },
        { path: JetBrainsMono_500Medium, weight: 500 },
        { path: JetBrainsMono_600SemiBold, weight: 600 },
        { path: JetBrainsMono_700Bold, weight: 700 },
      ],
    },
  ]);

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <KeyboardMetricsProvider>
          <OverlayProvider>
            <MainApp fontsReady={fontsLoaded || Boolean(fontError)} />
          </OverlayProvider>
        </KeyboardMetricsProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}

function MainApp({ fontsReady }: { fontsReady: boolean }) {
  const insets = useSafeAreaInsets();

  // Navigation & Core States (blu-inspired 3-tab shell: Tracker · Home · Portfolio)
  const [activeTab, setActiveTab] = useState<TabType>('home');
  const [tabDirection, setTabDirection] = useState<number>(0);
  const activeTabRef = useRef<TabType>('home');
  const [visitedTabs, setVisitedTabs] = useState<Record<TabType, boolean>>({
    tracker: false,
    home: true,
    portfolio: false,
  });
  const [transactionSheetVisible, setTransactionSheetVisible] = useState<boolean>(false);
  const [nfcModalVisible, setNfcModalVisible] = useState<boolean>(false);
  const [historySelectionActive, setHistorySelectionActive] = useState<boolean>(false);
  const [splashFinished, setSplashFinished] = useState<boolean>(false);
  const [scanning, setScanning] = useState<boolean>(false);
  const [scanningMode, setScanningMode] = useState<'receipt' | 'statement'>('receipt');
  const [privacyMode, setPrivacyMode] = useState<boolean>(false);
  const scanAbortRef = useRef<AbortController | null>(null);

  const handleSelectTab = useCallback((nextTab: TabType) => {
    Keyboard.dismiss();
    const order: Record<TabType, number> = {
      tracker: 0,
      home: 1,
      portfolio: 2,
    };
    const prevIdx = order[activeTabRef.current];
    const nextIdx = order[nextTab];
    if (nextIdx !== prevIdx) {
      setTabDirection(nextIdx > prevIdx ? 1 : -1);
    }
    activeTabRef.current = nextTab;
    setActiveTab(nextTab);
    setVisitedTabs((prev) => (prev[nextTab] ? prev : { ...prev, [nextTab]: true }));
  }, []);

  // Modals & Dialogs Hook
  const [viewingInvestmentId, setViewingInvestmentId] = useState<string | null>(null);
  const [investmentModalVisible, setInvestmentModalVisible] = useState<boolean>(false);
  const [editingInvestment, setEditingInvestment] = useState<InvestmentAsset | null>(null);
  const [investmentInitialType, setInvestmentInitialType] = useState<InvestmentAssetType | undefined>(undefined);
  const [investmentInitialFxCode, setInvestmentInitialFxCode] = useState<string | undefined>(undefined);

  const handleOpenInvestmentDetail = useCallback((asset: InvestmentAsset) => {
    setViewingInvestmentId(asset.id);
  }, []);

  const handleCloseInvestmentDetail = useCallback(() => {
    setViewingInvestmentId(null);
  }, []);

  const handleOpenAddInvestment = useCallback((initialType?: InvestmentAssetType, initialFxCode?: string) => {
    setEditingInvestment(null);
    setInvestmentInitialType(initialType);
    setInvestmentInitialFxCode(initialFxCode);
    setInvestmentModalVisible(true);
  }, []);

  const handleOpenEditInvestment = useCallback((asset: InvestmentAsset) => {
    setEditingInvestment(asset);
    setInvestmentInitialType(undefined);
    setInvestmentInitialFxCode(undefined);
    setInvestmentModalVisible(true);
  }, []);

  const handleCloseInvestmentModal = useCallback(() => {
    setInvestmentModalVisible(false);
    setEditingInvestment(null);
    setInvestmentInitialType(undefined);
    setInvestmentInitialFxCode(undefined);
  }, []);

  const [tradeModalVisible, setTradeModalVisible] = useState<boolean>(false);
  const [tradeAsset, setTradeAsset] = useState<InvestmentAsset | null>(null);
  const [tradeAction, setTradeAction] = useState<'buy' | 'sell'>('buy');

  const handleOpenInvestmentTrade = useCallback(
    (asset: InvestmentAsset, action: 'buy' | 'sell') => {
      setInvestmentModalVisible(false);
      setEditingInvestment(null);
      setInvestmentInitialType(undefined);
      setInvestmentInitialFxCode(undefined);
      setTradeAsset(asset);
      setTradeAction(action);
      setTradeModalVisible(true);
    },
    []
  );

  const handleCloseInvestmentTrade = useCallback(() => {
    setTradeModalVisible(false);
    setTradeAsset(null);
  }, []);

  const [depositActionVisible, setDepositActionVisible] = useState<boolean>(false);
  const [depositActionAsset, setDepositActionAsset] = useState<InvestmentAsset | null>(null);
  const [depositActionMode, setDepositActionMode] = useState<'disburse' | 'rollover'>('disburse');

  const handleOpenDepositAction = useCallback(
    (asset: InvestmentAsset, mode: 'disburse' | 'rollover') => {
      setInvestmentModalVisible(false);
      setEditingInvestment(null);
      setInvestmentInitialType(undefined);
      setInvestmentInitialFxCode(undefined);
      setDepositActionAsset(asset);
      setDepositActionMode(mode);
      setDepositActionVisible(true);
    },
    []
  );

  const handleCloseDepositAction = useCallback(() => {
    setDepositActionVisible(false);
    setDepositActionAsset(null);
  }, []);

  const modals = useAppModals();
  const {
    showAlert,
    setSelectedWalletId,
    setSelectedPocketId,
    setManType,
    setManCategory,
    setSettingsModalVisible,
    setManageOrderModalVisible,
    setTransferModalVisible,
    setTransferInitialFromWalletId,
    setEditingTransfer,
    setExtractedData,
    setScannedReceiptImageUri,
    setScannedReceiptBase64,
    setReviewModalVisible,
    setSelectedTx,
    openMonthPicker,
    openManualModal,
    openReviewStatement,
    openCreateAllocationPlan,
    openAllocationPlanDetail,
    openEditAllocationPlan,
    openAccountDetail,
    openAddAccountModal,
    openCategoryManager,
    openSetBudget,
    openEditTransfer,
    closeTransferModal,
    handleStartEditTransaction,
    settingsModalVisible,
    manualTxModalVisible,
    reviewModalVisible,
    newPocketModalVisible,
    selectedWalletId,
    selectedPocketId,
    manCategory,
  } = modals;

  // Finance Domain Data Hook
  const finance = useFinanceData({ showAlert, privacyMode });
  const {
    wallets,
    pockets,
    transactions,
    categories,
    initialAppReady,
    activeCurrency,
    exchangeRate,
    setSelectedMonth,
    lockSettingsLoaded,
    lockSettings,
    availableCategories,
    availableExpenseCategories,
    availableIncomeCategories,
    getPocketName,
    getCategoryIconName,
    checkPreRestoreSnapshot,
    handleToggleAppLock,
    handleDeleteTransactionsBatch,
  } = finance;

  const reloadPrivacyMode = useCallback(async () => {
    try {
      const value = await getSetting('privacy_mode', '0');
      setPrivacyMode(value === '1');
    } catch {
      // Keep current state on storage error
    }
  }, []);

  // Persist privacy mode so hidden amounts stay hidden after a restart
  useEffect(() => {
    let cancelled = false;
    getSetting('privacy_mode', '0')
      .then((value) => {
        if (!cancelled) setPrivacyMode(value === '1');
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const privacyModeRef = useRef<boolean>(privacyMode);
  useEffect(() => {
    privacyModeRef.current = privacyMode;
  }, [privacyMode]);

  const handleTogglePrivacy = useCallback(() => {
    const next = !privacyModeRef.current;
    privacyModeRef.current = next;
    setPrivacyMode(next);
    setSetting('privacy_mode', next ? '1' : '0').catch(() => {});
  }, []);

  // Security & App Lock State
  const [isAppLocked, setIsAppLocked] = useState<boolean>(false);
  const [appState, setAppState] = useState<AppStateStatus>(
    () => (AppState.currentState as AppStateStatus) || 'active'
  );
  const isAppInactive = appState === 'inactive' || appState === 'background';
  const [pinSetupVisible, setPinSetupVisible] = useState<boolean>(false);
  const [pinModalMode, setPinModalMode] = useState<PinModalMode>('setup');
  const [pinModalMeta, setPinModalMeta] = useState<{ title?: string; subtitle?: string }>({});
  const pendingReauthResolveRef = useRef<((ok: boolean) => void) | null>(null);
  const reauthQueueRef = useRef<Promise<void>>(Promise.resolve());

  const settlePendingReauth = useCallback((ok: boolean) => {
    const resolve = pendingReauthResolveRef.current;
    pendingReauthResolveRef.current = null;
    if (resolve) resolve(ok);
  }, []);

  const requestSecurityReauth = useCallback(
    async (promptMessage: string, modalSubtitle?: string): Promise<boolean> => {
      if (!lockSettings.isLockEnabled) return true;

      // Serialize concurrent security re-auth requests so a second tap never cancels an active prompt
      const previous = reauthQueueRef.current;
      let release!: () => void;
      reauthQueueRef.current = new Promise<void>((resolve) => {
        release = resolve;
      });
      await previous;

      try {
        if (
          lockSettings.isBiometricsEnabled &&
          finance.biometricCaps.hasHardware &&
          finance.biometricCaps.isEnrolled
        ) {
          const bioOk = await authenticateWithBiometrics(promptMessage);
          if (bioOk) return true;
        }

        return await new Promise<boolean>((resolve) => {
          pendingReauthResolveRef.current = resolve;
          setPinModalMode('verify');
          setPinModalMeta({
            title: 'Verify PIN',
            subtitle: modalSubtitle || promptMessage,
          });
          setPinSetupVisible(true);
        });
      } finally {
        release();
      }
    },
    [
      lockSettings.isLockEnabled,
      lockSettings.isBiometricsEnabled,
      finance.biometricCaps.hasHardware,
      finance.biometricCaps.isEnrolled,
    ]
  );

  // Auto-lock on app launch once lockSettings have been loaded from SecureStore
  const initialLockChecked = useRef<boolean>(false);
  useEffect(() => {
    if (lockSettingsLoaded && !initialLockChecked.current) {
      initialLockChecked.current = true;
      if (lockSettings.isLockEnabled) {
        setIsAppLocked(true);
      }
    }
  }, [lockSettingsLoaded, lockSettings.isLockEnabled]);

  // Lock on full background unless an intentional OS picker/share sheet is active (< 3 min window);
  // keep Privacy Curtain visible across both 'inactive' and 'background' transitions.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      setAppState(nextAppState);
      if (nextAppState === 'background') {
        if (lockSettings.isLockEnabled && !isExternalSystemFlowActive()) {
          setIsAppLocked(true);
        }
      }
    });
    return () => {
      subscription.remove();
    };
  }, [lockSettings.isLockEnabled]);

  // Native anti-screenshot & recents-snapshot protection (FLAG_SECURE on Android, blur overlay on iOS).
  // Retries on app foreground/active so early iOS startup NoKeyWindowException never leaves capture unprotected.
  const shouldProtectScreen = lockSettings.isLockEnabled || privacyMode || isAppLocked;
  const isAppActive = appState === 'active';
  useEffect(() => {
    const SCREEN_CAPTURE_KEY = 'reka-privacy-shield';
    if (!shouldProtectScreen) {
      ScreenCapture.allowScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => {});
      if (Platform.OS === 'ios') {
        ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
      }
      return;
    }

    let cancelled = false;
    const applyProtection = () => {
      if (cancelled) return;
      ScreenCapture.preventScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => {
        // Retry once after key UIWindow finishes attaching on iOS launch
        if (!cancelled && Platform.OS === 'ios') {
          setTimeout(() => {
            if (!cancelled) {
              ScreenCapture.preventScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => {});
            }
          }, 500);
        }
      });
      if (Platform.OS === 'ios') {
        ScreenCapture.enableAppSwitcherProtectionAsync(0.85).catch(() => {});
      }
    };

    applyProtection();
    return () => {
      cancelled = true;
    };
  }, [shouldProtectScreen, isAppActive]);

  useEffect(() => {
    const SCREEN_CAPTURE_KEY = 'reka-privacy-shield';
    return () => {
      ScreenCapture.allowScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => {});
      if (Platform.OS === 'ios') {
        ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
      }
    };
  }, []);

  const handleToggleLock = useCallback(async () => {
    if (lockSettings.isLockEnabled) {
      const verified = await requestSecurityReauth(
        'Confirm identity to disable App Lock',
        'Disable App Lock'
      );
      if (!verified) return;
      const ok = await handleToggleAppLock(false);
      if (ok) {
        setIsAppLocked(false);
        AppHaptics.light();
      }
    } else {
      settlePendingReauth(false);
      setPinModalMode('setup');
      setPinModalMeta({});
      setPinSetupVisible(true);
    }
  }, [lockSettings.isLockEnabled, requestSecurityReauth, handleToggleAppLock, settlePendingReauth]);

  const handleChangePin = useCallback(() => {
    settlePendingReauth(false);
    setPinModalMode('change');
    setPinModalMeta({});
    setPinSetupVisible(true);
  }, [settlePendingReauth]);

  const handleToggleBiometricsGuarded = useCallback(async () => {
    const nextEnabled = !lockSettings.isBiometricsEnabled;
    if (lockSettings.isLockEnabled) {
      const verified = await requestSecurityReauth(
        nextEnabled ? 'Confirm identity to enable biometric unlock' : 'Confirm identity to disable biometric unlock',
        nextEnabled ? 'Enable Biometric Unlock' : 'Disable Biometric Unlock'
      );
      if (!verified) return;
    }
    await finance.handleToggleBiometrics(nextEnabled);
  }, [lockSettings.isBiometricsEnabled, lockSettings.isLockEnabled, requestSecurityReauth, finance]);

  const handlePinModalSuccess = useCallback(async () => {
    if (pinModalMode === 'verify') {
      settlePendingReauth(true);
      return;
    }
    if (!lockSettings.isLockEnabled) {
      const ok = await handleToggleAppLock(true);
      if (!ok) return;
    }
    AppHaptics.success();
    showAlert('Security Updated', 'Your 4-digit PIN is now active.', undefined, 'success');
  }, [pinModalMode, settlePendingReauth, lockSettings.isLockEnabled, handleToggleAppLock, showAlert]);

  const handlePinModalClose = useCallback(() => {
    setPinSetupVisible(false);
    if (pinModalMode === 'verify') {
      settlePendingReauth(false);
    }
  }, [pinModalMode, settlePendingReauth]);

  // Smart foreground daily auto-backup check (complements Android WorkManager background task)
  useEffect(() => {
    if (!finance.initialAppReady || isAppLocked || !isAppActive) return;
    void maybeRunScheduledForegroundAutoBackup();
  }, [finance.initialAppReady, isAppLocked, isAppActive]);

  // Whether an "Undo Last Restore" or "Undo Last Wipe" recovery snapshot is available
  const [undoSnapshot, setUndoSnapshot] = useState<{
    available: boolean;
    reason: 'restore' | 'wipe';
  }>({ available: false, reason: 'restore' });
  useEffect(() => {
    if (!settingsModalVisible) return;
    let cancelled = false;
    checkPreRestoreSnapshot()
      .then((info) => {
        if (!cancelled) setUndoSnapshot(info);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [settingsModalVisible, checkPreRestoreSnapshot]);

  // History Filter States
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [historyFilter, setHistoryFilter] = useState<FilterType>('all');
  const [historyCategory, setHistoryCategory] = useState<string>('all');
  const [historyMonth, setHistoryMonth] = useState<string>(() => finance.selectedMonth);
  const prevSelectedMonthRef = useRef<string>(finance.selectedMonth);
  useEffect(() => {
    const prev = prevSelectedMonthRef.current;
    if (prev !== finance.selectedMonth) {
      prevSelectedMonthRef.current = finance.selectedMonth;
      setHistoryMonth((curr) => (curr === prev ? finance.selectedMonth : curr));
    }
  }, [finance.selectedMonth]);
  const [historyLentFilter, setHistoryLentFilter] = useState<'all' | 'outstanding' | 'settled'>('all');
  const [historyWalletId, setHistoryWalletId] = useState<string>('all');
  const [historyPocketId, setHistoryPocketId] = useState<string>('all');
  const [historyPaymentMethod, setHistoryPaymentMethod] = useState<string>('all');
  const [historyDateFrom, setHistoryDateFrom] = useState<string>('');
  const [historyDateTo, setHistoryDateTo] = useState<string>('');

  const availablePaymentMethods = useMemo(() => {
    const used = new Map<string, string>();
    transactions.forEach((tx) => {
      const m = (tx.paymentMethod || '').trim();
      if (m && m.toLowerCase() !== 'transfer') {
        const key = m.toLowerCase();
        if (!used.has(key)) used.set(key, m);
      }
    });
    const order = new Map(PAYMENT_METHODS.map((m, idx) => [m.toLowerCase(), idx]));
    return Array.from(used.values()).sort((a, b) => {
      const ia = order.get(a.toLowerCase()) ?? 999;
      const ib = order.get(b.toLowerCase()) ?? 999;
      return ia !== ib ? ia - ib : a.localeCompare(b);
    });
  }, [transactions]);

  // Only show accounts & pockets in History Filter that actually have recorded transactions
  // Auto-prune stale history filters when underlying accounts, pockets, or categories are deleted
  // while preserving valid empty periods and zero-transaction accounts selected by the user.
  useEffect(() => {
    if (!finance.initialAppReady) return;
    if (historyWalletId !== 'all' && !wallets.some((w) => w.id === historyWalletId)) {
      setHistoryWalletId('all');
      setHistoryPocketId('all');
    } else if (historyPocketId === '__main__' && historyWalletId !== 'all') {
      const hasPocketsForSelected = finance.pockets.some(
        (p) => p.walletId === historyWalletId
      );
      if (!hasPocketsForSelected) {
        setHistoryPocketId('all');
      }
    } else if (
      historyPocketId !== 'all' &&
      historyPocketId !== '__main__' &&
      !finance.pockets.some(
        (p) =>
          p.id === historyPocketId &&
          (historyWalletId === 'all' || p.walletId === historyWalletId)
      )
    ) {
      setHistoryPocketId('all');
    }

    if (
      historyPaymentMethod !== 'all' &&
      !availablePaymentMethods.some(
        (m) => m.toLowerCase() === historyPaymentMethod.toLowerCase()
      )
    ) {
      setHistoryPaymentMethod('all');
    }

    if (historyMonth !== 'all' && !/^\d{4}-\d{2}$/.test(historyMonth)) {
      setHistoryMonth('all');
    }

    if (historyCategory !== 'all') {
      const pool =
        historyFilter === 'expense'
          ? finance.availableExpenseCategories
          : historyFilter === 'income'
            ? finance.availableIncomeCategories
            : finance.availableCategories;
      if (!pool.some((c) => c.toLowerCase() === historyCategory.toLowerCase())) {
        setHistoryCategory('all');
      }
    }
  }, [
    finance.initialAppReady,
    finance.pockets,
    finance.availableCategories,
    finance.availableExpenseCategories,
    finance.availableIncomeCategories,
    wallets,
    historyFilter,
    historyWalletId,
    historyPocketId,
    historyPaymentMethod,
    historyMonth,
    historyCategory,
    availablePaymentMethods,
  ]);

  const handleChangeLentFilter = useCallback(
    (newFilter: 'all' | 'outstanding' | 'settled') => {
      setHistoryLentFilter(newFilter);
      if (newFilter === 'outstanding') {
        // Clear conflicting filters so tapping the Outstanding Lent banner always reveals unsettled loans
        setSearchQuery('');
        setHistoryFilter('all');
        setHistoryCategory('all');
        setSelectedMonth('all');
        setHistoryMonth('all');
        setHistoryWalletId('all');
        setHistoryPocketId('all');
        setHistoryPaymentMethod('all');
        setHistoryDateFrom('');
        setHistoryDateTo('');
      }
    },
    [setSelectedMonth]
  );

  // Sync selected account when currently selected wallet no longer exists or on initial load
  useEffect(() => {
    if (wallets.length === 0) return;
    if (
      manualTxModalVisible ||
      reviewModalVisible ||
      newPocketModalVisible
    ) {
      return;
    }
    const currentWallet = wallets.find((w) => w.id === selectedWalletId);
    if (!currentWallet) {
      const matching =
        wallets.find((w) => w.currency === activeCurrency) ||
        wallets[0];
      if (matching) {
        setSelectedWalletId(matching.id);
      }
    }
  }, [
    activeCurrency,
    wallets,
    manualTxModalVisible,
    reviewModalVisible,
    newPocketModalVisible,
    selectedWalletId,
    setSelectedWalletId,
  ]);

  // Keep selectedPocketId valid for active selectedWalletId
  useEffect(() => {
    if (
      selectedPocketId &&
      !pockets.some((p) => p.id === selectedPocketId && p.walletId === selectedWalletId)
    ) {
      setSelectedPocketId('');
    }
  }, [pockets, selectedPocketId, selectedWalletId, setSelectedPocketId]);

  // Currently viewed account for deep detail breakdown (with sticky cache to prevent slide-down flicker)
  const lastViewedWalletId = useLastDefined(modals.viewingWallet?.id);

  const currentViewingWallet = useMemo(() => {
    const v = modals.viewingWallet;
    if (!v) return null;
    return wallets.find((w) => w.id === v.id) || null;
  }, [modals.viewingWallet, wallets]);

  const currentViewingPockets = useMemo(() => {
    if (!lastViewedWalletId) return [];
    return pockets.filter((p) => p.walletId === lastViewedWalletId);
  }, [lastViewedWalletId, pockets]);

  const currentViewingTransactions = useMemo(() => {
    if (!lastViewedWalletId) return [];
    return transactions.filter((t) => t.walletId === lastViewedWalletId);
  }, [lastViewedWalletId, transactions]);

  const currentViewingInvestment = useMemo(() => {
    if (!viewingInvestmentId) return null;
    return finance.investmentAssets.find((a) => a.id === viewingInvestmentId) || null;
  }, [viewingInvestmentId, finance.investmentAssets]);

  // Safely switch history filter type and reset category if incompatible
  const handleHistoryFilterChange = useCallback(
    (newFilter: FilterType) => {
      setHistoryFilter(newFilter);
      if (historyCategory !== 'all') {
        const allowedList =
          newFilter === 'expense'
            ? availableExpenseCategories
            : newFilter === 'income'
              ? availableIncomeCategories
              : availableCategories;
        const isStillAllowed = allowedList.some(
          (c) => c.toLowerCase() === historyCategory.toLowerCase()
        );
        if (!isStillAllowed) {
          setHistoryCategory('all');
        }
      }
    },
    [historyCategory, availableCategories, availableExpenseCategories, availableIncomeCategories]
  );

  // Filtered transactions for history tab with O(N) Map lookups & Deep Search
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const cleanDigits = q.replace(/[^0-9]/g, '');

    const txById = new Map<string, Transaction>();
    for (let i = 0; i < transactions.length; i++) {
      txById.set(transactions[i].id, transactions[i]);
    }
    const walletById = new Map<string, Wallet>();
    for (let i = 0; i < wallets.length; i++) {
      walletById.set(wallets[i].id, wallets[i]);
    }

    // Exclude the incoming mirror leg of any paired transfer so all transfers appear as 1 clean unified card
    const deduplicated = transactions.filter((tx) => {
      if (
        tx.type === 'income' &&
        tx.transferPairId &&
        (isTransferTransaction(tx) || tx.merchantName.toLowerCase().startsWith('transfer '))
      ) {
        if (txById.has(tx.transferPairId)) {
          return false;
        }
      }
      return true;
    });

    return deduplicated.filter((tx) => {
      const wName = (
        tx.deletedWalletName
          ? `${tx.deletedWalletName} (Deleted Acc)`
          : walletById.get(tx.walletId)?.name || ''
      ).toLowerCase();
      const pName = (
        tx.deletedPocketName
          ? `${tx.deletedPocketName} (Deleted Pocket)`
          : getPocketName(tx.pocketId)
      ).toLowerCase();
      const amtStr = String(Math.round(tx.amount));
      const formattedAmt = formatCurrency(Math.abs(tx.amount), tx.currency, false).toLowerCase();

      let matchesSearch =
        !q ||
        tx.merchantName.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        wName.includes(q) ||
        pName.includes(q) ||
        (tx.notes && tx.notes.toLowerCase().includes(q)) ||
        (cleanDigits.length >= 2 && amtStr.includes(cleanDigits)) ||
        formattedAmt.includes(q);

      // If this is a transfer, also allow searching by counterpart wallet name or amount
      if (!matchesSearch && tx.transferPairId) {
        const counterpart = txById.get(tx.transferPairId);
        if (counterpart) {
          const counterpartAmtStr = String(Math.round(counterpart.amount));
          const counterpartFormatted = formatCurrency(Math.abs(counterpart.amount), counterpart.currency, false).toLowerCase();
          const counterpartWalletName = (
            counterpart.deletedWalletName
              ? `${counterpart.deletedWalletName} (Deleted Acc)`
              : walletById.get(counterpart.walletId)?.name || ''
          ).toLowerCase();
          matchesSearch =
            counterpart.merchantName.toLowerCase().includes(q) ||
            counterpartWalletName.includes(q) ||
            (cleanDigits.length >= 2 && counterpartAmtStr.includes(cleanDigits)) ||
            counterpartFormatted.includes(q);
        }
      }

      const isTransferRow = isTransferTransaction(tx);
      const matchesType =
        historyFilter === 'all' ? true : !isTransferRow && tx.type === historyFilter;
      const matchesCategory =
        historyCategory === 'all'
          ? true
          : tx.category.toLowerCase() === historyCategory.toLowerCase();

      let matchesMonth = true;
      if (historyMonth !== 'all') {
        matchesMonth = isTimestampInPeriod(tx.timestamp, historyMonth, finance.billingCycle);
      }

      let matchesLent = true;
      if (historyLentFilter === 'outstanding') {
        matchesLent = Boolean(tx.isLent && tx.lentStatus !== 'settled');
      } else if (historyLentFilter === 'settled') {
        matchesLent = Boolean(tx.isLent && tx.lentStatus === 'settled');
      }

      // Pair account + pocket check per transfer leg so Pocket = Main Balance accurately
      // includes incoming Main Balance transfers and excludes transfers targeting another pocket
      let matchesAccountAndPocket = true;
      if (historyWalletId !== 'all' || historyPocketId !== 'all') {
        const legMatches = (leg: { walletId?: string; pocketId?: string }) => {
          const walletOk = historyWalletId === 'all' || leg.walletId === historyWalletId;
          const pocketOk =
            historyPocketId === 'all'
              ? true
              : historyPocketId === '__main__'
                ? !leg.pocketId
                : leg.pocketId === historyPocketId;
          return walletOk && pocketOk;
        };
        matchesAccountAndPocket = legMatches(tx);
        if (!matchesAccountAndPocket && tx.transferPairId) {
          const counterpart = txById.get(tx.transferPairId);
          if (counterpart && legMatches(counterpart)) {
            matchesAccountAndPocket = true;
          }
        }
      }

      const matchesPaymentMethod =
        historyPaymentMethod === 'all'
          ? true
          : (tx.paymentMethod || '').toLowerCase() === historyPaymentMethod.toLowerCase();

      let matchesDateRange = true;
      if (historyDateFrom || historyDateTo) {
        const txDateStr = getDateStrFromTimestamp(tx.timestamp);
        if (historyDateFrom && txDateStr < historyDateFrom) matchesDateRange = false;
        if (historyDateTo && txDateStr > historyDateTo) matchesDateRange = false;
      }

      return (
        matchesSearch &&
        matchesType &&
        matchesCategory &&
        matchesMonth &&
        matchesLent &&
        matchesAccountAndPocket &&
        matchesPaymentMethod &&
        matchesDateRange
      );
    });
  }, [
    transactions,
    wallets,
    getPocketName,
    searchQuery,
    historyFilter,
    historyCategory,
    historyMonth,
    historyLentFilter,
    historyWalletId,
    historyPocketId,
    historyPaymentMethod,
    historyDateFrom,
    historyDateTo,
    finance.billingCycle,
  ]);

  // Tracks an account selected via a Home account card's Scan button until the scan completes/cancels
  const preferredScanWalletIdRef = useRef<string>('');

  // Open manual transaction modal with auto-selected account matching active currency
  const handleOpenManualTransaction = useCallback(
    (preferredCurrency?: CurrencyType) => {
      const curr = preferredCurrency || activeCurrency;
      openManualModal(curr, '');
      const matchingWallet = wallets.find((w) => w.currency === curr);
      if (matchingWallet) {
        setSelectedWalletId(matchingWallet.id);
      } else {
        setSelectedWalletId('');
      }
      setSelectedPocketId('');
    },
    [activeCurrency, openManualModal, wallets, setSelectedWalletId, setSelectedPocketId]
  );

  const handleOpenManualForWallet = useCallback(
    (wallet?: Wallet) => {
      if (wallet) {
        openManualModal(wallet.currency, '');
        setSelectedWalletId(wallet.id);
        setSelectedPocketId('');
        return;
      }
      handleOpenManualTransaction();
    },
    [openManualModal, setSelectedWalletId, setSelectedPocketId, handleOpenManualTransaction]
  );

  // Keep the selected category valid whenever the transaction type changes
  const handleChangeManType = useCallback(
    (nextType: 'income' | 'expense') => {
      setManType(nextType);
      const selectable = filterSelectableCategories(categories, nextType);
      const stillValid = selectable.some(
        (c) => c.name.toLowerCase() === manCategory.toLowerCase()
      );
      if (!stillValid) {
        setManCategory('');
      }
    },
    [categories, manCategory, setManType, setManCategory]
  );

  // Explain the scanner state before asking for a photo
  const promptScannerNotConfigured = useCallback((): boolean => {
    if (isReceiptScannerConfigured) return false;
    showAlert(
      'Scanner Not Available',
      'Receipt scanning is not configured in this build, so no photo leaves your device. You can record this purchase manually instead.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Enter Manually', onPress: () => handleOpenManualTransaction() },
      ],
      'info'
    );
    return true;
  }, [showAlert, handleOpenManualTransaction]);

  const handleCancelScan = useCallback(() => {
    AppHaptics.light();
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    setScanning(false);
  }, []);

  // Process receipt through Gemini API
  const processReceiptImage = useCallback(
    async (base64: string, sourceUri?: string, rawMimeType?: string | null) => {
      // Abort any previous in-flight scan before starting a new one
      scanAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;
      setScanningMode('receipt');
      setScanning(true);

      const normalizedMime = (() => {
        const m = (rawMimeType || '').trim().toLowerCase();
        if (m === 'image/jpg') return 'image/jpeg';
        if (['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(m)) {
          return m;
        }
        const uriLower = (sourceUri || '').split(/[?#]/)[0].toLowerCase();
        if (uriLower.endsWith('.png')) return 'image/png';
        if (uriLower.endsWith('.webp')) return 'image/webp';
        if (uriLower.endsWith('.heic')) return 'image/heic';
        if (uriLower.endsWith('.heif')) return 'image/heif';
        return 'image/jpeg';
      })();

      try {
        const rawData = await extractReceiptFromBase64(base64, normalizedMime, controller.signal);
        if (controller.signal.aborted || scanAbortRef.current !== controller) {
          if (sourceUri) void deleteTempCacheUri(sourceUri);
          return;
        }
        AppHaptics.success();

        // In full-IDR setups (no USD accounts), auto-convert scanned USD receipts into IDR
        // so the user never hits a dead-end asking to create a USD account.
        const hasUsdWallet = wallets.some((w) => w.currency === 'USD');
        const hasIdrWallet = wallets.some((w) => w.currency === 'IDR');
        const data =
          rawData.currency === 'USD' && !hasUsdWallet && hasIdrWallet
            ? convertScannedReceiptToIdr(rawData, exchangeRate)
            : rawData;

        setExtractedData(data);
        setScannedReceiptImageUri(sourceUri || '');
        setScannedReceiptBase64(base64);

        const preferredScanId = preferredScanWalletIdRef.current;
        preferredScanWalletIdRef.current = '';
        const detectedCurrency = data.currency || activeCurrency;
        const preferredWallet = preferredScanId
          ? wallets.find((w) => w.id === preferredScanId && w.currency === detectedCurrency)
          : undefined;
        const matchingWallet =
          preferredWallet || wallets.find((w) => w.currency === detectedCurrency);
        if (matchingWallet) {
          setSelectedWalletId(matchingWallet.id);
        } else {
          // No account for this currency yet: let the review sheet offer to create one
          setSelectedWalletId('');
        }
        setSelectedPocketId('');

        setReviewModalVisible(true);
      } catch (err: any) {
        if (sourceUri) {
          void deleteTempCacheUri(sourceUri);
        }
        if (controller.signal.aborted || scanAbortRef.current !== controller) return;
        AppHaptics.error();
        showAlert(
          'Receipt Analysis Notice',
          toUserFriendlyErrorMessage(err, 'receipt'),
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Enter Manually',
              onPress: () => {
                handleOpenManualTransaction(activeCurrency);
              },
            },
          ],
          'confirm'
        );
      } finally {
        if (scanAbortRef.current === controller) {
          scanAbortRef.current = null;
          setScanning(false);
        }
      }
    },
    [
      setExtractedData,
      setScannedReceiptImageUri,
      setScannedReceiptBase64,
      activeCurrency,
      exchangeRate,
      wallets,
      setSelectedWalletId,
      setSelectedPocketId,
      setReviewModalVisible,
      showAlert,
      handleOpenManualTransaction,
    ]
  );

  // Explicit one-time consent before sending photos or bank statements to external AI
  const withAiConsent = useCallback(
    async (onApproved: () => void | Promise<void>) => {
      try {
        const accepted = await getSetting('ai_disclosure_accepted', '0');
        if (accepted === '1') {
          await onApproved();
          return;
        }
      } catch {
        // Ask explicitly if settings read fails
      }

      showAlert(
        'AI Processing & Privacy',
        'Scanning receipts or importing e-Statements sends only your selected photo or statement file over HTTPS to Google Gemini AI to extract transaction details.\n\nREKA does not store these files on developer servers. Manual entry stays completely offline.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Agree & Continue',
            onPress: async () => {
              await setSetting('ai_disclosure_accepted', '1').catch(() => {});
              await onApproved();
            },
          },
        ],
        'confirm'
      );
    },
    [showAlert]
  );

  // Camera scan handler
  const handleScanReceipt = useCallback(async (preferredWallet?: Wallet) => {
    preferredScanWalletIdRef.current = preferredWallet?.id || '';
    if (promptScannerNotConfigured()) {
      preferredScanWalletIdRef.current = '';
      return;
    }
    await withAiConsent(async () => {
      try {
        AppHaptics.medium();
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          preferredScanWalletIdRef.current = '';
          showAlert('Camera Access', 'Camera permission is required to capture receipts.', undefined, 'warning');
          return;
        }

        const result = await withExternalSystemFlow(() =>
          ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 0.85,
            base64: true,
          })
        );

        if (!result.canceled && result.assets && result.assets[0]?.base64) {
          processReceiptImage(
            result.assets[0].base64,
            result.assets[0].uri,
            result.assets[0].mimeType
          );
        } else {
          preferredScanWalletIdRef.current = '';
        }
      } catch (err: any) {
        preferredScanWalletIdRef.current = '';
        showAlert('Scanner Notice', toUserFriendlyErrorMessage(err, 'receipt'), undefined, 'error');
      }
    });
  }, [promptScannerNotConfigured, withAiConsent, showAlert, processReceiptImage]);

  // Gallery picker handler
  const handlePickFromGallery = useCallback(async () => {
    preferredScanWalletIdRef.current = '';
    if (promptScannerNotConfigured()) return;
    await withAiConsent(async () => {
      try {
        AppHaptics.light();
        const result = await withExternalSystemFlow(() =>
          ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.85,
            base64: true,
          })
        );

        if (!result.canceled && result.assets && result.assets[0]?.base64) {
          processReceiptImage(
            result.assets[0].base64,
            result.assets[0].uri,
            result.assets[0].mimeType
          );
        }
      } catch (err: any) {
        showAlert('Upload Notice', toUserFriendlyErrorMessage(err, 'file'), undefined, 'error');
      }
    });
  }, [promptScannerNotConfigured, withAiConsent, showAlert, processReceiptImage]);

  // Pick & process e-Statement (PDF, images, CSV)
  const handlePickStatement = useCallback(
    async (preferredWallet?: Wallet) => {
      if (promptScannerNotConfigured()) return;
      await withAiConsent(async () => {
        try {
          AppHaptics.light();
          const file = await withExternalSystemFlow(() => pickStatementFile());
          if (file.cancelled) return;

          scanAbortRef.current?.abort();
          const controller = new AbortController();
          scanAbortRef.current = controller;
          setScanningMode('statement');
          setScanning(true);

          try {
            const rawStmtData = await extractStatementFromFile(
              file as any,
              [],
              controller.signal
            );
            if (controller.signal.aborted || scanAbortRef.current !== controller) return;
            AppHaptics.success();

            // In full-IDR setups (no USD accounts), auto-convert scanned USD statements into IDR
            const hasUsdWallet = wallets.some((w) => w.currency === 'USD');
            const hasIdrWallet = wallets.some((w) => w.currency === 'IDR');
            const stmtData =
              rawStmtData.currency === 'USD' && !hasUsdWallet && hasIdrWallet
                ? convertScannedStatementToIdr(rawStmtData, exchangeRate)
                : rawStmtData;

            const { matchedWallet, isAutoMatched } = matchWalletForStatement(
              stmtData,
              wallets,
              preferredWallet?.id
            );

            openReviewStatement(
              stmtData,
              matchedWallet ? matchedWallet.id : '',
              isAutoMatched
            );
          } catch (err: any) {
            if (controller.signal.aborted || scanAbortRef.current !== controller) return;
            AppHaptics.error();
            showAlert(
              'e-Statement Notice',
              toUserFriendlyErrorMessage(err, 'statement'),
              undefined,
              'error'
            );
          } finally {
            if (scanAbortRef.current === controller) {
              scanAbortRef.current = null;
              setScanning(false);
            }
          }
        } catch (err: any) {
          showAlert('File Selection Notice', toUserFriendlyErrorMessage(err, 'file'), undefined, 'error');
        }
      });
    },
    [promptScannerNotConfigured, withAiConsent, wallets, exchangeRate, openReviewStatement, showAlert]
  );

  const handlePickStatementForTab = useCallback(() => {
    handlePickStatement();
  }, [handlePickStatement]);

  const importingStatementRef = useRef<boolean>(false);

  const handleConfirmImportStatement = async (
    selectedTxs: ExtractedStatementTx[],
    targetWalletId: string,
    updateWalletBalance: boolean
  ) => {
    if (importingStatementRef.current) return;
    const targetWallet = wallets.find((w) => w.id === targetWalletId);
    if (!targetWallet) {
      showAlert('Account Required', 'Please select a valid account to save these transactions.', undefined, 'warning');
      return;
    }

    const executeImport = async () => {
      if (importingStatementRef.current) return;
      importingStatementRef.current = true;
      try {
        AppHaptics.heavy();
        const mappedTxs: Omit<Transaction, 'id'>[] = selectedTxs.map((stx) => {
          const timestamp = buildLocalTimestamp(
            stx.transactionDate,
            stx.transactionTime || getCurrentTimeStr()
          );
          return {
            walletId: targetWallet.id,
            pocketId: '',
            merchantName: stx.merchantName,
            category: stx.category,
            type: stx.type,
            amount: stx.amount,
            currency: targetWallet.currency,
            taxAmount: 0,
            discountAmount: 0,
            timestamp,
            paymentMethod: stx.paymentMethod,
            notes: stx.notes,
          };
        });

        await insertStatementTransactionsBatch(mappedTxs, { updateWalletBalance });
        modals.closeReviewStatement();
        await finance.loadData();
        AppHaptics.success();

        showAlert(
          'e-Statement Imported Successfully',
          `Successfully imported ${selectedTxs.length} transaction${selectedTxs.length === 1 ? '' : 's'} to ${targetWallet.name}.${
            updateWalletBalance ? ' Account balance has been updated.' : ''
          }`,
          undefined,
          'info'
        );
      } catch (err: any) {
        showAlert('Import Notice', toUserFriendlyErrorMessage(err, 'statement'), undefined, 'error');
      } finally {
        importingStatementRef.current = false;
      }
    };

    if (updateWalletBalance) {
      const eps = targetWallet.currency === 'USD' ? 0.0001 : 0;
      const netDelta = selectedTxs.reduce(
        (sum, stx) => sum + (stx.type === 'income' ? stx.amount : -stx.amount),
        0
      );
      const projectedBal = targetWallet.balance + netDelta;
      if (projectedBal < -eps) {
        showAlert(
          'Balance Will Go Negative',
          `${targetWallet.name} has ${formatCurrency(targetWallet.balance, targetWallet.currency, privacyMode)}. Importing these transactions with balance update will make the balance negative.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Import Anyway',
              style: 'destructive',
              onPress: () => {
                void executeImport();
              },
            },
          ],
          'confirm'
        );
        return;
      }
    }

    await executeImport();
  };

  const savingReceiptRef = useRef<boolean>(false);

  // Save scanned receipt transaction
  const handleSaveScanTransaction = async (
    notesFromModal?: string,
    editedMerchant?: string,
    amountOverride?: number,
    categoryOverride?: string,
    typeOverride?: TransactionType,
    saveReceiptPhoto: boolean = true
  ) => {
    if (savingReceiptRef.current) return;
    if (!modals.extractedData) return;
    const receiptCurrency = modals.extractedData.currency;

    if (!modals.selectedWalletId) {
      modals.showAlert(
        'Account Required',
        `Create a ${receiptCurrency} account first so this receipt is recorded in the right currency.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Create Account',
            onPress: () => modals.openAddAccountModal(receiptCurrency, 'review'),
          },
        ],
        'warning'
      );
      return;
    }

    const targetWallet = finance.wallets.find((w) => w.id === modals.selectedWalletId);
    if (!targetWallet) {
      modals.showAlert('Account Required', 'Please select a valid account to record this receipt.', undefined, 'warning');
      return;
    }

    // Never reinterpret a receipt amount into a different currency
    if (targetWallet.currency !== receiptCurrency) {
      modals.showAlert(
        'Currency Mismatch',
        `This receipt is in ${receiptCurrency}, but the selected account uses ${targetWallet.currency}. Pick a ${receiptCurrency} account so the amount is stored correctly.`,
        undefined,
        'warning'
      );
      return;
    }

    const finalAmount =
      typeof amountOverride === 'number' && isFinite(amountOverride)
        ? amountOverride
        : modals.extractedData.totalAmount;

    if (!isFinite(finalAmount) || finalAmount <= 0) {
      modals.showAlert(
        'Missing Amount',
        'This receipt has no readable total. Enter the amount before saving.',
        undefined,
        'warning'
      );
      return;
    }

    try {
      AppHaptics.heavy();
      const txCurrency = receiptCurrency;

      let txTimestamp = new Date().toISOString();
      if (modals.extractedData.transactionDate) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(modals.extractedData.transactionDate)) {
          txTimestamp = buildLocalTimestamp(modals.extractedData.transactionDate, getCurrentTimeStr());
        } else {
          const d = new Date(modals.extractedData.transactionDate);
          if (!isNaN(d.getTime())) {
            txTimestamp = d.toISOString();
          }
        }
      }

      const finalMerchantName =
        (editedMerchant || '').trim() ||
        modals.extractedData.merchantName ||
        'Receipt Transaction';

      const rawFinalCategory = (categoryOverride || modals.extractedData.category || '').trim();
      const finalCategory =
        rawFinalCategory && !isReservedTransferCategory(rawFinalCategory)
          ? rawFinalCategory
          : 'Others';
      const finalType: TransactionType = typeOverride || modals.extractedData.type;

      const rawItems = Array.isArray(modals.extractedData.items) ? modals.extractedData.items : [];
      const receiptItems = rawItems.map((it) => {
        const qty = Math.max(Number(it.quantity) || 1, 0.01);
        const unit = Math.abs(Number(it.unitPrice) || 0);
        const total = Math.abs(Number(it.totalPrice) || (qty * unit));
        return {
          name: (it.name || 'Item').trim(),
          quantity: qty,
          unitPrice: unit > 0 ? unit : total,
          totalPrice: total,
          category: it.category || finalCategory || 'Shopping',
        };
      });

      const finalWalletId = targetWallet.id;
      const validPocket = finance.pockets.find(
        (p) => p.id === modals.selectedPocketId && p.walletId === finalWalletId
      );
      const finalPocketId = validPocket ? validPocket.id : '';
      const eps = targetWallet.currency === 'USD' ? 0.0001 : 0;

      if (finalType === 'expense') {
        if (validPocket && finalAmount > validPocket.balance + eps) {
          modals.showAlert(
            'Not Enough Pocket Funds',
            `"${validPocket.name}" only has ${formatCurrency(validPocket.balance, targetWallet.currency, privacyMode)}. Release funds from this pocket first or choose another pocket.`,
            undefined,
            'warning'
          );
          return;
        }
        if (!validPocket) {
          const allocated = finance.pockets
            .filter((p) => p.walletId === finalWalletId)
            .reduce((sum, p) => sum + p.balance, 0);
          const unallocated = Math.max(targetWallet.balance - allocated, 0);
          if (allocated > 0 && finalAmount > unallocated + eps) {
            modals.showAlert(
              'Not Enough Unallocated Funds',
              `Only ${formatCurrency(unallocated, targetWallet.currency, privacyMode)} is unallocated in ${targetWallet.name} because ${formatCurrency(allocated, targetWallet.currency, privacyMode)} is reserved in pockets. Select a pocket or release pocket funds first.`,
              undefined,
              'warning'
            );
            return;
          }
        }
      }

      const persistReceipt = async () => {
        if (savingReceiptRef.current) return;
        savingReceiptRef.current = true;
        let persistedImageUri = '';
        try {
          persistedImageUri =
            saveReceiptPhoto && (modals.scannedReceiptImageUri || modals.scannedReceiptBase64)
              ? await saveReceiptImage(modals.scannedReceiptImageUri, modals.scannedReceiptBase64)
              : '';

          await insertTransactionWithItems(
            {
              walletId: finalWalletId,
              pocketId: finalPocketId,
              merchantName: finalMerchantName,
              category: finalCategory,
              type: finalType,
              amount: finalAmount,
              currency: txCurrency,
              taxAmount: modals.extractedData?.taxAmount || 0,
              discountAmount: modals.extractedData?.discountAmount || 0,
              timestamp: txTimestamp,
              paymentMethod: modals.extractedData?.paymentMethod || 'QRIS',
              notes: (notesFromModal || '').trim(),
              imageUri: persistedImageUri,
            },
            receiptItems
          );

          modals.closeReviewModal();
          await finance.loadData();
          AppHaptics.success();
        } catch (err: any) {
          if (persistedImageUri) {
            await deleteReceiptImageIfLocal(persistedImageUri);
          }
          modals.showAlert('Error', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
        } finally {
          savingReceiptRef.current = false;
        }
      };

      const projectedReceiptBal =
        finalType === 'expense'
          ? targetWallet.balance - finalAmount
          : targetWallet.balance + finalAmount;
      if (finalType === 'expense' && projectedReceiptBal < -eps) {
        modals.showAlert(
          'Balance Will Go Negative',
          `${targetWallet.name} has ${formatCurrency(targetWallet.balance, targetWallet.currency, privacyMode)} available. Saving this receipt expense will make the balance negative.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Save Anyway',
              style: 'destructive',
              onPress: () => {
                void persistReceipt();
              },
            },
          ],
          'confirm'
        );
        return;
      }

      await persistReceipt();
    } catch (err: any) {
      modals.showAlert('Error', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
    }
  };

  const savingManualTxRef = useRef<boolean>(false);

  // Save manual transaction (create, duplicate, or edit)
  const handleSaveManualTransaction = async () => {
    if (savingManualTxRef.current) return;
    Keyboard.dismiss();
    if (!modals.manMerchant.trim()) {
      modals.showAlert('Missing Merchant', 'Please enter merchant or recipient name.', undefined, 'warning');
      return;
    }
    const parsedAmount = parseAmount(modals.manAmount, modals.manCurrency);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      modals.showAlert('Invalid Amount', 'Please enter a valid transaction amount.', undefined, 'warning');
      return;
    }
    // Category must belong to the selected transaction type and never be Transfer
    const categoryIsValid =
      !isReservedTransferCategory(modals.manCategory) &&
      finance.categories.some(
        (c) => c.type === modals.manType && c.name.toLowerCase() === modals.manCategory.toLowerCase()
      );
    if (!categoryIsValid) {
      modals.showAlert(
        'Choose a Category',
        `Please pick a ${modals.manType} category for this transaction.`,
        undefined,
        'warning'
      );
      return;
    }

    const trimmedTime = (modals.manTime || '').trim();
    if (!/^([01]?\d|2[0-3]):[0-5]\d$/.test(trimmedTime)) {
      showAlert(
        'Invalid Time',
        'Please enter a valid 24-hour time in HH:MM format (e.g. 09:30 or 18:45).',
        undefined,
        'warning'
      );
      return;
    }
    const [timeHours, timeMinutes] = trimmedTime.split(':');
    const normalizedTime = `${timeHours.padStart(2, '0')}:${timeMinutes}`;
    if (normalizedTime !== modals.manTime) {
      modals.setManTime(normalizedTime);
    }

    // Resolve target account strictly matching the selected transaction currency
    let targetWallet = finance.wallets.find((w) => w.id === modals.selectedWalletId);
    if (!targetWallet || targetWallet.currency !== modals.manCurrency) {
      const matching = finance.wallets.find((w) => w.currency === modals.manCurrency);
      if (matching) {
        targetWallet = matching;
        modals.setSelectedWalletId(matching.id);
      }
    }

    if (!targetWallet) {
      modals.showAlert(
        'Account Required',
        `Please create a ${modals.manCurrency} account first to record this transaction.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Create Account',
            onPress: () => modals.openAddAccountModal(modals.manCurrency, 'manual'),
          },
        ],
        'warning'
      );
      return;
    }

    const finalWalletId = targetWallet.id;
    const validPocket = finance.pockets.find(
      (p) => p.id === modals.selectedPocketId && p.walletId === finalWalletId
    );
    const finalPocketId = validPocket ? validPocket.id : '';

    const oldTx = modals.editingTransaction;
    const eps = targetWallet.currency === 'USD' ? 0.0001 : 0;
    const newWalletDelta = modals.manType === 'expense' ? -parsedAmount : parsedAmount;
    const revertOldDelta = oldTx ? (oldTx.type === 'expense' ? oldTx.amount : -oldTx.amount) : 0;

    // A pocket can never drop below zero (crediting back the edited tx's own delta on the same pocket)
    if (validPocket) {
      const samePocket = Boolean(
        oldTx && oldTx.walletId === finalWalletId && (oldTx.pocketId || '') === validPocket.id
      );
      const effectivePocketBal = validPocket.balance + (samePocket ? revertOldDelta : 0);
      const projectedPocketBal = effectivePocketBal + newWalletDelta;
      if (projectedPocketBal < -eps) {
        modals.showAlert(
          'Not Enough Pocket Funds',
          `"${validPocket.name}" only has ${formatCurrency(Math.max(0, effectivePocketBal), targetWallet.currency, privacyMode)} available. Release funds from this pocket first or choose another pocket.`,
          undefined,
          'warning'
        );
        return;
      }
    }

    const sameWallet = Boolean(oldTx && oldTx.walletId === finalWalletId);
    const effectiveWalletBeforeNew = targetWallet.balance + (sameWallet ? revertOldDelta : 0);
    const projectedWalletBal = effectiveWalletBeforeNew + newWalletDelta;

    const currentAllocated = finance.pockets
      .filter((p) => p.walletId === finalWalletId)
      .reduce((sum, p) => sum + p.balance, 0);
    const oldPocketRevertForAllocated =
      sameWallet && oldTx?.pocketId ? revertOldDelta : 0;
    const newPocketImpactForAllocated = validPocket ? newWalletDelta : 0;
    const projectedAllocated = Math.max(
      0,
      currentAllocated + oldPocketRevertForAllocated + newPocketImpactForAllocated
    );

    // Enforce `wallet.balance >= sum(pockets)`: neither Main Balance spending nor editing/crediting
    // a pocket may leave sum(pockets) > wallet.balance.
    if (projectedAllocated > 0 && projectedWalletBal < projectedAllocated - eps) {
      if (validPocket) {
        if (newPocketImpactForAllocated > 0) {
          modals.showAlert(
            'Negative Main Balance',
            `${targetWallet.name} has a negative Main Balance. Settle the Main Balance deficit before adding funds into "${validPocket.name}".`,
            undefined,
            'warning'
          );
          return;
        }
        modals.showAlert(
          'Not Enough Unallocated Funds',
          `This change would leave ${targetWallet.name} with less balance than the ${formatCurrency(projectedAllocated, targetWallet.currency, privacyMode)} reserved in pockets. Release pocket funds first.`,
          undefined,
          'warning'
        );
        return;
      } else {
        const maxUnallocated = Math.max(
          0,
          effectiveWalletBeforeNew - Math.max(0, currentAllocated + oldPocketRevertForAllocated)
        );
        modals.showAlert(
          'Not Enough Unallocated Funds',
          `Only ${formatCurrency(maxUnallocated, targetWallet.currency, privacyMode)} is unallocated in ${targetWallet.name} because ${formatCurrency(projectedAllocated, targetWallet.currency, privacyMode)} is reserved in pockets. Select a pocket or release pocket funds first.`,
          undefined,
          'warning'
        );
        return;
      }
    }

    const persistTransaction = async () => {
      if (savingManualTxRef.current) return;
      savingManualTxRef.current = true;
      try {
        AppHaptics.heavy();
        const txCurrency = modals.manCurrency;
        const txTimestamp = buildLocalTimestamp(modals.manDate, normalizedTime);

        if (modals.editingTransaction) {
          await updateTransaction(modals.editingTransaction.id, {
            walletId: finalWalletId,
            pocketId: finalPocketId,
            merchantName: modals.manMerchant.trim(),
            category: modals.manCategory,
            type: modals.manType,
            amount: parsedAmount,
            currency: txCurrency,
            timestamp: txTimestamp,
            paymentMethod: modals.manMethod,
            notes: modals.manNotes.trim(),
            isLent: modals.manIsLent,
            lentTo: modals.manIsLent ? modals.manLentTo.trim() : '',
          });
        } else {
          await insertTransactionWithItems(
            {
              walletId: finalWalletId,
              pocketId: finalPocketId,
              merchantName: modals.manMerchant.trim(),
              category: modals.manCategory,
              type: modals.manType,
              amount: parsedAmount,
              currency: txCurrency,
              taxAmount: 0,
              discountAmount: 0,
              timestamp: txTimestamp,
              paymentMethod: modals.manMethod,
              notes: modals.manNotes.trim(),
              isLent: modals.manIsLent,
              lentTo: modals.manIsLent ? modals.manLentTo.trim() : '',
            },
            []
          );
        }

        const wasCreatingOrDuplicating = !modals.editingTransaction;
        modals.handleCloseManualModal();
        if (wasCreatingOrDuplicating) {
          modals.setSelectedTx(null);
        }
        await finance.loadData();
        AppHaptics.success();
      } catch (err: any) {
        modals.showAlert('Error', toUserFriendlyErrorMessage(err, 'database'), undefined, 'error');
      } finally {
        savingManualTxRef.current = false;
      }
    };

    // Warn (but let the user decide) when an expense pushes the account balance negative
    if (modals.manType === 'expense' && projectedWalletBal < -eps) {
      modals.showAlert(
        'Balance Will Go Negative',
        `${targetWallet.name} has ${formatCurrency(effectiveWalletBeforeNew, targetWallet.currency, privacyMode)} available. Saving this expense will make the balance negative.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Save Anyway', style: 'destructive', onPress: () => { persistTransaction(); } },
        ],
        'confirm'
      );
      return;
    }

    await persistTransaction();
  };

  const handleOpenSettings = useCallback(() => {
    setSettingsModalVisible(true);
  }, [setSettingsModalVisible]);

  const handleSelectTrackerPeriod = useCallback(
    (periodKey: string) => {
      setSelectedMonth(periodKey);
      setHistoryMonth(periodKey);
      setHistoryDateFrom('');
      setHistoryDateTo('');
    },
    [setSelectedMonth]
  );

  const handleOpenTransactionSheet = useCallback(() => {
    setTransactionSheetVisible(true);
  }, []);

  const handleCloseTransactionSheet = useCallback(() => {
    setTransactionSheetVisible(false);
  }, []);

  const handleOpenNfcEmoney = useCallback(() => {
    setNfcModalVisible(true);
  }, []);

  const handleCloseNfcEmoney = useCallback(() => {
    setNfcModalVisible(false);
  }, []);

  const handleOpenOverviewMonthPicker = useCallback(() => {
    openMonthPicker('overview');
  }, [openMonthPicker]);

  const handleOpenTransferModal = useCallback(
    (preferredWallet?: Wallet) => {
      setEditingTransfer(null);
      setTransferInitialFromWalletId(preferredWallet?.id || '');
      setTransferModalVisible(true);
    },
    [setEditingTransfer, setTransferInitialFromWalletId, setTransferModalVisible]
  );

  const handleCloseTransferModal = useCallback(() => {
    closeTransferModal();
  }, [closeTransferModal]);

  const handleEditFromTxDetail = useCallback(
    (tx: Transaction) => {
      if (tx.investmentAssetId) {
        const depositTx = classifyDepositTransaction(tx);
        showAlert(
          depositTx ? 'Cannot Edit Deposit Entry' : 'Cannot Edit Investment Entry',
          depositTx
            ? 'Time deposit entries cannot be edited directly. Delete this entry or update the deposit in Portfolio.'
            : 'Buy/Sell investment entries cannot be edited as a transfer. Delete this entry (and update the asset manually in Portfolio) or edit the asset directly.',
          undefined,
          'info'
        );
        return;
      }

      const isTransfer = isTransferTransaction(tx);

      if (isTransfer) {
        const pairedTx = tx.transferPairId
          ? transactions.find((t) => t.id === tx.transferPairId)
          : undefined;
        const outTx = tx.type === 'expense' ? tx : pairedTx;
        const inTx = tx.type === 'income' ? tx : pairedTx;

        if (!outTx || !inTx) {
          showAlert(
            'Cannot Edit Transfer',
            'Only paired account transfers with both source and destination legs can be edited.',
            undefined,
            'warning'
          );
          return;
        }

        const cleanNotes = (outTx.notes || '')
          .split(/\s*•\s*/)
          .map((part) => part.trim())
          .filter(
            (part) =>
              part.length > 0 &&
              !/^Converted\s+(to|from)\s+(USD|IDR)$/i.test(part) &&
              !/^Rate:\s*1\s*USD\s*=/i.test(part) &&
              !/^Transfer\s+(to|from)\s+/i.test(part)
          )
          .join(' • ');

        openEditTransfer({
          txId: tx.id,
          fromWalletId: outTx.walletId,
          toWalletId: inTx.walletId,
          fromPocketId: outTx.pocketId || '',
          toPocketId: inTx.pocketId || '',
          amount: Math.abs(outTx.amount),
          targetAmount: Math.abs(inTx.amount),
          exchangeRate: outTx.exchangeRate || inTx.exchangeRate,
          notes: cleanNotes,
        });
        return;
      }

      handleStartEditTransaction(tx);
    },
    [transactions, showAlert, openEditTransfer, handleStartEditTransaction]
  );

  const handleCloseSettingsModal = useCallback(() => {
    setSettingsModalVisible(false);
  }, [setSettingsModalVisible]);

  const handleOpenAccountDetail = useCallback((w: Wallet) => {
    setSelectedWalletId(w.id);
    openAccountDetail(w);
  }, [setSelectedWalletId, openAccountDetail]);

  const handleOpenAccountInTracker = useCallback(
    (w: Wallet) => {
      modals.closeAccountDetail();
      setSearchQuery('');
      setHistoryFilter('all');
      setHistoryCategory('all');
      setHistoryLentFilter('all');
      setHistoryPaymentMethod('all');
      setHistoryDateFrom('');
      setHistoryDateTo('');
      setSelectedMonth('all');
      setHistoryMonth('all');
      setHistoryWalletId(w.id);
      setHistoryPocketId('all');
      handleSelectTab('tracker');
    },
    [modals, setSelectedMonth, handleSelectTab]
  );

  const handleOpenAddAccount = useCallback(() => {
    openAddAccountModal('IDR', 'none');
  }, [openAddAccountModal]);

  const handleSelectTransaction = useCallback((tx: Transaction) => {
    setSelectedTx(tx);
  }, [setSelectedTx]);

  const handleOpenManageOrder = useCallback(() => {
    setManageOrderModalVisible(true);
  }, [setManageOrderModalVisible]);

  const handleOpenTrackerMonthPicker = useCallback(() => {
    openMonthPicker('analytics');
  }, [openMonthPicker]);

  const handleOpenSetBudget = useCallback(() => {
    openSetBudget();
  }, [openSetBudget]);

  const handleClearSearch = useCallback(() => setSearchQuery(''), []);
  const handleResetAllHistoryFilters = useCallback(() => {
    setSearchQuery('');
    setHistoryFilter('all');
    setHistoryCategory('all');
    setHistoryMonth('all');
    setSelectedMonth('all');
    setHistoryLentFilter('all');
    setHistoryWalletId('all');
    setHistoryPocketId('all');
    setHistoryPaymentMethod('all');
    setHistoryDateFrom('');
    setHistoryDateTo('');
  }, [setSelectedMonth]);

  const handleSplashFinish = useCallback(() => {
    setSplashFinished(true);
  }, []);

  const handleAppUnlock = useCallback(() => {
    setIsAppLocked(false);
  }, []);

  useEffect(() => {
    // Sembunyikan native splash bawaan OS begitu komponen React siap
    SplashScreen.hideAsync().catch(() => {});
  }, []);

  const appResourcesReady = fontsReady && (!finance.loading || finance.initialAppReady);
  if (!splashFinished || !appResourcesReady) {
    return (
      <AnimatedSplashScreen
        minDurationMs={1000}
        ready={appResourcesReady}
        onAnimationFinish={handleSplashFinish}
      />
    );
  }

  return (
    <View style={styles.appRoot}>
      <View
        style={[styles.mainWrapper, { paddingTop: Math.max(insets.top, 14) }]}
        accessibilityElementsHidden={isAppLocked}
        importantForAccessibility={isAppLocked ? 'no-hide-descendants' : 'auto'}
      >
        <StatusBar barStyle="dark-content" />

        {/* Top App Bar */}
        <AppHeader
          privacyMode={privacyMode}
          onTogglePrivacy={handleTogglePrivacy}
          onOpenSettings={handleOpenSettings}
        />

        {/* Persistent 3-Tab Screens (Tracker · Home · Portfolio) with silky cross-fade & slide */}
        <View style={styles.tabsArea}>
          {visitedTabs.tracker && (
            <AnimatedTabPane active={activeTab === 'tracker'} direction={tabDirection}>
              <TrackerTab
                transactions={filteredTransactions}
                allTransactions={transactions}
                activeCurrency={finance.activeCurrency}
                exchangeRate={finance.exchangeRate}
                privacyMode={privacyMode}
                selectedMonth={finance.selectedMonth}
                budgetMonthKey={finance.budgetMonthKey}
                monthlyBudget={finance.monthlyBudget}
                billingCycle={finance.billingCycle}
                searchQuery={searchQuery}
                historyFilter={historyFilter}
                historyCategory={historyCategory}
                historyMonth={historyMonth}
                historyLentFilter={historyLentFilter}
                historyWalletId={historyWalletId}
                historyPocketId={historyPocketId}
                historyPaymentMethod={historyPaymentMethod}
                historyDateFrom={historyDateFrom}
                historyDateTo={historyDateTo}
                wallets={finance.wallets}
                pockets={finance.pockets}
                filterWallets={finance.wallets}
                filterPockets={finance.pockets}
                availablePaymentMethods={availablePaymentMethods}
                outstandingLentCount={finance.outstandingLentSummary.count}
                outstandingLentTotal={finance.outstandingLentSummary.totalOutstanding}
                availableCategories={finance.availableCategories}
                availableExpenseCategories={finance.availableExpenseCategories}
                availableIncomeCategories={finance.availableIncomeCategories}
                availableMonths={finance.availableMonths}
                onSelectPeriod={handleSelectTrackerPeriod}
                onOpenMonthPicker={handleOpenTrackerMonthPicker}
                onOpenSetBudget={handleOpenSetBudget}
                onOpenAccountDetail={handleOpenAccountDetail}
                onChangeSearch={setSearchQuery}
                onClearSearch={handleClearSearch}
                onChangeFilter={handleHistoryFilterChange}
                onChangeCategory={setHistoryCategory}
                onChangeMonth={handleSelectTrackerPeriod}
                onChangeLentFilter={handleChangeLentFilter}
                onChangeWalletId={setHistoryWalletId}
                onChangePocketId={setHistoryPocketId}
                onChangePaymentMethod={setHistoryPaymentMethod}
                onChangeDateFrom={setHistoryDateFrom}
                onChangeDateTo={setHistoryDateTo}
                onResetAllFilters={handleResetAllHistoryFilters}
                onOpenManualModal={handleOpenManualTransaction}
                onSelectionModeChange={setHistorySelectionActive}
                onSelectTransaction={handleSelectTransaction}
                onDeleteTransactionsBatch={handleDeleteTransactionsBatch}
                onBatchRenameMerchant={finance.handleBatchRenameMerchant}
                getCategoryIconName={getCategoryIconName}
              />
            </AnimatedTabPane>
          )}

          {visitedTabs.home && (
            <AnimatedTabPane active={activeTab === 'home'} direction={tabDirection}>
              <ScrollView
                style={styles.tabScroll}
                contentContainerStyle={[styles.scrollBody, { paddingBottom: insets.bottom + 148 }]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
              >
                <OverviewTab
                  wallets={finance.wallets}
                  transactions={finance.transactions}
                  dailyRoutines={finance.dailyRoutines}
                  allocationPlans={finance.allocationPlans}
                  exchangeRate={finance.exchangeRate}
                  privacyMode={privacyMode}
                  selectedMonth={finance.selectedMonth}
                  billingCycle={finance.billingCycle}
                  availableMonths={finance.availableMonths}
                  onSelectMonth={handleSelectTrackerPeriod}
                  onOpenMonthPicker={handleOpenOverviewMonthPicker}
                  onOpenCreateRoutine={modals.openCreateRoutine}
                  onOpenEditRoutine={modals.openEditRoutine}
                  onOpenRunRoutine={modals.openRunRoutine}
                  onCreateAllocationPlan={openCreateAllocationPlan}
                  onSelectAllocationPlan={openAllocationPlanDetail}
                  onEditAllocationPlan={openEditAllocationPlan}
                  onOpenAccountDetail={handleOpenAccountDetail}
                  onOpenAddAccount={handleOpenAddAccount}
                  onImportStatement={handlePickStatementForTab}
                  onOpenManageOrder={handleOpenManageOrder}
                />
              </ScrollView>
            </AnimatedTabPane>
          )}

          {visitedTabs.portfolio && (
            <AnimatedTabPane active={activeTab === 'portfolio'} direction={tabDirection}>
              <ScrollView
                style={styles.tabScroll}
                contentContainerStyle={[styles.scrollBody, { paddingBottom: insets.bottom + 148 }]}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
              >
                <PortfolioTab
                  investmentAssets={finance.investmentAssets}
                  exchangeRate={finance.exchangeRate}
                  fxRatesToIdr={finance.fxRatesToIdr}
                  exchangeRateInfo={finance.exchangeRateInfo}
                  privacyMode={privacyMode}
                  onRefreshExchangeRate={finance.handleRefreshExchangeRate}
                  onAddInvestment={handleOpenAddInvestment}
                  onSelectInvestment={handleOpenInvestmentDetail}
                />
              </ScrollView>
            </AnimatedTabPane>
          )}
        </View>

        {/* Floating Bottom Navigation Bar + "Transaction" Action Pill */}
        <BottomTabBar
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          onOpenTransactionSheet={handleOpenTransactionSheet}
          hideTransactionButton={activeTab === 'tracker' && historySelectionActive}
          bottomInset={insets.bottom}
        />
      </View>

      {/* Floating "Transaction" Action Sheet */}
      <TransactionActionSheet
        visible={transactionSheetVisible}
        scanning={scanning}
        onManualEntry={handleOpenManualTransaction}
        onTransfer={handleOpenTransferModal}
        onScanReceipt={handleScanReceipt}
        onPickFromGallery={handlePickFromGallery}
        onImportStatement={handlePickStatementForTab}
        onCheckEmoney={handleOpenNfcEmoney}
        onClose={handleCloseTransactionSheet}
      />

      {/* Standalone Read-Only NFC E-Money Balance Checker */}
      <NfcEmoneyModal
        visible={nfcModalVisible}
        onClose={handleCloseNfcEmoney}
      />

      {/* Scanning Receipt In-Progress Custom Modal */}
      <ScanningReceiptModal
        visible={scanning}
        mode={scanningMode}
        onCancel={handleCancelScan}
      />

      {/* Modal 1: Review Scanned Receipt */}
      <ReviewReceiptModal
        visible={modals.reviewModalVisible}
        extractedData={modals.extractedData}
        receiptImageUri={modals.scannedReceiptImageUri}
        wallets={finance.wallets}
        pockets={finance.pockets}
        categories={finance.categories}
        selectedWalletId={modals.selectedWalletId}
        selectedPocketId={modals.selectedPocketId}
        activeCurrency={finance.activeCurrency}
        privacyMode={privacyMode}
        onSelectWallet={modals.setSelectedWalletId}
        onSelectPocket={modals.setSelectedPocketId}
        onOpenAddAccount={() => modals.openAddAccountModal(modals.extractedData?.currency || finance.activeCurrency, 'review')}
        onOpenAddPocket={() => modals.openAddPocketModal('review')}
        onConfirm={handleSaveScanTransaction}
        onClose={modals.closeReviewModal}
      />

      {/* Modal 1b: Review & Import Bank e-Statement */}
      <ReviewStatementModal
        visible={modals.reviewStatementModalVisible}
        statementData={modals.statementData}
        wallets={finance.wallets}
        categories={finance.categories}
        existingTransactions={finance.transactions}
        selectedWalletId={modals.statementTargetWalletId}
        isAutoMatched={modals.statementWalletAutoMatched}
        privacyMode={privacyMode}
        onSelectWallet={modals.setStatementTargetWalletId}
        onOpenAddAccount={(prefillName, prefillCurrency, prefillNumber) => {
          modals.openAddAccountModal(
            prefillCurrency || finance.activeCurrency,
            'statement',
            modals.statementData?.accountType || 'Bank'
          );
          if (prefillName) modals.setNewAccName(prefillName);
          if (prefillNumber) modals.setNewAccNumber(prefillNumber);
        }}
        onConfirmImport={handleConfirmImportStatement}
        onClose={modals.closeReviewStatement}
        getCategoryIconName={finance.getCategoryIconName}
      />

      {/* Modal 1c: Create / Edit Daily Routine */}
      <RoutineModal
        visible={modals.routineModalVisible}
        routine={modals.editingRoutine}
        wallets={finance.wallets}
        pockets={finance.pockets}
        categories={finance.categories}
        activeCurrency={finance.activeCurrency}
        privacyMode={privacyMode}
        exchangeRate={finance.exchangeRate}
        getCategoryIconName={getCategoryIconName}
        onSave={finance.handleSaveRoutine}
        onDelete={finance.handleDeleteRoutine}
        onClose={modals.closeRoutineModal}
      />

      {/* Modal 1d: 1-Tap Run Daily Routine */}
      <RunRoutineModal
        visible={modals.runRoutineModalVisible}
        routine={
          modals.activeRunRoutine
            ? finance.dailyRoutines.find((r) => r.id === modals.activeRunRoutine?.id) ||
              modals.activeRunRoutine
            : null
        }
        wallets={finance.wallets}
        pockets={finance.pockets}
        privacyMode={privacyMode}
        getCategoryIconName={getCategoryIconName}
        onRun={finance.handleRunRoutine}
        onEditRoutine={(r) => modals.openEditRoutine(r, true)}
        onClose={modals.closeRunRoutine}
      />

      {/* Modal 8: Account Details & Unified Sub-Pockets Breakdown */}
      <AccountDetailModal
        wallet={currentViewingWallet}
        pockets={currentViewingPockets}
        transactions={currentViewingTransactions}
        privacyMode={privacyMode}
        onRenameWallet={finance.handleRenameWallet}
        onAdjustWalletBalance={finance.handleAdjustWalletBalance}
        onReconcileWalletBalance={finance.handleReconcileWalletBalance}
        onImportStatement={(w) => handlePickStatement(w)}
        onOpenManualForWallet={handleOpenManualForWallet}
        onOpenTransferFromWallet={handleOpenTransferModal}
        onRenamePocket={finance.handleRenamePocket}
        onOpenAddPocket={modals.openAddPocketForWallet}
        onAdjustPocket={modals.openAdjustPocketFromDetail}
        onDirectAdjustPocketBalance={async (pocketId, newBal) => {
          const pocket = finance.pockets.find((p) => p.id === pocketId);
          if (pocket) {
            await finance.handleDirectAdjustPocketBalance(pocket, newBal);
          }
        }}
        onDeletePocket={finance.handleDeletePocket}
        onSelectTransaction={(tx) => modals.setSelectedTx(tx)}
        onOpenInTracker={handleOpenAccountInTracker}
        onDeleteWallet={(w) => finance.handleDeleteAccount(w, () => modals.closeAccountDetail())}
        getCategoryIconName={finance.getCategoryIconName}
        onClose={modals.closeAccountDetail}
      />

      {/* Modal 8b: Investment & Foreign Currency Holding Detail (Detail-First) */}
      <InvestmentDetailModal
        asset={currentViewingInvestment}
        allAssets={finance.investmentAssets}
        investmentSnapshots={finance.investmentSnapshots}
        transactions={finance.transactions}
        wallets={finance.wallets}
        exchangeRate={finance.exchangeRate}
        fxRatesToIdr={finance.fxRatesToIdr}
        exchangeRateInfo={finance.exchangeRateInfo}
        privacyMode={privacyMode}
        getCategoryIconName={finance.getCategoryIconName}
        onOpenTrade={handleOpenInvestmentTrade}
        onOpenDepositAction={handleOpenDepositAction}
        onQuickUpdateValue={finance.handleUpdateInvestmentValue}
        onEdit={handleOpenEditInvestment}
        onSelectTransaction={(tx) => modals.setSelectedTx(tx)}
        onRefreshExchangeRate={finance.handleRefreshExchangeRate}
        onClose={handleCloseInvestmentDetail}
      />

      {/* Modal 5: Transaction Detail */}
      {(() => {
        const latestSelectedTx = modals.selectedTx
          ? finance.transactions.find((t) => t.id === modals.selectedTx?.id) || modals.selectedTx
          : null;
        return (
          <TxDetailModal
            transaction={latestSelectedTx}
            categoryIcon={
              latestSelectedTx
                ? finance.getCategoryIconName(latestSelectedTx.category, latestSelectedTx.type, {
                    merchantName: latestSelectedTx.merchantName,
                    notes: latestSelectedTx.notes,
                  })
                : ''
            }
            pocketName={latestSelectedTx ? finance.getPocketName(latestSelectedTx.pocketId) : undefined}
            wallets={finance.wallets}
            pockets={finance.pockets}
            transactions={finance.transactions}
            privacyMode={privacyMode}
            onEdit={handleEditFromTxDetail}
            onDuplicate={modals.handleDuplicateTransaction}
            onDelete={(tx) => finance.handleDeleteTransaction(tx, () => modals.setSelectedTx(null))}
            onRecordRepayment={modals.openRecordRepayment}
            onRemoveReceiptPhoto={(txId) => finance.handleUpdateTransactionImage(txId, '')}
            onClose={() => modals.setSelectedTx(null)}
          />
        );
      })()}

      {/* Modal 9: Transfer Funds (stacks on top of TxDetailModal when editing a transfer) */}
      <TransferModal
        visible={modals.transferModalVisible}
        wallets={finance.wallets}
        pockets={finance.pockets}
        activeCurrency={finance.activeCurrency}
        privacyMode={privacyMode}
        initialExchangeRate={finance.exchangeRate}
        exchangeRateInfo={finance.exchangeRateInfo}
        onRefreshExchangeRate={finance.handleRefreshExchangeRate}
        onOpenAddAccount={handleOpenAddAccount}
        editingTransfer={modals.editingTransfer}
        initialFromWalletId={modals.transferInitialFromWalletId}
        onExecuteTransfer={finance.handleExecuteTransfer}
        onUpdateTransfer={finance.handleUpdateTransfer}
        onClose={handleCloseTransferModal}
      />

      {/* Modal 5b: Record Lent Repayment */}
      <RecordLentRepaymentModal
        visible={modals.repaymentModalVisible}
        parentTransaction={
          modals.repaymentParentTx
            ? finance.transactions.find((t) => t.id === modals.repaymentParentTx?.id) ||
              modals.repaymentParentTx
            : null
        }
        wallets={finance.wallets}
        getUnallocated={finance.getUnallocated}
        privacyMode={privacyMode}
        onClose={modals.closeRecordRepayment}
        onSubmit={async (params) => {
          await finance.handleRecordLentRepayment(params);
        }}
      />

      {/* Modal 2: Manual Transaction Input */}
      <ManualTxModal
        visible={modals.manualTxModalVisible}
        isEditing={!!modals.editingTransaction}
        editingTransaction={modals.editingTransaction}
        manMerchant={modals.manMerchant}
        manAmount={modals.manAmount}
        manCategory={modals.manCategory}
        manType={modals.manType}
        manCurrency={modals.manCurrency}
        manMethod={modals.manMethod}
        manDate={modals.manDate}
        manTime={modals.manTime}
        manNotes={modals.manNotes}
        privacyMode={privacyMode}
        wallets={finance.wallets}
        pockets={finance.pockets}
        categories={finance.categories}
        selectedWalletId={modals.selectedWalletId}
        selectedPocketId={modals.selectedPocketId}
        onChangeMerchant={modals.setManMerchant}
        onChangeAmount={modals.setManAmount}
        onChangeCategory={modals.setManCategory}
        onChangeType={handleChangeManType}
        onChangeCurrency={(c) => {
          // Changing the currency of an already saved transaction would silently
          // reinterpret its amount, so it is locked while editing.
          if (modals.editingTransaction && c !== modals.manCurrency) {
            modals.showAlert(
              'Currency Locked',
              'The currency of a saved transaction cannot be changed. Delete it and record a new one if the amount was in a different currency.',
              undefined,
              'info'
            );
            return;
          }
          const prevCurrency = modals.manCurrency;
          modals.setManCurrency(c);
          if (modals.manAmount) {
            modals.setManAmount(
              convertAmountInputForCurrency(modals.manAmount, prevCurrency, c, finance.exchangeRate)
            );
          }
          const firstMatching = finance.wallets.find((w) => w.currency === c);
          if (firstMatching) {
            modals.setSelectedWalletId(firstMatching.id);
          } else {
            modals.setSelectedWalletId('');
          }
          modals.setSelectedPocketId('');
        }}
        onChangeMethod={modals.setManMethod}
        onChangeDate={modals.setManDate}
        onChangeTime={modals.setManTime}
        onChangeNotes={modals.setManNotes}
        manIsLent={modals.manIsLent}
        manLentTo={modals.manLentTo}
        onChangeIsLent={modals.setManIsLent}
        onChangeLentTo={modals.setManLentTo}
        onSelectWallet={modals.setSelectedWalletId}
        onSelectPocket={modals.setSelectedPocketId}
        onOpenAddAccount={() => modals.openAddAccountModal(modals.manCurrency, 'manual')}
        onOpenAddPocket={() => modals.openAddPocketModal('manual')}
        onOpenCategoryManager={() => modals.openCategoryManager(modals.manType, true, 'manual')}
        onSave={handleSaveManualTransaction}
        onClose={modals.handleCloseManualModal}
      />

      {/* Modal 3: Create Account */}
      <NewAccountModal
        visible={modals.newAccountModalVisible}
        name={modals.newAccName}
        type={modals.newAccType}
        currency={modals.newAccCurrency}
        balance={modals.newAccBalance}
        accountNumber={modals.newAccNumber}
        cardSkin={modals.newAccCardSkin}
        privacyMode={privacyMode}
        onChangeName={modals.setNewAccName}
        onChangeType={modals.setNewAccType}
        onChangeBalance={modals.setNewAccBalance}
        onChangeAccountNumber={modals.setNewAccNumber}
        onChangeCardSkin={modals.setNewAccCardSkin}
        onCreate={async () => {
          const retModal = modals.returnModal;
          try {
            const createdId = await finance.handleCreateAccount({
              name: modals.newAccName,
              type: modals.newAccType,
              balance: modals.newAccBalance,
              currency: modals.newAccCurrency,
              accountNumber: modals.newAccNumber,
              cardSkin: modals.newAccCardSkin,
            });
            if (retModal === 'statement') {
              const stCurr = modals.statementData?.currency;
              if (!stCurr || modals.newAccCurrency === stCurr) {
                modals.setStatementTargetWalletId(createdId);
              }
            } else if (retModal === 'manual') {
              if (!modals.editingTransaction) {
                modals.setSelectedWalletId(createdId);
                modals.setSelectedPocketId('');
                if (modals.manCurrency !== modals.newAccCurrency) {
                  if (modals.manAmount) {
                    modals.setManAmount(
                      convertAmountInputForCurrency(
                        modals.manAmount,
                        modals.manCurrency,
                        modals.newAccCurrency,
                        finance.exchangeRate
                      )
                    );
                  }
                  modals.setManCurrency(modals.newAccCurrency);
                }
              } else if (modals.newAccCurrency === modals.manCurrency) {
                modals.setSelectedWalletId(createdId);
                modals.setSelectedPocketId('');
              }
            } else if (retModal === 'review') {
              if (!modals.extractedData?.currency || modals.newAccCurrency === modals.extractedData.currency) {
                modals.setSelectedWalletId(createdId);
                modals.setSelectedPocketId('');
              }
            } else {
              modals.setSelectedWalletId(createdId);
              modals.setSelectedPocketId('');
            }
            modals.closeAddAccountModal();
          } catch {
            // Handled inside handleCreateAccount
          }
        }}
        onClose={modals.closeAddAccountModal}
      />

      {/* Modal 4: Manage Categories */}
      <CategoryManagerModal
        visible={modals.categoryModalVisible}
        categories={finance.categories}
        activeType={modals.newCatType}
        showAddForm={modals.showAddCategoryForm}
        newCatName={modals.newCatName}
        newCatIcon={modals.newCatIcon}
        onChangeActiveType={modals.setNewCatType}
        onToggleAddForm={modals.setShowAddCategoryForm}
        onChangeName={modals.setNewCatName}
        onChangeIcon={modals.setNewCatIcon}
        onCreateCategory={async () => {
          const createdName = modals.newCatName.trim();
          const created = await finance.handleCreateCategory({
            name: modals.newCatName,
            type: modals.newCatType,
            icon: modals.newCatIcon,
          });
          // Keep the form intact when creation failed (duplicate / empty name)
          if (!created) return;
          if (modals.returnModal === 'manual' && modals.manType === modals.newCatType) {
            modals.setManCategory(createdName);
          }
          modals.setNewCatName('');
          modals.setShowAddCategoryForm(false);
        }}
        onSelectCategory={(cat) => {
          if (modals.returnModal === 'manual') {
            const ed = modals.editingTransaction;
            const isTypeLocked = Boolean(
              ed && (ed.lentParentTxId || (ed.lentRepaidAmount || 0) > 0)
            );
            if (isTypeLocked && cat.type !== modals.manType) {
              modals.showAlert(
                'Transaction Type Locked',
                'This linked loan or repayment transaction cannot switch between Expense and Income.',
                undefined,
                'info'
              );
              return;
            }
            modals.setManType(cat.type);
            modals.setManCategory(cat.name);
            modals.closeCategoryManager();
          }
        }}
        onDeleteCategory={finance.handleDeleteCategory}
        onUpdateCategory={finance.handleUpdateCategory}
        onClose={modals.closeCategoryManager}
      />

      {/* Modal 6: Create Pocket */}
      <NewPocketModal
        visible={modals.newPocketModalVisible}
        wallets={finance.wallets}
        selectedWalletId={modals.selectedWalletId}
        availableAmount={finance.getUnallocated(modals.selectedWalletId)}
        currency={
          finance.wallets.find((w) => w.id === modals.selectedWalletId)?.currency ||
          finance.activeCurrency
        }
        privacyMode={privacyMode}
        name={modals.newPocketName}
        balance={modals.newPocketBalance}
        target={modals.newPocketTarget}
        icon={modals.newPocketIcon}
        onSelectWallet={modals.setSelectedWalletId}
        onChangeName={modals.setNewPocketName}
        onChangeBalance={modals.setNewPocketBalance}
        onChangeTarget={modals.setNewPocketTarget}
        onChangeIcon={modals.setNewPocketIcon}
        onCreate={async () => {
          try {
            const createdId = await finance.handleCreatePocket({
              walletId: modals.selectedWalletId,
              name: modals.newPocketName,
              balance: modals.newPocketBalance,
              target: modals.newPocketTarget,
              icon: modals.newPocketIcon,
            });
            modals.setSelectedPocketId(createdId);
            modals.closeAddPocketModal();
          } catch {
            // Handled inside handleCreatePocket
          }
        }}
        onClose={modals.closeAddPocketModal}
      />

      {/* Modal 7: Adjust Pocket Funds */}
      {(() => {
        const liveAdjustPocket = modals.adjustPocketTarget
          ? finance.pockets.find((p) => p.id === modals.adjustPocketTarget?.id) ||
            modals.adjustPocketTarget
          : null;
        return (
          <AdjustPocketModal
            pocket={liveAdjustPocket}
            wallets={finance.wallets}
            pockets={finance.pockets}
            activeCurrency={finance.activeCurrency}
            privacyMode={privacyMode}
            mode={modals.adjustPocketMode}
            amount={modals.adjustPocketAmount}
            onChangeMode={modals.setAdjustPocketMode}
            onChangeAmount={modals.setAdjustPocketAmount}
            onConfirm={async () => {
              if (!liveAdjustPocket) return;
              const applied = await finance.handleAdjustPocket(
                liveAdjustPocket,
                modals.adjustPocketMode,
                modals.adjustPocketAmount
              );
              if (applied) modals.closeAdjustPocketModal();
            }}
            onClose={modals.closeAdjustPocketModal}
          />
        );
      })()}

      {/* Modal 10: Settings & Data Management */}
      <SettingsModal
        visible={modals.settingsModalVisible}
        onExportBackup={finance.handleExportBackup}
        onExportCSV={finance.handleExportCSV}
        onExportStatementPdf={() => finance.handleExportStatementPdf(finance.selectedMonth)}
        onImportBackup={async (jsonString) => {
          await finance.handleImportBackup(jsonString);
          await reloadPrivacyMode();
          setUndoSnapshot(await checkPreRestoreSnapshot());
        }}
        onWipeAllData={async () => {
          const verified = await requestSecurityReauth(
            'Confirm identity to wipe all data',
            'Wipe All Data'
          );
          if (!verified) return false;
          await finance.handleWipeAllData();
          await reloadPrivacyMode();
          setIsAppLocked(false);
          setUndoSnapshot(await checkPreRestoreSnapshot());
          return true;
        }}
        canUndoRestore={undoSnapshot.available}
        undoRestoreReason={undoSnapshot.reason}
        onUndoRestore={async () => {
          await finance.handleUndoRestore();
          await reloadPrivacyMode();
          setUndoSnapshot(await checkPreRestoreSnapshot());
        }}
        exchangeRate={finance.exchangeRate}
        exchangeRateInfo={finance.exchangeRateInfo}
        onRefreshExchangeRate={finance.handleRefreshExchangeRate}
        isLockEnabled={finance.lockSettings.isLockEnabled}
        isBiometricsEnabled={finance.lockSettings.isBiometricsEnabled}
        biometricType={finance.biometricCaps.biometricType}
        onToggleLock={handleToggleLock}
        onChangePin={handleChangePin}
        onToggleBiometrics={handleToggleBiometricsGuarded}
        billingCycle={finance.billingCycle}
        onChangeBillingCycle={finance.handleSaveBillingCycle}
        appVersion={APP_VERSION}
        onClose={handleCloseSettingsModal}
      />

      {/* Modal 10b: Add / Edit Investment or Foreign Currency Asset */}
      <InvestmentModal
        visible={investmentModalVisible}
        asset={editingInvestment}
        initialType={investmentInitialType}
        initialFxCode={investmentInitialFxCode}
        wallets={finance.wallets}
        pockets={finance.pockets}
        transactions={finance.transactions}
        getUnallocated={finance.getUnallocated}
        initialExchangeRate={finance.exchangeRate}
        fxRatesToIdr={finance.fxRatesToIdr}
        onRefreshExchangeRate={finance.handleRefreshExchangeRate}
        activeCurrency={finance.activeCurrency}
        privacyMode={privacyMode}
        onSave={finance.handleSaveInvestmentAsset}
        onCreateAndBuy={finance.handleCreateAndBuyInvestment}
        onDelete={async (id, options) => {
          const ok = await finance.handleDeleteInvestmentAsset(id, options);
          if (ok && viewingInvestmentId === id) {
            setViewingInvestmentId(null);
          }
          return ok;
        }}
        onClose={handleCloseInvestmentModal}
      />

      {/* Modal 10c: Buy / Sell Investment or Foreign Currency Asset */}
      <InvestmentTradeModal
        visible={tradeModalVisible}
        asset={
          tradeAsset
            ? finance.investmentAssets.find((a) => a.id === tradeAsset.id) || tradeAsset
            : null
        }
        initialAction={tradeAction}
        wallets={finance.wallets}
        pockets={finance.pockets}
        getUnallocated={finance.getUnallocated}
        initialExchangeRate={finance.exchangeRate}
        fxRatesToIdr={finance.fxRatesToIdr}
        onRefreshExchangeRate={finance.handleRefreshExchangeRate}
        privacyMode={privacyMode}
        onExecute={finance.handleExecuteInvestmentTrade}
        onClose={handleCloseInvestmentTrade}
      />

      {/* Modal 10d: Time Deposit Disburse / Rollover (ARO / ARO+) */}
      <DepositActionModal
        visible={depositActionVisible}
        asset={
          depositActionAsset
            ? finance.investmentAssets.find((a) => a.id === depositActionAsset.id) || depositActionAsset
            : null
        }
        initialMode={depositActionMode}
        wallets={finance.wallets}
        pockets={finance.pockets}
        getUnallocated={finance.getUnallocated}
        privacyMode={privacyMode}
        onDisburse={async (params) => {
          const res = await finance.handleDisburseDeposit(params);
          if (res && viewingInvestmentId === params.assetId) {
            setViewingInvestmentId(null);
          }
          return res;
        }}
        onRollover={finance.handleRolloverDeposit}
        onClose={handleCloseDepositAction}
      />

      {/* Modal 11: Month / Calendar Picker */}
      <MonthPickerModal
        visible={modals.monthPickerVisible}
        selectedMonth={modals.monthPickerTarget === 'history' ? historyMonth : finance.selectedMonth}
        availableMonths={finance.availableMonths}
        currentPeriodKey={finance.currentPeriodKey}
        showAllOption={true}
        onSelectMonth={(monthKey) => {
          handleSelectTrackerPeriod(monthKey);
        }}
        onClose={modals.closeMonthPicker}
      />

      {/* Modal 12: Monthly Budget Limit (Category Budgets with Auto-Total) */}
      <SetBudgetModal
        visible={modals.setBudgetModalVisible}
        activeCurrency={finance.activeCurrency}
        selectedMonth={finance.budgetMonthKey}
        billingCycle={finance.billingCycle}
        currentBudget={finance.monthlyBudget}
        categoryBudgets={finance.categoryBudgets}
        categories={finance.categories}
        privacyMode={privacyMode}
        onSaveCategoryBudgets={finance.handleSaveCategoryBudgets}
        onCopyPrevMonth={finance.handleCopyPrevMonthBudgets}
        onRemove={finance.handleRemoveBudget}
        onClose={modals.closeSetBudget}
      />

      {/* Modal 13a: Allocation Plan Breakdown Detail Sheet */}
      <AllocationPlanDetailModal
        visible={modals.allocationPlanDetailVisible}
        plan={
          modals.viewingAllocationPlan
            ? finance.allocationPlans.find((p) => p.id === modals.viewingAllocationPlan?.id) ||
              modals.viewingAllocationPlan
            : null
        }
        activeCurrency={finance.activeCurrency}
        privacyMode={privacyMode}
        onEdit={(plan) => modals.openEditAllocationPlan(plan, true)}
        onDuplicate={async (plan) => {
          const duplicated = await finance.handleDuplicateAllocationPlan(plan);
          if (duplicated) {
            modals.closeAllocationPlanDetail();
          }
        }}
        onApply={(plan) => modals.openApplyPlan(plan, true)}
        onClose={modals.closeAllocationPlanDetail}
      />

      {/* Modal 13: Allocation Strategy & Plans */}
      <AllocationPlanModal
        visible={modals.allocationPlanModalVisible}
        activeCurrency="IDR"
        plan={modals.selectedAllocationPlan}
        privacyMode={privacyMode}
        onSave={async (plan) => {
          const ok = await finance.handleSaveAllocationPlan(plan);
          if (ok) modals.closeAllocationPlan();
        }}
        onDuplicate={async (plan) => {
          const dup = await finance.handleDuplicateAllocationPlan(plan);
          if (dup) modals.closeAllocationPlan({ skipReturn: true });
        }}
        onDelete={async (planId) => {
          const ok = await finance.handleDeleteAllocationPlan(planId);
          if (ok) modals.closeAllocationPlan({ skipReturn: true });
        }}
        onClose={() => modals.closeAllocationPlan()}
      />

      {/* Modal 13b: Apply Allocation Plan to Pockets */}
      <ApplyAllocationPlanModal
        visible={modals.applyPlanModalVisible}
        plan={modals.selectedApplyPlan}
        wallets={finance.wallets}
        pockets={finance.pockets}
        getUnallocated={finance.getUnallocated}
        privacyMode={privacyMode}
        onApply={async (walletId, distributions) => {
          const ok = await finance.handleApplyAllocationPlan(walletId, distributions);
          if (ok) {
            modals.closeApplyPlan({ skipReturn: true });
          }
          return ok;
        }}
        onClose={() => modals.closeApplyPlan()}
      />

      {/* Modal 14: Manage Account Order */}
      <ManageAccountOrderModal
        visible={modals.manageOrderModalVisible}
        wallets={finance.wallets}
        privacyMode={privacyMode}
        onSaveOrder={async (orderedWallets) => {
          await finance.handleUpdateWalletsOrder(orderedWallets.map((w) => w.id));
        }}
        onClose={() => modals.setManageOrderModalVisible(false)}
      />

      {/* Modal 15: PIN Setup & Security Configuration */}
      <PinSetupModal
        visible={pinSetupVisible}
        mode={pinModalMode}
        hasExistingPin={finance.lockSettings.hasPin}
        title={pinModalMeta.title}
        subtitle={pinModalMeta.subtitle}
        onSuccess={handlePinModalSuccess}
        onClose={handlePinModalClose}
      />

      {/* Custom Global Alert Dialog (portaled into OverlayHost) */}
      <CustomAlertModal
        visible={modals.alertConfig.visible}
        alertId={modals.alertConfig.id}
        title={modals.alertConfig.title}
        message={modals.alertConfig.message}
        buttons={modals.alertConfig.buttons}
        type={modals.alertConfig.type}
        onClose={modals.hideAlert}
      />

      {/* Portal Host for stacked alerts, scanner overlay, and nested sheet pickers */}
      <OverlayHost />

      {/* Transient Privacy Curtain shown in OS App Switcher / Recent Apps previews */}
      {isAppInactive && !isAppLocked && (lockSettings.isLockEnabled || privacyMode) ? (
        <View pointerEvents="none" style={styles.privacyCurtain}>
          <View style={styles.privacyCurtainIconBox}>
            <ShieldCheck size={28} color={Palette.primary} />
          </View>
          <Text style={styles.privacyCurtainTitle}>REKA</Text>
          <Text style={styles.privacyCurtainSub}>Financial information hidden</Text>
        </View>
      ) : null}

      {/* Fullscreen App Lock Screen (rendered last so it covers any active sheet or alert) */}
      <AppLockScreen
        visible={isAppLocked}
        isAppActive={isAppActive}
        biometricsEnabled={finance.lockSettings.isBiometricsEnabled}
        biometricType={finance.biometricCaps.biometricType}
        onUnlock={handleAppUnlock}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
    backgroundColor: Palette.canvas,
  },
  mainWrapper: {
    flex: 1,
    backgroundColor: Palette.canvas,
  },
  tabsArea: {
    flex: 1,
    position: 'relative',
    zIndex: 1,
    elevation: 0,
    overflow: 'hidden',
  },
  tabScroll: {
    flex: 1,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  privacyCurtain: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 999990,
    elevation: 999990,
    backgroundColor: Palette.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  privacyCurtainIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  privacyCurtainTitle: {
    ...Typography.heading,
    color: Palette.ink,
    letterSpacing: 1,
  },
  privacyCurtainSub: {
    ...Typography.caption,
    color: Palette.muted,
    marginTop: 4,
  },
});
