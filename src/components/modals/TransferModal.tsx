import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Keyboard,
  Animated,
  Easing,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpDown,
  Plus,
  RefreshCw,
  Building2,
  Smartphone,
  Banknote,
  TrendingUp,
  CreditCard,
  Layers,
} from 'lucide-react-native';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { CategoryIcon } from '../CategoryIcon';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import { resolveCardSkin } from '../../constants/cardSkins';
import { Palette, Typography } from '../../theme/tokens';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { useLastDefined } from '../../hooks/useLastDefined';
import { Wallet, Pocket, CurrencyType } from '../../types';
import { InsufficientFundsError, UpdateTransferFundsParams } from '../../services/database';
import {
  formatCurrency,
  formatCurrencyInput,
  convertAmountInputForCurrency,
  parseAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { BottomSheetModal } from '../BottomSheetModal';
import { AmountInputModal } from './AmountInputModal';
import { CustomAlertModal } from '../CustomAlertModal';
import { useLocalAlert } from '../../hooks/useLocalAlert';

// Fallback used when the typed exchange rate cannot be applied
const DEFAULT_EXCHANGE_RATE = 16000;
const MIN_EXCHANGE_RATE = 1;
const MAX_EXCHANGE_RATE = 1e9;

function getAccountTypeIcon(rawType?: string) {
  const t = (rawType || '').toLowerCase();
  if (t === 'e-wallet' || t === 'ewallet') return Smartphone;
  if (t === 'cash') return Banknote;
  if (t === 'investment') return TrendingUp;
  if (t === 'credit card' || t === 'credit') return CreditCard;
  if (t === 'e-money' || t === 'emoney' || t === 'e-toll') return ContactlessCardIcon;
  return Building2;
}

export interface EditingTransferData {
  txId: string;
  fromWalletId: string;
  toWalletId: string;
  fromPocketId: string;
  toPocketId: string;
  amount: number;
  targetAmount?: number;
  exchangeRate?: number;
  notes: string;
}

interface TransferModalProps {
  visible: boolean;
  wallets: Wallet[];
  pockets?: Pocket[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  /** Persisted USD -> IDR rate, seeds the exchange rate input */
  initialExchangeRate: number;
  exchangeRateInfo?: {
    rate: number;
    lastUpdated: string;
    isLive: boolean;
  };
  onRefreshExchangeRate?: () => Promise<any>;
  /** Opens the create-account flow when a transfer needs another account */
  onOpenAddAccount?: () => void;
  editingTransfer?: EditingTransferData | null;
  initialFromWalletId?: string;
  onExecuteTransfer: (
    fromWalletId: string,
    toWalletId: string,
    amount: number,
    notes: string,
    targetAmount?: number,
    exchangeRate?: number,
    fromPocketId?: string,
    toPocketId?: string
  ) => Promise<void>;
  onUpdateTransfer?: (params: UpdateTransferFundsParams) => Promise<void>;
  onClose: () => void;
}

export const TransferModal = React.memo<TransferModalProps>(({
  visible,
  wallets,
  pockets = [],
  activeCurrency,
  privacyMode,
  initialExchangeRate,
  exchangeRateInfo,
  onRefreshExchangeRate,
  onOpenAddAccount,
  editingTransfer,
  initialFromWalletId,
  onExecuteTransfer,
  onUpdateTransfer,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;

  const [fromWalletId, setFromWalletId] = useState<string>('');
  const [toWalletId, setToWalletId] = useState<string>('');
  const [fromPocketId, setFromPocketId] = useState<string>('');
  const [toPocketId, setToPocketId] = useState<string>('');
  const [amountStr, setAmountStr] = useState<string>('');
  const [amountModalVisible, setAmountModalVisible] = useState<boolean>(false);
  const [exchangeRateStr, setExchangeRateStr] = useState<string>(() =>
    formatCurrencyInput(String(initialExchangeRate), 'IDR')
  );
  const [rateModalVisible, setRateModalVisible] = useState<boolean>(false);
  const [quickPercentHint, setQuickPercentHint] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const submittingRef = useRef<boolean>(false);
  const [refreshingRate, setRefreshingRate] = useState<boolean>(false);
  const [spinAnim] = useState(() => new Animated.Value(0));
  const spinLoopRef = useRef<Animated.CompositeAnimation | null>(null);

  const startSpin = () => {
    spinAnim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 800,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    spinLoopRef.current = loop;
    loop.start();
  };

  const stopSpin = () => {
    if (spinLoopRef.current) {
      spinLoopRef.current.stop();
      spinLoopRef.current = null;
    }
    Animated.timing(spinAnim, {
      toValue: 0,
      duration: 200,
      easing: Easing.out(Easing.ease),
      useNativeDriver: true,
    }).start();
  };

  const handleRefreshLiveRate = async () => {
    if (!onRefreshExchangeRate || refreshingRate || submitting) return;
    setRefreshingRate(true);
    startSpin();
    try {
      const res = await onRefreshExchangeRate();
      if (res && res.rate > 0) {
        setExchangeRateStr(formatCurrencyInput(String(res.rate), 'IDR'));
      }
    } finally {
      stopSpin();
      setRefreshingRate(false);
    }
  };

  // Freeze wallet and pocket balances while submitting or closing so chips and warnings never jump on save/close
  const eligibleWallets =
    useLastDefined(!submitting && visible ? wallets : null) ?? wallets;
  const eligiblePockets =
    useLastDefined(!submitting && visible ? pockets : null) ?? pockets;
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const handleModalClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  // Re-seed the rate and reset/populate inputs only when the modal opens or closes
  useSyncOnChange([visible, editingTransfer, initialFromWalletId], () => {
    if (!visible) {
      setAmountModalVisible(false);
      setRateModalVisible(false);
      return;
    }
    if (visible) {
      setQuickPercentHint('');
      setSubmitting(false);
      setAmountModalVisible(false);
      setRateModalVisible(false);

      if (editingTransfer) {
        setFromWalletId(editingTransfer.fromWalletId);
        setToWalletId(editingTransfer.toWalletId);
        setFromPocketId(editingTransfer.fromPocketId || '');
        setToPocketId(editingTransfer.toPocketId || '');
        const fromW = eligibleWallets.find((w) => w.id === editingTransfer.fromWalletId);
        const fromCurr = fromW ? fromW.currency : activeCurrency;
        setAmountStr(formatCurrencyInput(String(editingTransfer.amount), fromCurr));
        setNotes(editingTransfer.notes || '');
        const rateToUse =
          editingTransfer.exchangeRate && editingTransfer.exchangeRate > 0
            ? editingTransfer.exchangeRate
            : exchangeRateInfo?.rate && exchangeRateInfo.rate > 0
              ? exchangeRateInfo.rate
              : initialExchangeRate;
        setExchangeRateStr(formatCurrencyInput(String(rateToUse), 'IDR'));
      } else {
        // Fresh create session: reset From/To accounts cleanly to default accounts
        setAmountStr('');
        setNotes('');
        if (eligibleWallets.length >= 2) {
          const preferred =
            initialFromWalletId && eligibleWallets.find((w) => w.id === initialFromWalletId);
          const first = preferred || eligibleWallets[0];
          const second = eligibleWallets.find((w) => w.id !== first.id);
          setFromWalletId(first.id);
          setFromPocketId('');
          setToWalletId(second ? second.id : '');
          setToPocketId('');
        } else if (eligibleWallets.length === 1) {
          const onlyWallet = eligibleWallets[0];
          const onlyPockets = eligiblePockets.filter((p) => p.walletId === onlyWallet.id);
          setFromWalletId(onlyWallet.id);
          setFromPocketId('');
          if (onlyPockets.length > 0) {
            setToWalletId(onlyWallet.id);
            setToPocketId(onlyPockets[0].id);
          } else {
            setToWalletId('');
            setToPocketId('');
          }
        } else {
          setFromWalletId('');
          setFromPocketId('');
          setToWalletId('');
          setToPocketId('');
        }
        const activeRate =
          exchangeRateInfo?.rate && exchangeRateInfo.rate > 0
            ? exchangeRateInfo.rate
            : initialExchangeRate;
        setExchangeRateStr(formatCurrencyInput(String(activeRate), 'IDR'));
      }
    }
  });

  // Repair selected accounts/pockets if eligible items change while open in create mode
  useSyncOnChange([eligibleWallets, eligiblePockets], () => {
    if (visible && !editingTransfer) {
      if (eligibleWallets.length >= 2) {
        const hasValidFrom =
          !!fromWalletId && eligibleWallets.some((w) => w.id === fromWalletId);
        const resolvedFromId = hasValidFrom ? fromWalletId : eligibleWallets[0].id;
        if (!hasValidFrom) {
          setFromWalletId(resolvedFromId);
          setFromPocketId('');
        }
        const effectiveFromPocket = hasValidFrom ? fromPocketId : '';
        const isValidSameWalletPocketTransfer =
          toWalletId === resolvedFromId &&
          (effectiveFromPocket || '') !== (toPocketId || '') &&
          (!effectiveFromPocket ||
            eligiblePockets.some(
              (p) => p.id === effectiveFromPocket && p.walletId === resolvedFromId
            )) &&
          (!toPocketId ||
            eligiblePockets.some(
              (p) => p.id === toPocketId && p.walletId === resolvedFromId
            ));
        const hasValidTo =
          !!toWalletId &&
          eligibleWallets.some((w) => w.id === toWalletId) &&
          (toWalletId !== resolvedFromId || isValidSameWalletPocketTransfer);
        if (!hasValidTo) {
          const fallbackTo = eligibleWallets.find((w) => w.id !== resolvedFromId);
          setToWalletId(fallbackTo ? fallbackTo.id : '');
          setToPocketId('');
        }
      } else if (eligibleWallets.length === 1) {
        const onlyWallet = eligibleWallets[0];
        const onlyPockets = eligiblePockets.filter((p) => p.walletId === onlyWallet.id);
        const keepSameWalletSelection =
          fromWalletId === onlyWallet.id &&
          toWalletId === onlyWallet.id &&
          (fromPocketId || '') !== (toPocketId || '') &&
          (!fromPocketId || onlyPockets.some((p) => p.id === fromPocketId)) &&
          (!toPocketId || onlyPockets.some((p) => p.id === toPocketId));
        if (!keepSameWalletSelection) {
          setFromWalletId(onlyWallet.id);
          setFromPocketId('');
          if (onlyPockets.length > 0) {
            setToWalletId(onlyWallet.id);
            setToPocketId(onlyPockets[0].id);
          } else {
            setToWalletId('');
            setToPocketId('');
          }
        }
      }
    }
  });

  const selectedFromWallet = eligibleWallets.find((w) => w.id === fromWalletId);
  const selectedToWallet = eligibleWallets.find((w) => w.id === toWalletId);
  const fromWalletPockets = eligiblePockets.filter((p) => p.walletId === fromWalletId);
  const toWalletPockets = eligiblePockets.filter((p) => p.walletId === toWalletId);
  const selectedFromPocket = fromWalletPockets.find((p) => p.id === fromPocketId);
  const toAllocatedSum = toWalletPockets.reduce((sum, p) => sum + p.balance, 0);
  const toUnallocatedDisplay = selectedToWallet
    ? Math.max(0, selectedToWallet.balance - toAllocatedSum)
    : 0;

  const fromAllocatedSum = fromWalletPockets.reduce((sum, p) => sum + p.balance, 0);
  const rawFromUnallocated = selectedFromWallet
    ? selectedFromWallet.balance - fromAllocatedSum
    : 0;
  const fromUnallocatedDisplay = Math.max(0, rawFromUnallocated);

  // When editing an existing transfer, credit back the old outgoing amount if selecting
  // the original source, and deduct the old incoming amount if selecting the original destination
  const isSameSourceAsEditing =
    !!editingTransfer &&
    editingTransfer.fromWalletId === fromWalletId &&
    (editingTransfer.fromPocketId || '') === (fromPocketId || '');
  const isOldDestAsNewSource =
    !!editingTransfer &&
    editingTransfer.toWalletId === fromWalletId &&
    (editingTransfer.toPocketId || '') === (fromPocketId || '');
  const editingRefund =
    (isSameSourceAsEditing ? editingTransfer!.amount : 0) -
    (isOldDestAsNewSource ? editingTransfer!.targetAmount ?? editingTransfer!.amount : 0);

  const effectiveSourceBalance = selectedFromPocket
    ? Math.max(0, selectedFromPocket.balance + editingRefund)
    : selectedFromWallet
      ? Math.max(
          0,
          (fromWalletPockets.length > 0 ? rawFromUnallocated : selectedFromWallet.balance) +
            editingRefund
        )
      : 0;

  const fromCurrency = selectedFromWallet ? selectedFromWallet.currency : activeCurrency;
  const toCurrency = selectedToWallet ? selectedToWallet.currency : activeCurrency;
  const isCrossCurrency = selectedFromWallet && selectedToWallet && selectedFromWallet.currency !== selectedToWallet.currency;

  const parsedRate = parseAmount(exchangeRateStr, 'IDR');
  const rateInvalid = parsedRate < MIN_EXCHANGE_RATE || parsedRate > MAX_EXCHANGE_RATE;
  // Always convert and display the rate that is actually applied
  const appliedRate = rateInvalid ? DEFAULT_EXCHANGE_RATE : parsedRate;
  const appliedRateLabel = formatCurrencyInput(String(appliedRate), 'IDR');
  const displayRateLabel = rateInvalid ? exchangeRateStr.trim() || '—' : appliedRateLabel;
  const numericAmount = parseAmount(amountStr, fromCurrency);

  let targetAmount = numericAmount;
  if (isCrossCurrency) {
    if (fromCurrency === 'USD' && toCurrency === 'IDR') {
      targetAmount = Math.round(numericAmount * appliedRate);
    } else if (fromCurrency === 'IDR' && toCurrency === 'USD') {
      targetAmount = Math.round((numericAmount / appliedRate) * 100) / 100;
    }
  }

  // Non-blocking sanity warning for USD/IDR exchange rate (IDR per 1 USD)
  const isUsdIdrPair =
    isCrossCurrency &&
    ((fromCurrency === 'USD' && toCurrency === 'IDR') ||
      (fromCurrency === 'IDR' && toCurrency === 'USD'));
  const rateLooksUnusual =
    isUsdIdrPair &&
    !rateInvalid &&
    (appliedRate < 5000 || appliedRate > 50000);
  const convertedTooSmall = Boolean(
    isCrossCurrency && !rateInvalid && numericAmount > 0 && targetAmount <= 0
  );

  const hasSameAccountPockets = eligibleWallets.some((w) =>
    eligiblePockets.some((p) => p.walletId === w.id)
  );
  const isSameWallet = Boolean(fromWalletId && toWalletId && fromWalletId === toWalletId);
  const isSameEndpoint = isSameWallet && (fromPocketId || '') === (toPocketId || '');

  const quickPercentUnavailable = !selectedFromWallet || effectiveSourceBalance <= 0;
  const submitDisabled =
    submitting ||
    !fromWalletId ||
    !toWalletId ||
    isSameEndpoint ||
    !(numericAmount > 0) ||
    (isCrossCurrency && (rateInvalid || convertedTooSmall));

  const handleQuickPercent = (pct: number) => {
    if (!selectedFromWallet || effectiveSourceBalance <= 0) {
      AppHaptics.error();
      setQuickPercentHint(
        selectedFromPocket
          ? `No balance available in "${selectedFromPocket.name}".`
          : fromWalletPockets.length > 0
            ? 'No unallocated balance in Main Account — select a pocket or release funds.'
            : 'No balance available — add funds to this account first.'
      );
      return;
    }
    AppHaptics.selection();
    setQuickPercentHint('');
    const val = fromCurrency === 'IDR'
      ? Math.floor(effectiveSourceBalance * pct)
      : Math.round(effectiveSourceBalance * pct * 100) / 100;
    setAmountStr(val > 0 ? formatCurrencyInput(val.toString(), fromCurrency) : '');
  };

  const handleSwap = () => {
    if (!fromWalletId || !toWalletId) return;
    AppHaptics.selection();
    if (toCurrency !== fromCurrency && amountStr) {
      setAmountStr(convertAmountInputForCurrency(amountStr, fromCurrency, toCurrency, appliedRate));
    }
    const tempWallet = fromWalletId;
    const tempPocket = fromPocketId;
    setFromWalletId(toWalletId);
    setToWalletId(tempWallet);
    setFromPocketId(toPocketId);
    setToPocketId(tempPocket);
  };

  const handleSubmit = async () => {
    if (submitting || submittingRef.current) return;
    Keyboard.dismiss();

    if (!fromWalletId || !toWalletId) {
      showAlert('Selection Required', 'Please select both source and destination accounts.', undefined, 'warning');
      return;
    }

    if (isSameEndpoint) {
      showAlert(
        'Invalid Selection',
        isSameWallet
          ? 'Please choose a different destination pocket or Main Account.'
          : 'Source and destination accounts must be different.',
        undefined,
        'warning'
      );
      return;
    }

    if (isNaN(numericAmount) || numericAmount <= 0) {
      showAlert('Invalid Amount', 'Please enter a valid transfer amount.', undefined, 'warning');
      return;
    }

    if (isCrossCurrency && rateInvalid) {
      showAlert(
        'Invalid Exchange Rate',
        'Enter an exchange rate between Rp 1 and Rp 1.000.000.000.',
        undefined,
        'warning'
      );
      return;
    }

    if (convertedTooSmall) {
      showAlert(
        'Amount Too Small',
        `At the current exchange rate, this amount converts to 0 ${toCurrency}. Please increase the transfer amount.`,
        undefined,
        'warning'
      );
      return;
    }

    if (selectedFromPocket) {
      if (effectiveSourceBalance + 0.005 < numericAmount) {
        showAlert(
          'Insufficient Pocket Balance',
          `"${selectedFromPocket.name}" only has ${formatCurrency(effectiveSourceBalance, fromCurrency, privacyMode)} available.`,
          undefined,
          'warning'
        );
        return;
      }
    } else if (selectedFromWallet) {
      if (fromWalletPockets.length > 0 && effectiveSourceBalance + 0.005 < numericAmount) {
        showAlert(
          'Insufficient Main Account Balance',
          `${selectedFromWallet.name} only has ${formatCurrency(effectiveSourceBalance, fromCurrency, privacyMode)} unallocated in Main Account. Select a source pocket or release funds first.`,
          undefined,
          'warning'
        );
        return;
      }
      if (effectiveSourceBalance + 0.005 < numericAmount) {
        showAlert(
          'Insufficient Balance',
          `The source account only has ${formatCurrency(effectiveSourceBalance, fromCurrency, privacyMode)}.`,
          undefined,
          'warning'
        );
        return;
      }
    }

    try {
      submittingRef.current = true;
      setSubmitting(true);
      AppHaptics.heavy();
      if (editingTransfer && onUpdateTransfer) {
        await onUpdateTransfer({
          txId: editingTransfer.txId,
          fromWalletId,
          toWalletId,
          amount: numericAmount,
          notes,
          targetAmount: isCrossCurrency ? targetAmount : undefined,
          exchangeRate: isCrossCurrency ? appliedRate : undefined,
          fromPocketId: fromPocketId || undefined,
          toPocketId: toPocketId || undefined,
        });
      } else {
        await onExecuteTransfer(
          fromWalletId,
          toWalletId,
          numericAmount,
          notes,
          isCrossCurrency ? targetAmount : undefined,
          isCrossCurrency ? appliedRate : undefined,
          fromPocketId || undefined,
          toPocketId || undefined
        );
      }
      onClose();
    } catch (err: any) {
      if (err instanceof InsufficientFundsError) {
        const availLabel = formatCurrency(err.available, fromCurrency, privacyMode);
        showAlert(
          'Transfer Error',
          `${err.message} Available: ${availLabel}`,
          undefined,
          'warning'
        );
      } else {
        showAlert('Transfer Error', err?.message || 'Failed to complete fund transfer.', undefined, 'error');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const fromWalletDropdownOptions: AnchoredDropdownOption[] = eligibleWallets.map((w) => {
    const AccIcon = getAccountTypeIcon(w.type);
    const skin = resolveCardSkin(w);
    const iconBg = skin.gradient[0] || w.color || Palette.primary;
    const iconFg = skin.isDarkBackground ? Palette.white : skin.primaryText;
    const accDisplayName = w.name?.trim() || (w.type ? `${w.type} Account` : 'Account');
    return {
      value: w.id,
      label: accDisplayName,
      subtitle: w.currency === 'USD' ? `${w.type || 'Account'} · USD` : w.type || 'Account',
      rightText: formatCurrency(w.balance, w.currency, privacyMode),
      icon: <AccIcon size={14} color={iconFg} />,
      iconBg,
    };
  });

  const fromPocketDropdownOptions: AnchoredDropdownOption[] = selectedFromWallet
    ? [
        {
          value: '',
          label: 'Main Balance',
          subtitle: 'Unallocated balance',
          rightText: formatCurrency(fromUnallocatedDisplay, selectedFromWallet.currency, privacyMode),
          icon: <Layers size={14} color={Palette.primary} />,
          iconBg: Palette.tintExpense,
        },
        ...fromWalletPockets.map((p) => ({
          value: p.id,
          label: p.name,
          subtitle: 'Pocket',
          rightText: formatCurrency(p.balance, selectedFromWallet.currency, privacyMode),
          icon: <CategoryIcon name={p.icon || 'Briefcase'} size={14} color={p.color || Palette.primary} />,
          iconBg: Palette.surfaceSoft,
        })),
      ]
    : [];

  const toWalletDropdownOptions: AnchoredDropdownOption[] = eligibleWallets.map((w) => {
    const isSource = w.id === fromWalletId;
    const canPickSameWallet =
      isSource && eligiblePockets.some((p) => p.walletId === w.id);
    const isDisabled = isSource && !canPickSameWallet;
    const AccIcon = getAccountTypeIcon(w.type);
    const skin = resolveCardSkin(w);
    const iconBg = skin.gradient[0] || w.color || Palette.accentTeal;
    const iconFg = skin.isDarkBackground ? Palette.white : skin.primaryText;
    const accDisplayName = w.name?.trim() || (w.type ? `${w.type} Account` : 'Account');
    return {
      value: w.id,
      label: accDisplayName,
      subtitle: w.currency === 'USD' ? `${w.type || 'Account'} · USD` : w.type || 'Account',
      rightText: formatCurrency(w.balance, w.currency, privacyMode),
      icon: <AccIcon size={14} color={iconFg} />,
      iconBg,
      disabled: isDisabled,
    };
  });

  const toPocketDropdownOptions: AnchoredDropdownOption[] = selectedToWallet
    ? [
        {
          value: '',
          label: isSameWallet && !fromPocketId ? 'Main Balance (Source)' : 'Main Balance',
          subtitle: 'Unallocated balance',
          rightText: formatCurrency(toUnallocatedDisplay, selectedToWallet.currency, privacyMode),
          icon: <Layers size={14} color={Palette.accentTeal} />,
          iconBg: Palette.tintIncome,
          disabled: isSameWallet && !fromPocketId,
        },
        ...toWalletPockets.map((p) => ({
          value: p.id,
          label: p.name,
          subtitle: 'Pocket',
          rightText: formatCurrency(p.balance, selectedToWallet.currency, privacyMode),
          icon: <CategoryIcon name={p.icon || 'Briefcase'} size={14} color={p.color || Palette.accentTeal} />,
          iconBg: Palette.surfaceSoft,
          disabled: isSameWallet && p.id === fromPocketId,
        })),
      ]
    : [];

  const isExceedingSource =
    Boolean(selectedFromWallet) &&
    numericAmount > 0 &&
    numericAmount > effectiveSourceBalance + 0.005;

  const primaryCtaLabel = submitting
    ? 'Processing...'
    : editingTransfer
      ? 'Save Changes'
      : numericAmount > 0 && !privacyMode
        ? `Transfer ${formatCurrency(numericAmount, fromCurrency, false)}`
        : 'Transfer Funds';

  return (
    <BottomSheetModal
      visible={visible}
      onClose={handleModalClose}
      fullPage={true}
      sheetStyle={styles.sheetCanvas}
    >
      <ModalHeader
        title={editingTransfer ? 'Edit Transfer' : 'Transfer'}
        subtitle={
          isCrossCurrency ? `${fromCurrency} → ${toCurrency}` : undefined
        }
        onClose={handleModalClose}
        leadingIcon="close"
      />

          <KeyboardSafeContainer
            contentContainerStyle={styles.scrollContent}
            extraBottomSpace={32}
          >
            {eligibleWallets.length < 2 && !hasSameAccountPockets ? (
              <View style={styles.noticeCard}>
                <Text style={styles.noticeTitle}>Another account or pocket needed</Text>
                <Text style={styles.noticeDesc}>
                  Add another account or create a pocket inside your account to transfer funds.
                </Text>
                {onOpenAddAccount ? (
                  <TouchableOpacity
                    style={styles.noticeActionBtn}
                    onPress={() => {
                      AppHaptics.light();
                      onOpenAddAccount();
                    }}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Create Account"
                  >
                    <Plus size={16} color={Palette.white} style={{ marginRight: 6 }} />
                    <Text style={styles.noticeActionBtnText}>Create Account</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              <>
                {/* 1. Amount-First Hero Stage (Zero gray prefix box — Wise/Revolut style) */}
                <View style={styles.amountHeroStage}>
                  <Text style={styles.amountHeroEyebrow}>AMOUNT</Text>

                  <TouchableOpacity
                    style={styles.amountHeroTrigger}
                    onPress={() => {
                      AppHaptics.light();
                      Keyboard.dismiss();
                      setAmountModalVisible(true);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={
                      privacyMode
                        ? 'Transfer amount, hidden in privacy mode'
                        : `Transfer amount, ${amountStr || '0'} ${fromCurrency}`
                    }
                  >
                    <Text style={styles.amountHeroCurrency}>
                      {fromCurrency === 'IDR' ? 'Rp' : '$'}
                    </Text>
                    <Text
                      style={[
                        styles.amountHeroValue,
                        !amountStr && styles.amountHeroPlaceholder,
                        isExceedingSource && styles.amountHeroError,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.55}
                    >
                      {privacyMode && amountStr ? '••••••' : amountStr || '0'}
                    </Text>
                  </TouchableOpacity>

                  <Text
                    style={[
                      styles.availableHintText,
                      isExceedingSource && styles.availableHintError,
                    ]}
                    numberOfLines={1}
                  >
                    {selectedFromWallet
                      ? isExceedingSource
                        ? `Exceeds available (${formatCurrency(effectiveSourceBalance, fromCurrency, privacyMode)})`
                        : `Available ${formatCurrency(effectiveSourceBalance, fromCurrency, privacyMode)}`
                      : 'Select a source account'}
                  </Text>

                  {/* Minimal Inline Quick-Percentage Links (25% | 50% | All) */}
                  <View style={styles.quickPercentRow}>
                    {(
                      [
                        { pct: 0.25, label: '25%', a11y: 'Use 25 percent of balance' },
                        { pct: 0.5, label: '50%', a11y: 'Use 50 percent of balance' },
                        { pct: 1.0, label: 'All', a11y: 'Use all available balance' },
                      ] as const
                    ).map((item, idx) => (
                      <React.Fragment key={item.label}>
                        {idx > 0 ? (
                          <Text style={styles.quickPercentSep} accessibilityElementsHidden>
                            |
                          </Text>
                        ) : null}
                        <TouchableOpacity
                          style={[
                            styles.quickPercentLink,
                            quickPercentUnavailable && styles.quickPercentBtnDimmed,
                          ]}
                          onPress={() => handleQuickPercent(item.pct)}
                          activeOpacity={0.65}
                          hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
                          accessibilityRole="button"
                          accessibilityLabel={item.a11y}
                          accessibilityState={{ selected: false, disabled: quickPercentUnavailable }}
                        >
                          <Text style={styles.quickPercentText}>{item.label}</Text>
                        </TouchableOpacity>
                      </React.Fragment>
                    ))}
                  </View>

                  {quickPercentHint ? (
                    <Text style={styles.quickPercentHint}>{quickPercentHint}</Text>
                  ) : null}
                </View>

                {/* 2. Unified From -> To Route Card */}
                <View style={styles.routeCard}>
                  {/* FROM */}
                  <View style={styles.routeBlock}>
                    <Text style={styles.routeEyebrow}>FROM</Text>
                    <AnchoredDropdown
                      value={fromWalletId}
                      options={fromWalletDropdownOptions}
                      onSelect={(nextWalletId) => {
                        const w = eligibleWallets.find((item) => item.id === nextWalletId);
                        if (!w) return;
                        if (w.currency !== fromCurrency && amountStr) {
                          setAmountStr(convertAmountInputForCurrency(amountStr, fromCurrency, w.currency, appliedRate));
                        }
                        if (fromWalletId !== w.id) {
                          setFromWalletId(w.id);
                          setFromPocketId('');
                          setQuickPercentHint('');
                          if (toWalletId === w.id) {
                            const wPockets = eligiblePockets.filter((p) => p.walletId === w.id);
                            if (wPockets.length > 0) {
                              setToPocketId(wPockets[0].id);
                            } else {
                              const other = eligibleWallets.find((ow) => ow.id !== w.id);
                              if (other) {
                                setToWalletId(other.id);
                                setToPocketId('');
                              }
                            }
                          }
                        }
                      }}
                      placeholder="Select source account"
                      accessibilityLabel="From account"
                      triggerStyle={styles.routeDropdownTrigger}
                      showSelectedRightText
                    />

                    {fromWalletPockets.length > 0 && selectedFromWallet ? (
                      <View style={styles.pocketSubSection}>
                        <Text style={styles.pocketSubLabel}>Pocket</Text>
                        <AnchoredDropdown
                          value={fromPocketId}
                          options={fromPocketDropdownOptions}
                          onSelect={(nextPocketId) => {
                            setQuickPercentHint('');
                            if (!nextPocketId) {
                              setFromPocketId('');
                              if (isSameWallet && !toPocketId && fromWalletPockets.length > 0) {
                                setToPocketId(fromWalletPockets[0].id);
                              }
                            } else {
                              setFromPocketId(nextPocketId);
                              if (isSameWallet && toPocketId === nextPocketId) {
                                const altPocket = fromWalletPockets.find((op) => op.id !== nextPocketId);
                                setToPocketId(altPocket ? altPocket.id : '');
                              }
                            }
                          }}
                          placeholder="Main Balance"
                          accessibilityLabel="Source pocket"
                          triggerStyle={styles.routeDropdownTrigger}
                          showSelectedRightText
                        />
                      </View>
                    ) : null}
                  </View>

                  {/* Integrated Swap Connector */}
                  <View style={styles.swapDividerRow}>
                    <View style={styles.swapLine} />
                    <TouchableOpacity
                      style={styles.swapIconButton}
                      onPress={handleSwap}
                      activeOpacity={0.78}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel="Swap source and destination"
                    >
                      <ArrowUpDown size={15} color={Palette.primary} strokeWidth={2.2} />
                    </TouchableOpacity>
                    <View style={styles.swapLine} />
                  </View>

                  {/* TO */}
                  <View style={styles.routeBlock}>
                    <Text style={styles.routeEyebrow}>TO</Text>
                    <AnchoredDropdown
                      value={toWalletId}
                      options={toWalletDropdownOptions}
                      onSelect={(nextWalletId) => {
                        if (toWalletId === nextWalletId) return;
                        setToWalletId(nextWalletId);
                        if (nextWalletId === fromWalletId) {
                          const wPockets = eligiblePockets.filter((p) => p.walletId === nextWalletId);
                          if (!fromPocketId) {
                            setToPocketId(wPockets[0]?.id || '');
                          } else {
                            const otherPocket = wPockets.find((p) => p.id !== fromPocketId);
                            setToPocketId(otherPocket ? otherPocket.id : '');
                          }
                        } else {
                          setToPocketId('');
                        }
                      }}
                      placeholder="Select destination account"
                      accessibilityLabel="To account"
                      triggerStyle={styles.routeDropdownTrigger}
                      showSelectedRightText
                    />

                    {toWalletPockets.length > 0 && selectedToWallet ? (
                      <View style={styles.pocketSubSection}>
                        <Text style={styles.pocketSubLabel}>Pocket</Text>
                        <AnchoredDropdown
                          value={toPocketId}
                          options={toPocketDropdownOptions}
                          onSelect={(nextPocketId) => setToPocketId(nextPocketId)}
                          placeholder="Main Balance"
                          accessibilityLabel="Destination pocket"
                          triggerStyle={styles.routeDropdownTrigger}
                          showSelectedRightText
                        />
                      </View>
                    ) : null}
                  </View>
                </View>

                {/* 3. Cross-Currency FX Card (only when editing/transferring across currencies) */}
                {isCrossCurrency && (
                  <View style={styles.fxCard}>
                    <View style={styles.fxRateRow}>
                      <Text style={styles.fxRateLabel}>Exchange Rate (1 USD)</Text>
                      <TouchableOpacity
                        style={styles.fxRatePickerBox}
                        onPress={() => {
                          AppHaptics.light();
                          Keyboard.dismiss();
                          setRateModalVisible(true);
                        }}
                        disabled={submitting}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel={
                          rateInvalid
                            ? 'Exchange rate invalid. Tap to edit.'
                            : `Exchange rate, 1 USD equals ${appliedRateLabel} Rupiah. Tap to edit.`
                        }
                      >
                        <Text style={styles.fxRatePrefixText}>Rp</Text>
                        <Text
                          style={styles.fxRatePickerValue}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.75}
                        >
                          {displayRateLabel}
                        </Text>
                      </TouchableOpacity>
                    </View>

                    <View style={styles.fxLiveStatusRow}>
                      <Text style={styles.fxLiveStatusText} numberOfLines={1}>
                        {rateInvalid
                          ? 'Invalid Rate · Adjust before transferring'
                          : `${exchangeRateInfo?.isLive ? 'Live Rate' : 'Estimated Rate'} · $ 1 = Rp ${appliedRateLabel}`}
                      </Text>
                      {onRefreshExchangeRate ? (
                        <TouchableOpacity
                          style={styles.fxRefreshBtn}
                          onPress={handleRefreshLiveRate}
                          disabled={refreshingRate || submitting}
                          activeOpacity={0.7}
                          accessibilityRole="button"
                          accessibilityLabel="Refresh live exchange rate"
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Animated.View
                            style={{
                              transform: [
                                {
                                  rotate: spinAnim.interpolate({
                                    inputRange: [0, 1],
                                    outputRange: ['0deg', '360deg'],
                                  }),
                                },
                              ],
                            }}
                          >
                            <RefreshCw size={13} color={Palette.primary} />
                          </Animated.View>
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    {rateInvalid ? (
                      <Text style={styles.fxRateError}>
                        Enter a valid rate between Rp 1 and Rp 1.000.000.000.
                      </Text>
                    ) : null}

                    {convertedTooSmall ? (
                      <Text style={styles.fxRateError}>
                        Amount is too small to convert (rounds to 0 {toCurrency}).
                      </Text>
                    ) : null}

                    {rateLooksUnusual ? (
                      <Text style={styles.fxRateWarning}>
                        This rate looks unusual — double-check it.
                      </Text>
                    ) : null}

                    <View style={styles.fxSummaryBox}>
                      <View style={styles.fxSummaryCol}>
                        <Text style={styles.fxSummaryLabel}>You Send ({fromCurrency})</Text>
                        <Text
                          style={styles.fxSummaryValFrom}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.62}
                        >
                          {formatCurrency(numericAmount, fromCurrency, privacyMode)}
                        </Text>
                      </View>
                      <ArrowRight size={15} color={Palette.muted} style={{ marginHorizontal: 6 }} />
                      <View style={[styles.fxSummaryCol, { alignItems: 'flex-end' }]}>
                        <Text style={styles.fxSummaryLabel}>Recipient Gets ({toCurrency})</Text>
                        <Text
                          style={styles.fxSummaryValTo}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.62}
                        >
                          {formatCurrency(targetAmount, toCurrency, privacyMode)}
                        </Text>
                      </View>
                    </View>
                  </View>
                )}

                {/* 4. Clean Optional Note Field */}
                <View style={styles.noteSection}>
                  <Text style={styles.routeEyebrow}>NOTE</Text>
                  <StableTextInput
                    style={styles.textInputBox}
                    placeholder="Add a note (optional)"
                    placeholderTextColor={Palette.mutedSoft}
                    value={notes}
                    onChangeText={setNotes}
                    maxLength={100}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />
                </View>
              </>
            )}
          </KeyboardSafeContainer>

          {/* Sticky Warm Terracotta Primary CTA */}
          {(eligibleWallets.length >= 2 || hasSameAccountPockets) && !isKeyboardVisible && (
            <View
              style={[
                styles.stickyFooter,
                {
                  paddingBottom: Math.max(insets.bottom, 16),
                },
              ]}
            >
              <TouchableOpacity
                style={[
                  styles.confirmBtn,
                  submitDisabled && styles.confirmBtnDisabled,
                ]}
                onPress={handleSubmit}
                disabled={submitDisabled}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={editingTransfer ? 'Save transfer changes' : 'Transfer funds'}
                accessibilityState={{ disabled: submitDisabled, busy: submitting }}
              >
                <ArrowLeftRight size={17} color={Palette.white} style={{ marginRight: 8 }} />
                <Text style={styles.confirmBtnText} numberOfLines={1}>
                  {primaryCtaLabel}
                </Text>
              </TouchableOpacity>
            </View>
          )}

      <AmountInputModal
        visible={amountModalVisible}
        title="Transfer Amount"
        subtitle={
          selectedFromWallet
            ? `From ${selectedFromWallet.name}${selectedFromPocket ? ` • ${selectedFromPocket.name}` : ''} (${fromCurrency})`
            : `Transfer Amount (${fromCurrency})`
        }
        initialAmount={amountStr}
        privacyMode={privacyMode}
        currency={fromCurrency}
        onConfirm={(formatted) => {
          setAmountStr(formatted);
          setAmountModalVisible(false);
        }}
        onClose={() => setAmountModalVisible(false)}
      />

      <AmountInputModal
        visible={rateModalVisible}
        title="Set Exchange Rate"
        subtitle="1 USD equivalent in IDR"
        initialAmount={appliedRateLabel}
        currency="IDR"
        confirmLabel="Set Rate"
        allowZero={false}
        onConfirm={(formatted) => {
          // Keep the raw input so an unreadable rate surfaces the inline error
          setExchangeRateStr(formatted);
          setRateModalVisible(false);
        }}
        onClose={() => setRateModalVisible(false)}
      />

      <CustomAlertModal
        visible={alertConfig.visible}
        alertId={alertConfig.id}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        type={alertConfig.type}
        onClose={hideAlert}
      />
    </BottomSheetModal>
  );
});

TransferModal.displayName = 'TransferModal';

const styles = StyleSheet.create({
  sheetCanvas: {
    backgroundColor: Palette.canvas,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },

  /* ── 1. Amount-First Hero Stage ─────────────────────────────────────── */
  amountHeroStage: {
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 22,
  },
  amountHeroEyebrow: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
    letterSpacing: 0.9,
    marginBottom: 8,
  },
  amountHeroTrigger: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 4,
    maxWidth: '100%',
  },
  amountHeroCurrency: {
    ...Typography.mono,
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: Palette.muted,
    includeFontPadding: false,
  },
  amountHeroValue: {
    ...Typography.display,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    flexShrink: 1,
  },
  amountHeroPlaceholder: {
    color: Palette.mutedSoft,
    fontWeight: '600',
  },
  amountHeroError: {
    color: Palette.error,
  },
  availableHintText: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 6,
  },
  availableHintError: {
    color: Palette.error,
    fontWeight: '600',
  },
  quickPercentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    marginTop: 14,
  },
  quickPercentLink: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  quickPercentBtnDimmed: {
    opacity: 0.4,
  },
  quickPercentText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
  },
  quickPercentSep: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.hairline,
  },
  quickPercentHint: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.error,
    marginTop: 8,
    textAlign: 'center',
  },

  /* ── 2. Unified From -> To Route Card ───────────────────────────────── */
  routeCard: {
    backgroundColor: Palette.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 16,
    marginBottom: 16,
  },
  routeBlock: {
    width: '100%',
  },
  routeEyebrow: {
    ...Typography.caption,
    fontSize: 10.5,
    fontWeight: '700',
    color: Palette.muted,
    letterSpacing: 0.7,
    marginBottom: 8,
  },
  routeDropdownTrigger: {
    backgroundColor: Palette.canvas,
  },
  pocketSubSection: {
    marginTop: 10,
  },
  pocketSubLabel: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
    marginBottom: 5,
  },
  swapDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
  },
  swapLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
  },
  swapIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
    marginHorizontal: 12,
  },

  /* ── 3. Cross-Currency FX Card ──────────────────────────────────────── */
  fxCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
    marginBottom: 16,
  },
  fxRateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  fxRateLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
  },
  fxRatePickerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.canvas,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 5,
  },
  fxRatePrefixText: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.muted,
  },
  fxRatePickerValue: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.ink,
  },
  fxLiveStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 26,
    marginBottom: 10,
  },
  fxLiveStatusText: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    flex: 1,
    marginRight: 8,
  },
  fxRefreshBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  fxRateError: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.error,
    marginBottom: 8,
  },
  fxRateWarning: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.accentAmber,
    marginBottom: 8,
  },
  fxSummaryBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  fxSummaryCol: {
    flex: 1,
  },
  fxSummaryLabel: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
    marginBottom: 2,
  },
  fxSummaryValFrom: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  fxSummaryValTo: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.success,
  },

  /* ── 4. Optional Note & Empty Notice ────────────────────────────────── */
  noteSection: {
    marginBottom: 16,
  },
  textInputBox: {
    ...Typography.body,
    fontSize: 14,
    backgroundColor: Palette.white,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    color: Palette.ink,
  },
  noticeCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    padding: 22,
    alignItems: 'center',
    marginVertical: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  noticeTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 6,
  },
  noticeDesc: {
    ...Typography.body,
    fontSize: 13,
    color: Palette.muted,
    textAlign: 'center',
    lineHeight: 19,
  },
  noticeActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 12,
    marginTop: 16,
    minHeight: 44,
    alignSelf: 'stretch',
  },
  noticeActionBtnText: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.white,
  },

  /* ── 5. Sticky Warm Terracotta CTA ──────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    minHeight: 50,
  },
  confirmBtnDisabled: {
    opacity: 0.42,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
