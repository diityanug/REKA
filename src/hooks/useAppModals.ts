import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Keyboard } from 'react-native';
import {
  Wallet,
  Pocket,
  Transaction,
  AllocationPlan,
  RoutineBundle,
  CurrencyType,
  AccountType,
  TransactionType,
  ReturnModalType,
  ExtractedReceiptData,
} from '../types';
import { ExtractedStatementData } from '../services/statementScanner';
import { EditingTransferData } from '../components/modals/TransferModal';
import { AlertButton, AlertType } from '../components/CustomAlertModal';
import { AppHaptics } from '../utils/haptics';
import { deleteTempCacheUri } from '../utils/fileStorage';
import {
  getTodayDateStr,
  getCurrentTimeStr,
  getDateStrFromTimestamp,
  getTimeStrFromTimestamp,
  formatCurrencyNumberForInput,
} from '../utils/formatters';

export function useAppModals() {
  // Alert dialog state
  const alertSeq = useRef(0);
  const [alertConfig, setAlertConfig] = useState<{
    visible: boolean;
    id: string;
    title: string;
    message?: string;
    buttons?: AlertButton[];
    type?: AlertType;
  }>({
    visible: false,
    id: '',
    title: '',
  });

  const showAlert = useCallback(
    (
      title: string,
      message?: string,
      buttons?: AlertButton[],
      type: AlertType = 'info'
    ) => {
      alertSeq.current += 1;
      setAlertConfig({
        visible: true,
        id: `alert_${alertSeq.current}`,
        title,
        message,
        buttons: buttons || [{ text: 'OK', style: 'default' }],
        type,
      });
    },
    []
  );

  // Only close the dialog that is actually on screen; a chained alert stays open
  const hideAlert = useCallback((alertId?: string) => {
    setAlertConfig((prev) => {
      if (alertId && prev.id !== alertId) return prev;
      return { ...prev, visible: false };
    });
  }, []);

  // Modal Return State (prevents stacking multiple Modals)
  const [returnModal, setReturnModal] = useState<ReturnModalType>('none');

  // Settings & Reorder
  const [settingsModalVisible, setSettingsModalVisible] = useState<boolean>(false);
  const [manageOrderModalVisible, setManageOrderModalVisible] = useState<boolean>(false);

  // Transfer
  const [transferModalVisible, setTransferModalVisible] = useState<boolean>(false);
  const [editingTransfer, setEditingTransfer] = useState<EditingTransferData | null>(null);

  const openEditTransfer = useCallback((data: EditingTransferData) => {
    AppHaptics.light();
    setEditingTransfer(data);
    setTransferModalVisible(true);
  }, []);

  const closeTransferModal = useCallback(() => {
    Keyboard.dismiss();
    setTransferModalVisible(false);
    setEditingTransfer(null);
  }, []);

  // Month Picker
  const [monthPickerVisible, setMonthPickerVisible] = useState<boolean>(false);
  const [monthPickerTarget, setMonthPickerTarget] = useState<'overview' | 'analytics' | 'history'>('overview');

  const openMonthPicker = useCallback((target: 'overview' | 'analytics' | 'history') => {
    setMonthPickerTarget(target);
    setMonthPickerVisible(true);
  }, []);

  const closeMonthPicker = useCallback(() => {
    setMonthPickerVisible(false);
  }, []);

  // Set Budget
  const [setBudgetModalVisible, setSetBudgetModalVisible] = useState<boolean>(false);
  const [budgetInputAmount, setBudgetInputAmount] = useState<string>('');

  const openSetBudget = useCallback((initialAmountStr: string = '') => {
    AppHaptics.light();
    setBudgetInputAmount(initialAmountStr);
    setSetBudgetModalVisible(true);
  }, []);

  const closeSetBudget = useCallback(() => {
    Keyboard.dismiss();
    setSetBudgetModalVisible(false);
  }, []);

  // Allocation Plans (Cover Detail Sheet + Edit & Apply with parent-context return stack)
  const [allocationPlanDetailVisible, setAllocationPlanDetailVisible] = useState<boolean>(false);
  const [viewingAllocationPlan, setViewingAllocationPlan] = useState<AllocationPlan | null>(null);
  const [allocationPlanModalVisible, setAllocationPlanModalVisible] = useState<boolean>(false);
  const [selectedAllocationPlan, setSelectedAllocationPlan] = useState<AllocationPlan | null>(null);
  const returnToPlanDetailRef = useRef<boolean>(false);

  const openAllocationPlanDetail = useCallback((plan: AllocationPlan) => {
    AppHaptics.light();
    returnToPlanDetailRef.current = false;
    setViewingAllocationPlan(plan);
    setAllocationPlanDetailVisible(true);
  }, []);

  const closeAllocationPlanDetail = useCallback(() => {
    Keyboard.dismiss();
    returnToPlanDetailRef.current = false;
    setAllocationPlanDetailVisible(false);
  }, []);

  const openCreateAllocationPlan = useCallback(() => {
    AppHaptics.light();
    returnToPlanDetailRef.current = false;
    setSelectedAllocationPlan(null);
    setAllocationPlanModalVisible(true);
  }, []);

  const openEditAllocationPlan = useCallback(
    (plan: AllocationPlan, returnToDetail: boolean = false) => {
      AppHaptics.light();
      returnToPlanDetailRef.current = returnToDetail;
      if (returnToDetail) {
        setViewingAllocationPlan(plan);
        setAllocationPlanDetailVisible(false);
      }
      setSelectedAllocationPlan(plan);
      setAllocationPlanModalVisible(true);
    },
    []
  );

  const closeAllocationPlan = useCallback((options?: { skipReturn?: boolean }) => {
    Keyboard.dismiss();
    setAllocationPlanModalVisible(false);
    if (options?.skipReturn) {
      returnToPlanDetailRef.current = false;
      setAllocationPlanDetailVisible(false);
      setViewingAllocationPlan(null);
      return;
    }
    if (returnToPlanDetailRef.current) {
      returnToPlanDetailRef.current = false;
      setAllocationPlanDetailVisible(true);
    }
  }, []);

  // Apply Allocation Plan to Pockets
  const [applyPlanModalVisible, setApplyPlanModalVisible] = useState<boolean>(false);
  const [selectedApplyPlan, setSelectedApplyPlan] = useState<AllocationPlan | null>(null);

  const openApplyPlan = useCallback(
    (plan: AllocationPlan, returnToDetail: boolean = false) => {
      AppHaptics.light();
      returnToPlanDetailRef.current = returnToDetail;
      if (returnToDetail) {
        setViewingAllocationPlan(plan);
        setAllocationPlanDetailVisible(false);
      }
      setSelectedApplyPlan(plan);
      setApplyPlanModalVisible(true);
    },
    []
  );

  const closeApplyPlan = useCallback((options?: { skipReturn?: boolean }) => {
    Keyboard.dismiss();
    setApplyPlanModalVisible(false);
    if (options?.skipReturn) {
      returnToPlanDetailRef.current = false;
      setAllocationPlanDetailVisible(false);
      setViewingAllocationPlan(null);
      return;
    }
    if (returnToPlanDetailRef.current) {
      returnToPlanDetailRef.current = false;
      setAllocationPlanDetailVisible(true);
    }
  }, []);

  // Daily Routines (Create / Edit & 1-Tap Run with parent-context return stack)
  const [routineModalVisible, setRoutineModalVisible] = useState<boolean>(false);
  const [editingRoutine, setEditingRoutine] = useState<RoutineBundle | null>(null);
  const [runRoutineModalVisible, setRunRoutineModalVisible] = useState<boolean>(false);
  const [activeRunRoutine, setActiveRunRoutine] = useState<RoutineBundle | null>(null);
  const returnToRunRoutineRef = useRef<boolean>(false);

  const openCreateRoutine = useCallback(() => {
    AppHaptics.light();
    returnToRunRoutineRef.current = false;
    setEditingRoutine(null);
    setRoutineModalVisible(true);
  }, []);

  const openEditRoutine = useCallback((routine: RoutineBundle, returnToRun: boolean = false) => {
    AppHaptics.light();
    returnToRunRoutineRef.current = returnToRun;
    if (returnToRun) {
      setActiveRunRoutine(routine);
      setRunRoutineModalVisible(false);
    }
    setEditingRoutine(routine);
    setRoutineModalVisible(true);
  }, []);

  const closeRoutineModal = useCallback((options?: { skipReturn?: boolean }) => {
    Keyboard.dismiss();
    setRoutineModalVisible(false);
    if (options?.skipReturn) {
      returnToRunRoutineRef.current = false;
      setRunRoutineModalVisible(false);
      setActiveRunRoutine(null);
      return;
    }
    if (returnToRunRoutineRef.current) {
      returnToRunRoutineRef.current = false;
      setRunRoutineModalVisible(true);
    }
  }, []);

  const openRunRoutine = useCallback((routine: RoutineBundle) => {
    AppHaptics.light();
    returnToRunRoutineRef.current = false;
    setActiveRunRoutine(routine);
    setRunRoutineModalVisible(true);
  }, []);

  const closeRunRoutine = useCallback(() => {
    Keyboard.dismiss();
    returnToRunRoutineRef.current = false;
    setRunRoutineModalVisible(false);
  }, []);

  // Account Detail
  const [viewingWallet, setViewingWallet] = useState<Wallet | null>(null);

  const openAccountDetail = useCallback((w: Wallet) => {
    AppHaptics.selection();
    setViewingWallet(w);
  }, []);

  const closeAccountDetail = useCallback(() => {
    setViewingWallet(null);
  }, []);

  // Create Account
  const [newAccountModalVisible, setNewAccountModalVisible] = useState<boolean>(false);
  const [newAccName, setNewAccName] = useState<string>('');
  const [newAccType, setNewAccType] = useState<AccountType>('Bank');
  const [newAccCurrency, setNewAccCurrency] = useState<CurrencyType>('IDR');
  const [newAccBalance, setNewAccBalance] = useState<string>('');
  const [newAccNumber, setNewAccNumber] = useState<string>('');
  const [newAccCardSkin, setNewAccCardSkin] = useState<string>('');

  const openAddAccountModal = useCallback(
    (
      activeCurrency: CurrencyType,
      fromModal: ReturnModalType = 'none',
      defaultType: AccountType = 'Bank'
    ) => {
      AppHaptics.light();
      setReturnModal(fromModal);
      setNewAccName('');
      setNewAccBalance('');
      setNewAccNumber('');
      setNewAccType(defaultType);
      setNewAccCurrency(activeCurrency);
      setNewAccCardSkin('');
      setNewAccountModalVisible(true);
    },
    []
  );

  const closeAddAccountModal = useCallback(() => {
    Keyboard.dismiss();
    setNewAccountModalVisible(false);
    setReturnModal('none');
  }, []);

  // Selected Account & Pocket for transaction recording
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [selectedPocketId, setSelectedPocketId] = useState<string>('');

  // Create & Adjust Sub-Account / Pocket
  const [newPocketModalVisible, setNewPocketModalVisible] = useState<boolean>(false);
  const [newPocketName, setNewPocketName] = useState<string>('');
  const [newPocketBalance, setNewPocketBalance] = useState<string>('');
  const [newPocketTarget, setNewPocketTarget] = useState<string>('');
  const [newPocketIcon, setNewPocketIcon] = useState<string>('Briefcase');

  const openAddPocketModal = useCallback((fromModal: ReturnModalType = 'none') => {
    AppHaptics.light();
    setReturnModal(fromModal);
    setNewPocketName('');
    setNewPocketBalance('');
    setNewPocketTarget('');
    setNewPocketIcon('Briefcase');
    setNewPocketModalVisible(true);
  }, []);

  const openAddPocketForWallet = useCallback((w: Wallet) => {
    AppHaptics.light();
    setSelectedWalletId(w.id);
    setNewPocketName('');
    setNewPocketBalance('');
    setNewPocketTarget('');
    setNewPocketIcon('Briefcase');
    setNewPocketModalVisible(true);
  }, []);

  const closeAddPocketModal = useCallback(() => {
    Keyboard.dismiss();
    setNewPocketModalVisible(false);
    setReturnModal('none');
  }, []);

  const [adjustPocketTarget, setAdjustPocketTarget] = useState<Pocket | null>(null);
  const [adjustPocketMode, setAdjustPocketMode] = useState<'allocate' | 'release'>('allocate');
  const [adjustPocketAmount, setAdjustPocketAmount] = useState<string>('');

  const openAdjustPocketFromDetail = useCallback((pocket: Pocket, _w: Wallet) => {
    AppHaptics.selection();
    setAdjustPocketMode('allocate');
    setAdjustPocketAmount('');
    setAdjustPocketTarget(pocket);
  }, []);
  const closeAdjustPocketModal = useCallback(() => {
    Keyboard.dismiss();
    setAdjustPocketTarget(null);
  }, []);

  // Category Manager Modal
  const [categoryModalVisible, setCategoryModalVisible] = useState<boolean>(false);
  const [showAddCategoryForm, setShowAddCategoryForm] = useState<boolean>(false);
  const [newCatName, setNewCatName] = useState<string>('');
  const [newCatType, setNewCatType] = useState<TransactionType>('expense');
  const [newCatIcon, setNewCatIcon] = useState<string>('Utensils');

  const openCategoryManager = useCallback(
    (type: TransactionType, openCreator: boolean = false, fromModal: ReturnModalType = 'none') => {
      AppHaptics.light();
      setReturnModal(fromModal);
      setNewCatType(type);
      setNewCatName('');
      setNewCatIcon('Utensils');
      setShowAddCategoryForm(openCreator);
      setCategoryModalVisible(true);
    },
    []
  );

  const closeCategoryManager = useCallback(() => {
    Keyboard.dismiss();
    setCategoryModalVisible(false);
    setReturnModal('none');
  }, []);

  // Transaction Detail Modal
  const [selectedTx, setSelectedTx] = useState<Transaction | null>(null);

  // Manual Transaction Modal
  const [manualTxModalVisible, setManualTxModalVisible] = useState<boolean>(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [manMerchant, setManMerchant] = useState<string>('');
  const [manAmount, setManAmount] = useState<string>('');
  const [manCategory, setManCategory] = useState<string>('');
  const [manType, setManType] = useState<TransactionType>('expense');
  const [manCurrency, setManCurrency] = useState<CurrencyType>('IDR');
  const [manMethod, setManMethod] = useState<string>('QRIS');
  const [manDate, setManDate] = useState<string>(() => getTodayDateStr());
  const [manTime, setManTime] = useState<string>(() => getCurrentTimeStr());
  const [manNotes, setManNotes] = useState<string>('');
  const [manIsLent, setManIsLent] = useState<boolean>(false);
  const [manLentTo, setManLentTo] = useState<string>('');

  const openManualModal = useCallback(
    (activeCurrency: CurrencyType, defaultCategory: string = '') => {
      AppHaptics.light();
      setEditingTransaction(null);
      setManMerchant('');
      setManAmount('');
      setManNotes('');
      setManIsLent(false);
      setManLentTo('');
      setManCategory(defaultCategory);
      setManType('expense');
      setManCurrency(activeCurrency);
      setManMethod('QRIS');
      setManDate(getTodayDateStr());
      setManTime(getCurrentTimeStr());
      setManualTxModalVisible(true);
    },
    []
  );

  const handleStartEditTransaction = useCallback((tx: Transaction) => {
    AppHaptics.light();
    // Keep parent modal (selectedTx) open so ManualTxModal stacks directly on top
    setEditingTransaction(tx);
    setManMerchant(tx.merchantName);
    setManAmount(formatCurrencyNumberForInput(tx.amount, tx.currency));
    setManCategory(tx.category);
    setManType(tx.type);
    setManCurrency(tx.currency);
    setManMethod(tx.paymentMethod);
    setManNotes(tx.notes || '');
    setManIsLent(Boolean(tx.isLent));
    setManLentTo(tx.lentTo || '');
    setSelectedWalletId(tx.walletId);
    setSelectedPocketId(tx.pocketId || '');
    setManDate(getDateStrFromTimestamp(tx.timestamp));
    // Keep the original time of day so editing never silently rewrites it
    setManTime(getTimeStrFromTimestamp(tx.timestamp));
    setManualTxModalVisible(true);
  }, []);

  const handleDuplicateTransaction = useCallback((tx: Transaction) => {
    AppHaptics.light();
    // Keep parent modal (selectedTx) open so ManualTxModal stacks directly on top
    setEditingTransaction(null);
    setManMerchant(tx.merchantName);
    setManAmount(formatCurrencyNumberForInput(tx.amount, tx.currency));
    setManCategory(tx.category);
    setManType(tx.type);
    setManCurrency(tx.currency);
    setManMethod(tx.paymentMethod);
    setManNotes(tx.notes || '');
    setManIsLent(Boolean(tx.isLent && !tx.lentParentTxId));
    setManLentTo(tx.lentParentTxId ? '' : tx.lentTo || '');
    setSelectedWalletId(tx.walletId);
    setSelectedPocketId(tx.pocketId || '');
    setManDate(getTodayDateStr());
    setManTime(getCurrentTimeStr());
    setManualTxModalVisible(true);
  }, []);

  const handleCloseManualModal = useCallback(() => {
    Keyboard.dismiss();
    setManualTxModalVisible(false);
  }, []);

  // Review Scanned Receipt Modal
  const [reviewModalVisible, setReviewModalVisible] = useState<boolean>(false);
  const [extractedData, setExtractedData] = useState<ExtractedReceiptData | null>(null);
  const [scannedReceiptImageUri, setScannedReceiptImageUri] = useState<string>('');
  const [scannedReceiptBase64, setScannedReceiptBase64] = useState<string>('');
  const scannedReceiptImageUriRef = useRef<string>('');
  const deleteTempTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    scannedReceiptImageUriRef.current = scannedReceiptImageUri;
  }, [scannedReceiptImageUri]);

  useEffect(() => {
    return () => {
      if (deleteTempTimerRef.current) {
        clearTimeout(deleteTempTimerRef.current);
        deleteTempTimerRef.current = null;
      }
    };
  }, []);

  const closeReviewModal = useCallback(() => {
    const uriToDelete = scannedReceiptImageUriRef.current;
    scannedReceiptImageUriRef.current = '';
    setReviewModalVisible(false);
    setScannedReceiptImageUri('');
    setScannedReceiptBase64('');
    // Defer temp file removal until after BottomSheetModal exit animation finishes
    if (uriToDelete) {
      if (deleteTempTimerRef.current) {
        clearTimeout(deleteTempTimerRef.current);
      }
      deleteTempTimerRef.current = setTimeout(() => {
        deleteTempTimerRef.current = null;
        void deleteTempCacheUri(uriToDelete);
      }, 320);
    }
  }, []);

  // Review e-Statement Modal
  const [reviewStatementModalVisible, setReviewStatementModalVisible] = useState<boolean>(false);
  const [statementData, setStatementData] = useState<ExtractedStatementData | null>(null);
  const [statementTargetWalletId, setStatementTargetWalletId] = useState<string>('');
  const [statementWalletAutoMatched, setStatementWalletAutoMatched] = useState<boolean>(false);

  const openReviewStatement = useCallback(
    (data: ExtractedStatementData, matchedWalletId: string, isAutoMatched: boolean) => {
      setStatementData(data);
      setStatementTargetWalletId(matchedWalletId);
      setStatementWalletAutoMatched(isAutoMatched);
      setReviewStatementModalVisible(true);
    },
    []
  );

  const closeReviewStatement = useCallback(() => {
    setReviewStatementModalVisible(false);
  }, []);

  // Record Lent Repayment Modal
  const [repaymentModalVisible, setRepaymentModalVisible] = useState<boolean>(false);
  const [repaymentParentTx, setRepaymentParentTx] = useState<Transaction | null>(null);

  const openRecordRepayment = useCallback((parentTx: Transaction) => {
    AppHaptics.light();
    setRepaymentParentTx(parentTx);
    setRepaymentModalVisible(true);
  }, []);

  const closeRecordRepayment = useCallback(() => {
    setRepaymentModalVisible(false);
    setRepaymentParentTx(null);
  }, []);

  return useMemo(() => ({
    alertConfig,
    showAlert,
    hideAlert,
    returnModal,
    setReturnModal,
    settingsModalVisible,
    setSettingsModalVisible,
    manageOrderModalVisible,
    setManageOrderModalVisible,
    transferModalVisible,
    setTransferModalVisible,
    editingTransfer,
    setEditingTransfer,
    openEditTransfer,
    closeTransferModal,
    monthPickerVisible,
    monthPickerTarget,
    openMonthPicker,
    closeMonthPicker,
    setBudgetModalVisible,
    budgetInputAmount,
    setBudgetInputAmount,
    openSetBudget,
    closeSetBudget,
    allocationPlanDetailVisible,
    viewingAllocationPlan,
    openAllocationPlanDetail,
    closeAllocationPlanDetail,
    allocationPlanModalVisible,
    selectedAllocationPlan,
    openCreateAllocationPlan,
    openEditAllocationPlan,
    closeAllocationPlan,
    applyPlanModalVisible,
    selectedApplyPlan,
    openApplyPlan,
    closeApplyPlan,
    routineModalVisible,
    editingRoutine,
    openCreateRoutine,
    openEditRoutine,
    closeRoutineModal,
    runRoutineModalVisible,
    activeRunRoutine,
    openRunRoutine,
    closeRunRoutine,
    viewingWallet,
    setViewingWallet,
    openAccountDetail,
    closeAccountDetail,
    newAccountModalVisible,
    newAccName,
    setNewAccName,
    newAccType,
    setNewAccType,
    newAccCurrency,
    setNewAccCurrency,
    newAccBalance,
    setNewAccBalance,
    newAccNumber,
    setNewAccNumber,
    newAccCardSkin,
    setNewAccCardSkin,
    openAddAccountModal,
    closeAddAccountModal,
    selectedWalletId,
    setSelectedWalletId,
    selectedPocketId,
    setSelectedPocketId,
    newPocketModalVisible,
    newPocketName,
    setNewPocketName,
    newPocketBalance,
    setNewPocketBalance,
    newPocketTarget,
    setNewPocketTarget,
    newPocketIcon,
    setNewPocketIcon,
    openAddPocketModal,
    openAddPocketForWallet,
    closeAddPocketModal,
    adjustPocketTarget,
    adjustPocketMode,
    setAdjustPocketMode,
    adjustPocketAmount,
    setAdjustPocketAmount,
    openAdjustPocketFromDetail,
    closeAdjustPocketModal,
    categoryModalVisible,
    showAddCategoryForm,
    setShowAddCategoryForm,
    newCatName,
    setNewCatName,
    newCatType,
    setNewCatType,
    newCatIcon,
    setNewCatIcon,
    openCategoryManager,
    closeCategoryManager,
    selectedTx,
    setSelectedTx,
    manualTxModalVisible,
    setManualTxModalVisible,
    editingTransaction,
    manMerchant,
    setManMerchant,
    manAmount,
    setManAmount,
    manCategory,
    setManCategory,
    manType,
    setManType,
    manCurrency,
    setManCurrency,
    manMethod,
    setManMethod,
    manDate,
    setManDate,
    manTime,
    setManTime,
    manNotes,
    setManNotes,
    manIsLent,
    setManIsLent,
    manLentTo,
    setManLentTo,
    openManualModal,
    handleStartEditTransaction,
    handleDuplicateTransaction,
    handleCloseManualModal,
    reviewModalVisible,
    setReviewModalVisible,
    extractedData,
    setExtractedData,
    scannedReceiptImageUri,
    setScannedReceiptImageUri,
    scannedReceiptBase64,
    setScannedReceiptBase64,
    closeReviewModal,
    reviewStatementModalVisible,
    setReviewStatementModalVisible,
    statementData,
    setStatementData,
    statementTargetWalletId,
    setStatementTargetWalletId,
    statementWalletAutoMatched,
    openReviewStatement,
    closeReviewStatement,
    repaymentModalVisible,
    repaymentParentTx,
    openRecordRepayment,
    closeRecordRepayment,
  }), [
    alertConfig,
    showAlert,
    hideAlert,
    returnModal,
    settingsModalVisible,
    manageOrderModalVisible,
    transferModalVisible,
    editingTransfer,
    openEditTransfer,
    closeTransferModal,
    monthPickerVisible,
    monthPickerTarget,
    openMonthPicker,
    closeMonthPicker,
    setBudgetModalVisible,
    budgetInputAmount,
    openSetBudget,
    closeSetBudget,
    allocationPlanDetailVisible,
    viewingAllocationPlan,
    openAllocationPlanDetail,
    closeAllocationPlanDetail,
    allocationPlanModalVisible,
    selectedAllocationPlan,
    openCreateAllocationPlan,
    openEditAllocationPlan,
    closeAllocationPlan,
    applyPlanModalVisible,
    selectedApplyPlan,
    openApplyPlan,
    closeApplyPlan,
    routineModalVisible,
    editingRoutine,
    openCreateRoutine,
    openEditRoutine,
    closeRoutineModal,
    runRoutineModalVisible,
    activeRunRoutine,
    openRunRoutine,
    closeRunRoutine,
    viewingWallet,
    openAccountDetail,
    closeAccountDetail,
    newAccountModalVisible,
    newAccName,
    newAccType,
    newAccCurrency,
    newAccBalance,
    newAccNumber,
    newAccCardSkin,
    openAddAccountModal,
    closeAddAccountModal,
    selectedWalletId,
    selectedPocketId,
    newPocketModalVisible,
    newPocketName,
    newPocketBalance,
    newPocketTarget,
    newPocketIcon,
    openAddPocketModal,
    openAddPocketForWallet,
    closeAddPocketModal,
    adjustPocketTarget,
    adjustPocketMode,
    adjustPocketAmount,
    openAdjustPocketFromDetail,
    closeAdjustPocketModal,
    categoryModalVisible,
    showAddCategoryForm,
    newCatName,
    newCatType,
    newCatIcon,
    openCategoryManager,
    closeCategoryManager,
    selectedTx,
    manualTxModalVisible,
    editingTransaction,
    manMerchant,
    manAmount,
    manCategory,
    manType,
    manCurrency,
    manMethod,
    manDate,
    manTime,
    manNotes,
    manIsLent,
    manLentTo,
    openManualModal,
    handleStartEditTransaction,
    handleDuplicateTransaction,
    handleCloseManualModal,
    reviewModalVisible,
    extractedData,
    scannedReceiptImageUri,
    scannedReceiptBase64,
    closeReviewModal,
    reviewStatementModalVisible,
    statementData,
    statementTargetWalletId,
    statementWalletAutoMatched,
    openReviewStatement,
    closeReviewStatement,
    repaymentModalVisible,
    repaymentParentTx,
    openRecordRepayment,
    closeRecordRepayment,
  ]);
}
