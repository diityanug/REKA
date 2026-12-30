import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDownRight,
  ArrowUpRight,
  Banknote,
  Building2,
  Calendar,
  Check,
  CreditCard,
  Layers,
  RefreshCw,
  Smartphone,
  Trash2,
  TrendingUp,
} from 'lucide-react-native';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import {
  AnimatedChevron,
  AnimatedDisclosure,
  triggerSmoothLayout,
} from '../MotionPrimitives';
import { CurrencyFlagIcon } from '../CurrencyFlagIcon';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { resolveCardSkin } from '../../constants/cardSkins';
import { INVESTMENT_ONLY_TYPES, getInvestmentTypeMeta } from '../../constants/investments';
import {
  FX_CURRENCIES,
  formatForeignAmount,
  formatFxRateIdr,
  getFxCurrencyMeta,
  getFxRateToIdr,
  normalizeFxCode,
  roundFxRate,
} from '../../constants/currencies';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import {
  CreateAndBuyInvestmentParams,
  CreateAndBuyInvestmentResult,
  DeleteInvestmentAssetOptions,
  SaveInvestmentAssetInput,
} from '../../services/database';
import { Palette, Typography } from '../../theme/tokens';
import {
  CurrencyType,
  DepositRolloverMode,
  InvestmentAsset,
  InvestmentAssetType,
  Pocket,
  Transaction,
  Wallet,
} from '../../types';
import {
  DEPOSIT_ROLLOVER_OPTIONS,
  DEPOSIT_TENOR_PRESETS,
  DepositTenorPresetKey,
  computeDepositMaturityDate,
  computeDepositMetrics,
  diffDaysBetweenDates,
  getDefaultTaxRateForPrincipal,
  inferTenorPresetKey,
} from '../../utils/deposits';
import {
  formatCurrency,
  formatCurrencyInput,
  formatCurrencyNumberForInput,
  formatDate,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { BottomSheetModal } from '../BottomSheetModal';
import { CustomAlertModal } from '../CustomAlertModal';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { ModalHeader } from '../ModalHeader';
import { StableTextInput } from '../StableTextInput';
import { AmountInputModal } from './AmountInputModal';
import { DatePickerModal } from './DatePickerModal';
import { QuantityInputModal } from './QuantityInputModal';

const DEFAULT_RATE = 16000;

function renderAccountTypeIcon(rawType: string | undefined, size: number, color: string) {
  const t = (rawType || '').toLowerCase();
  if (t === 'cash') return <Banknote size={size} color={color} />;
  if (t === 'e-wallet' || t === 'ewallet') return <Smartphone size={size} color={color} />;
  if (t === 'credit card') return <CreditCard size={size} color={color} />;
  if (t === 'investment') return <TrendingUp size={size} color={color} />;
  if (t === 'e-money' || t === 'emoney') return <ContactlessCardIcon size={size} color={color} />;
  return <Building2 size={size} color={color} />;
}

interface InvestmentModalProps {
  visible: boolean;
  asset: InvestmentAsset | null;
  initialType?: InvestmentAssetType;
  initialFxCode?: string;
  wallets?: Wallet[];
  pockets?: Pocket[];
  transactions?: Transaction[];
  getUnallocated?: (walletId: string) => number;
  initialExchangeRate?: number;
  fxRatesToIdr?: Record<string, number>;
  onRefreshExchangeRate?: () => Promise<{ rate: number; ratesToIdr?: Record<string, number> } | any>;
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  onSave: (input: SaveInvestmentAssetInput) => Promise<boolean>;
  onCreateAndBuy?: (
    params: CreateAndBuyInvestmentParams
  ) => Promise<CreateAndBuyInvestmentResult | null>;
  onDelete?: (id: string, options?: DeleteInvestmentAssetOptions) => Promise<boolean>;
  onClose: () => void;
}

export const InvestmentModal: React.FC<InvestmentModalProps> = ({
  visible,
  asset,
  initialType,
  initialFxCode,
  wallets = [],
  pockets = [],
  transactions = [],
  getUnallocated,
  initialExchangeRate = DEFAULT_RATE,
  fxRatesToIdr,
  onRefreshExchangeRate,
  activeCurrency,
  privacyMode,
  onSave,
  onCreateAndBuy,
  onDelete,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const { todayStr } = useCurrentDate();
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const [createMode, setCreateMode] = useState<'buy' | 'existing'>('buy');
  const [type, setType] = useState<InvestmentAssetType>('gold');
  const [fxCode, setFxCode] = useState<string>('USD');
  const [name, setName] = useState<string>('');
  const [platform, setPlatform] = useState<string>('');
  const [currency, setCurrency] = useState<CurrencyType>('IDR');
  const [currentValue, setCurrentValue] = useState<number>(0);
  const [costBasis, setCostBasis] = useState<number>(0);
  const [walletId, setWalletId] = useState<string>('');
  const [pocketId, setPocketId] = useState<string>('');
  const [buyAmount, setBuyAmount] = useState<number>(0);
  const [assetAmountOverride, setAssetAmountOverride] = useState<number | null>(null);
  const [fxQtyOverride, setFxQtyOverride] = useState<number | null>(null);
  const [exchangeRate, setExchangeRate] = useState<number>(DEFAULT_RATE);
  const [refreshingRate, setRefreshingRate] = useState<boolean>(false);
  const [quantityStr, setQuantityStr] = useState<string>('');
  const [unitLabel, setUnitLabel] = useState<string>('g');
  const [notes, setNotes] = useState<string>('');
  const [showMoreDetails, setShowMoreDetails] = useState<boolean>(false);
  const [amountField, setAmountField] = useState<'current' | 'cost' | 'buy' | 'asset' | 'rate' | 'fxQty' | null>(null);
  const [quantityModalTarget, setQuantityModalTarget] = useState<'fxHeld' | 'invQty' | 'depositRate' | null>(null);
  const [depositRateStr, setDepositRateStr] = useState<string>('');
  const [depositTaxEnabled, setDepositTaxEnabled] = useState<boolean>(false);
  const [depositTaxManual, setDepositTaxManual] = useState<boolean>(false);
  const [depositStartDate, setDepositStartDate] = useState<string>(todayStr);
  const [depositMaturityDate, setDepositMaturityDate] = useState<string>(
    computeDepositMaturityDate(todayStr, '1m')
  );
  const [depositTenorPreset, setDepositTenorPreset] = useState<DepositTenorPresetKey>('1m');
  const [depositRolloverMode, setDepositRolloverMode] = useState<DepositRolloverMode>('non_aro');
  const [depositDatePickerTarget, setDepositDatePickerTarget] = useState<'start' | 'maturity' | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);

  const isEdit = Boolean(asset);
  const isFxMode = type === 'fx';
  const isDepositMode = type === 'deposit';
  const selectableWallets = useMemo(
    () => (isFxMode || isDepositMode ? wallets.filter((w) => w.currency === 'IDR') : wallets),
    [isFxMode, isDepositMode, wallets]
  );
  const canBuyNew = Boolean(onCreateAndBuy && selectableWallets.length > 0);
  const isBuyNow = !isEdit && canBuyNew && createMode === 'buy';
  const activeFxMeta = getFxCurrencyMeta(fxCode);

  const linkedTrades = useMemo(
    () => (asset ? transactions.filter((t) => t.investmentAssetId === asset.id) : []),
    [asset, transactions]
  );

  const hasArchivedLinkedTrade = useMemo(
    () =>
      linkedTrades.some(
        (t) =>
          Boolean(t.deletedWalletName || t.deletedPocketName) ||
          !wallets.some((w) => w.id === t.walletId) ||
          (t.pocketId ? !pockets.some((p) => p.id === t.pocketId) : false)
      ),
    [linkedTrades, wallets, pockets]
  );

  useSyncOnChange([visible, asset, initialType, initialFxCode], () => {
    if (!visible) {
      setAmountField(null);
      setQuantityModalTarget(null);
      setDepositDatePickerTarget(null);
      return;
    }
    setSaving(false);
    setDeleting(false);
    setAmountField(null);
    setQuantityModalTarget(null);
    setDepositDatePickerTarget(null);
    setFxQtyOverride(null);
    const safeUsdRate =
      Number.isFinite(initialExchangeRate) && initialExchangeRate > 0
        ? initialExchangeRate
        : DEFAULT_RATE;

    if (asset) {
      const assetIsFx = asset.type === 'fx';
      const assetIsDeposit = asset.type === 'deposit';
      const resolvedCode = normalizeFxCode(asset.unitLabel || asset.currency);
      const hasOptional = assetIsDeposit
        ? Boolean(asset.notes && asset.notes.trim())
        : Boolean(
            (asset.platform && asset.platform.trim()) ||
              (!assetIsFx && asset.quantity && asset.quantity > 0) ||
              (asset.notes && asset.notes.trim())
          );
      setCreateMode('existing');
      setType(asset.type);
      setFxCode(resolvedCode);
      setExchangeRate(
        assetIsFx
          ? getFxRateToIdr(resolvedCode, fxRatesToIdr, safeUsdRate)
          : safeUsdRate
      );
      setName(asset.name);
      setPlatform(asset.platform || '');
      setCurrency(assetIsFx || assetIsDeposit ? 'IDR' : asset.currency);
      setCurrentValue(asset.currentValue);
      setCostBasis(asset.costBasis);
      setBuyAmount(0);
      setAssetAmountOverride(null);
      setQuantityStr(asset.quantity && asset.quantity > 0 ? String(asset.quantity) : '');
      setUnitLabel(assetIsFx ? resolvedCode : asset.unitLabel || '');
      setNotes(asset.notes || '');
      setShowMoreDetails(hasOptional);
      if (assetIsDeposit) {
        const initStart = asset.startDate || todayStr;
        const initMaturity =
          asset.maturityDate || computeDepositMaturityDate(initStart, '1m');
        setDepositRateStr(
          asset.interestRate && asset.interestRate > 0 ? String(asset.interestRate) : ''
        );
        setDepositTaxEnabled((asset.taxRate ?? 0) > 0);
        setDepositTaxManual(true);
        setDepositStartDate(initStart);
        setDepositMaturityDate(initMaturity);
        setDepositTenorPreset(inferTenorPresetKey(initStart, initMaturity));
        setDepositRolloverMode(asset.rolloverMode || 'non_aro');
      } else {
        setDepositRateStr('');
        setDepositTaxEnabled(false);
        setDepositTaxManual(false);
        setDepositStartDate(todayStr);
        setDepositMaturityDate(computeDepositMaturityDate(todayStr, '1m'));
        setDepositTenorPreset('1m');
        setDepositRolloverMode('non_aro');
      }
    } else {
      const startType = initialType || 'gold';
      const startIsFx = startType === 'fx';
      const startIsDeposit = startType === 'deposit';
      const startCode = normalizeFxCode(initialFxCode || 'USD');
      const startFxMeta = getFxCurrencyMeta(startCode);
      const defMeta = getInvestmentTypeMeta(startType);
      const eligibleWallets =
        startIsFx || startIsDeposit ? wallets.filter((w) => w.currency === 'IDR') : wallets;
      const startCanBuy = Boolean(onCreateAndBuy && eligibleWallets.length > 0);
      setCreateMode(startCanBuy ? 'buy' : 'existing');
      setType(startType);
      setFxCode(startCode);
      setExchangeRate(
        startIsFx
          ? getFxRateToIdr(startCode, fxRatesToIdr, safeUsdRate)
          : safeUsdRate
      );
      setName(startIsFx ? startFxMeta.name : '');
      setPlatform('');
      setCurrency('IDR');
      setCurrentValue(0);
      setCostBasis(0);
      setBuyAmount(0);
      setAssetAmountOverride(null);
      setQuantityStr('');
      setUnitLabel(startIsFx ? startCode : defMeta.defaultUnit);
      setNotes('');
      setShowMoreDetails(false);
      setPocketId('');
      setDepositRateStr('');
      setDepositTaxEnabled(false);
      setDepositTaxManual(false);
      setDepositStartDate(todayStr);
      setDepositMaturityDate(computeDepositMaturityDate(todayStr, '1m'));
      setDepositTenorPreset('1m');
      setDepositRolloverMode('non_aro');
      if (eligibleWallets.length > 0) {
        const idrWallet =
          eligibleWallets.find((w) => w.currency === 'IDR') ||
          eligibleWallets.find((w) => w.currency === activeCurrency);
        setWalletId((idrWallet || eligibleWallets[0]).id);
      } else {
        setWalletId('');
      }
    }
  });

  const selectedWallet = useMemo(
    () => selectableWallets.find((w) => w.id === walletId) || selectableWallets[0] || null,
    [selectableWallets, walletId]
  );

  const walletPockets = useMemo(
    () => (selectedWallet ? pockets.filter((p) => p.walletId === selectedWallet.id) : []),
    [pockets, selectedWallet]
  );

  const wCurr: CurrencyType = selectedWallet?.currency || (isFxMode || isDepositMode ? 'IDR' : currency);
  const isCrossCurrency = Boolean(
    !isFxMode && !isDepositMode && isBuyNow && selectedWallet && selectedWallet.currency !== currency
  );

  const effectiveDepositPrincipal = isBuyNow ? buyAmount : currentValue;
  const parsedDepositRate = depositRateStr.trim()
    ? Number(depositRateStr.trim().replace(',', '.'))
    : 0;
  const safeDepositRate =
    Number.isFinite(parsedDepositRate) && parsedDepositRate >= 0 ? parsedDepositRate : 0;
  const depositTenorDays = diffDaysBetweenDates(depositStartDate, depositMaturityDate);
  const depositPreviewMetrics = useMemo(() => {
    if (!isDepositMode) return null;
    return computeDepositMetrics({
      principal: effectiveDepositPrincipal,
      interestRate: safeDepositRate,
      taxRate: depositTaxEnabled ? 20 : 0,
      startDate: depositStartDate,
      maturityDate: depositMaturityDate,
      todayStr,
      currency: 'IDR',
    });
  }, [
    isDepositMode,
    effectiveDepositPrincipal,
    safeDepositRate,
    depositTaxEnabled,
    depositStartDate,
    depositMaturityDate,
    todayStr,
  ]);

  const availableFunds = useMemo(() => {
    if (!selectedWallet) return 0;
    if (pocketId) {
      const p = walletPockets.find((item) => item.id === pocketId);
      return p ? p.balance : 0;
    }
    return getUnallocated ? getUnallocated(selectedWallet.id) : selectedWallet.balance;
  }, [selectedWallet, pocketId, walletPockets, getUnallocated]);

  const exceedsAvailable = Boolean(
    isBuyNow && buyAmount > availableFunds + (wCurr === 'USD' ? 0.005 : 0.01)
  );

  const computedAssetAmount = useMemo(() => {
    if (!isCrossCurrency) return buyAmount;
    if (assetAmountOverride !== null && assetAmountOverride >= 0) {
      return roundCurrencyAmount(assetAmountOverride, currency);
    }
    if (buyAmount <= 0 || exchangeRate <= 0) return 0;
    const raw =
      wCurr === 'IDR' && currency === 'USD'
        ? buyAmount / exchangeRate
        : buyAmount * exchangeRate;
    return roundCurrencyAmount(raw, currency);
  }, [isCrossCurrency, buyAmount, assetAmountOverride, currency, exchangeRate, wCurr]);

  const computedFxBuyQty = useMemo(() => {
    if (!isFxMode) return 0;
    if (fxQtyOverride !== null && fxQtyOverride >= 0) {
      return activeFxMeta.decimals === 0
        ? Math.round(fxQtyOverride)
        : Math.round(fxQtyOverride * 100) / 100;
    }
    if (buyAmount <= 0 || exchangeRate <= 0) return 0;
    const raw = buyAmount / exchangeRate;
    return activeFxMeta.decimals === 0
      ? Math.round(raw)
      : Math.round(raw * 100) / 100;
  }, [isFxMode, fxQtyOverride, buyAmount, exchangeRate, activeFxMeta.decimals]);

  const parsedFxHeldQty = useMemo(() => {
    const n = Number(quantityStr.trim().replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : 0;
  }, [quantityStr]);

  const fxLiveValuationIdr = useMemo(() => {
    if (!isFxMode) return currentValue;
    if (parsedFxHeldQty > 0 && exchangeRate > 0) {
      return roundCurrencyAmount(parsedFxHeldQty * exchangeRate, 'IDR');
    }
    return currentValue;
  }, [isFxMode, parsedFxHeldQty, exchangeRate, currentValue]);

  const pnlInfo = useMemo(() => {
    if (costBasis <= 0) return null;
    const effectiveVal = isFxMode ? fxLiveValuationIdr : currentValue;
    const effectiveCurr: CurrencyType = isFxMode ? 'IDR' : currency;
    const diff = roundCurrencyAmount(effectiveVal - costBasis, effectiveCurr);
    const pct = (diff / costBasis) * 100;
    return { diff, pct, currency: effectiveCurr };
  }, [isFxMode, fxLiveValuationIdr, currentValue, costBasis, currency]);

  const optionalSummary = useMemo(() => {
    if (isDepositMode) {
      return notes.trim() ? 'Note added' : 'Optional';
    }
    const parts: string[] = [];
    if (platform.trim()) parts.push(platform.trim());
    if (!isFxMode && quantityStr.trim()) {
      parts.push(
        privacyMode
          ? `••••${unitLabel.trim() ? ` ${unitLabel.trim()}` : ''}`
          : `${quantityStr.trim()}${unitLabel.trim() ? ` ${unitLabel.trim()}` : ''}`
      );
    }
    if (notes.trim()) parts.push('Note added');
    return parts.length > 0 ? parts.join(' · ') : 'Optional';
  }, [isDepositMode, isFxMode, platform, quantityStr, unitLabel, notes, privacyMode]);

  const typeDropdownOptions = useMemo<AnchoredDropdownOption[]>(
    () =>
      INVESTMENT_ONLY_TYPES.map((item) => {
        const { Icon } = item;
        return {
          value: item.type,
          label: item.label,
          icon: <Icon size={15} color={item.color} />,
          iconBg: item.tintBg,
        };
      }),
    []
  );

  const fxCurrencyDropdownOptions = useMemo<AnchoredDropdownOption[]>(
    () =>
      FX_CURRENCIES.map((c) => {
        const rate = getFxRateToIdr(c.code, fxRatesToIdr, initialExchangeRate);
        return {
          value: c.code,
          label: `${c.code} · ${c.name}`,
          rightText: formatFxRateIdr(rate),
          icon: <CurrencyFlagIcon code={c.code} size={22} />,
          iconBg: 'transparent',
        };
      }),
    [fxRatesToIdr, initialExchangeRate]
  );

  const walletDropdownOptions = useMemo<AnchoredDropdownOption[]>(
    () =>
      selectableWallets.map((w) => {
        const skin = resolveCardSkin(w);
        const iconBg = skin.gradient[0] || w.color || Palette.primary;
        const iconColor = skin.isDarkBackground ? Palette.white : skin.primaryText;
        const avail = getUnallocated ? getUnallocated(w.id) : w.balance;
        return {
          value: w.id,
          label: w.name?.trim() || w.type,
          subtitle: w.type,
          rightText: formatCurrency(avail, w.currency, privacyMode),
          icon: renderAccountTypeIcon(w.type, 14, iconColor),
          iconBg,
        };
      }),
    [selectableWallets, getUnallocated, privacyMode]
  );

  const pocketDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    if (!selectedWallet) return [];
    const unalloc = getUnallocated ? getUnallocated(selectedWallet.id) : selectedWallet.balance;
    return [
      {
        value: '',
        label: 'Main Balance',
        subtitle: 'Unallocated balance',
        rightText: formatCurrency(unalloc, selectedWallet.currency, privacyMode),
        icon: <Layers size={14} color={Palette.primary} />,
        iconBg: Palette.tintExpense,
      },
      ...walletPockets.map((p) => ({
        value: p.id,
        label: p.name,
        subtitle: 'Pocket',
        rightText: formatCurrency(p.balance, selectedWallet.currency, privacyMode),
        icon: <Layers size={14} color={Palette.accentTeal} />,
        iconBg: Palette.tintIncome,
      })),
    ];
  }, [selectedWallet, walletPockets, getUnallocated, privacyMode]);

  const handleSelectType = (nextType: InvestmentAssetType) => {
    AppHaptics.selection();
    const prevMeta = getInvestmentTypeMeta(type);
    const nextMeta = getInvestmentTypeMeta(nextType);
    setType(nextType);
    if (!unitLabel.trim() || unitLabel === prevMeta.defaultUnit) {
      setUnitLabel(nextMeta.defaultUnit);
    }
  };

  const handleSelectFxCode = (nextCode: string) => {
    AppHaptics.selection();
    const norm = normalizeFxCode(nextCode);
    const prevMeta = getFxCurrencyMeta(fxCode);
    const nextMeta = getFxCurrencyMeta(norm);
    setFxCode(norm);
    setUnitLabel(norm);
    setExchangeRate(getFxRateToIdr(norm, fxRatesToIdr, initialExchangeRate));
    setFxQtyOverride(null);
    if (!name.trim() || name.trim() === prevMeta.name) {
      setName(nextMeta.name);
    }
  };

  const handleRefreshRate = async () => {
    if (!onRefreshExchangeRate || refreshingRate) return;
    setRefreshingRate(true);
    AppHaptics.light();
    try {
      const res = await onRefreshExchangeRate();
      if (res) {
        if (isFxMode) {
          const nextRate = getFxRateToIdr(fxCode, res.ratesToIdr, res.rate);
          if (nextRate > 0) {
            setExchangeRate(nextRate);
            setFxQtyOverride(null);
          }
        } else if (res.rate > 0) {
          setExchangeRate(res.rate);
          setAssetAmountOverride(null);
        }
      }
    } finally {
      setRefreshingRate(false);
    }
  };

  const syncDepositAutoTax = (principal: number) => {
    if (isDepositMode && !depositTaxManual) {
      setDepositTaxEnabled(getDefaultTaxRateForPrincipal(principal, 'IDR') > 0);
    }
  };

  const handleSelectDepositTenor = (presetKey: DepositTenorPresetKey) => {
    AppHaptics.selection();
    setDepositTenorPreset(presetKey);
    if (presetKey === 'custom') {
      setDepositDatePickerTarget('maturity');
      return;
    }
    setDepositMaturityDate(computeDepositMaturityDate(depositStartDate, presetKey));
  };

  const applyQuickBuyRatio = (ratio: number) => {
    if (availableFunds <= 0) return;
    AppHaptics.selection();
    const nextVal = roundCurrencyAmount(availableFunds * ratio, wCurr);
    setBuyAmount(nextVal);
    syncDepositAutoTax(nextVal);
    setAssetAmountOverride(null);
    setFxQtyOverride(null);
  };

  const handleSubmit = async () => {
    if (saving || deleting) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      showAlert(
        isDepositMode ? 'Deposit Name Required' : isFxMode ? 'Name Required' : 'Asset Name Required',
        isDepositMode
          ? 'Enter a name for this time deposit (e.g. bluDeposit 3M).'
          : isFxMode
            ? 'Enter a label for this currency holding.'
            : 'Enter a name for this investment asset.',
        undefined,
        'warning'
      );
      return;
    }
    if (isDepositMode && depositTenorDays <= 0) {
      showAlert(
        'Invalid Dates',
        'Maturity date must be after the placement date.',
        undefined,
        'warning'
      );
      return;
    }
    const normalizedQty = Number(quantityStr.trim().replace(',', '.'));
    if (!isDepositMode && quantityStr.trim() && (!Number.isFinite(normalizedQty) || normalizedQty < 0)) {
      showAlert('Invalid Amount', 'Enter a valid non-negative number.', undefined, 'warning');
      return;
    }

    if (isBuyNow && onCreateAndBuy) {
      if (!selectedWallet) {
        showAlert('Account Required', 'Select an account to pay from.', undefined, 'warning');
        return;
      }
      if (buyAmount <= 0) {
        showAlert(
          'Amount Required',
          isDepositMode ? 'Enter the principal amount to place.' : 'Enter the purchase amount.',
          undefined,
          'warning'
        );
        return;
      }
      if (isFxMode && computedFxBuyQty <= 0) {
        showAlert('Invalid Currency Amount', 'Enter a valid foreign amount or rate.', undefined, 'warning');
        return;
      }
      if (exceedsAvailable) {
        showAlert(
          'Not Enough Funds',
          `Only ${formatCurrency(availableFunds, wCurr, privacyMode)} is available in this ${pocketId ? 'pocket' : 'account'}.`,
          undefined,
          'warning'
        );
        return;
      }
      Keyboard.dismiss();
      setSaving(true);
      try {
        const res = await onCreateAndBuy({
          name: trimmedName,
          type,
          platform: platform.trim(),
          currency: isFxMode || isDepositMode ? 'IDR' : currency,
          unitLabel: isFxMode ? fxCode : isDepositMode ? '' : unitLabel.trim(),
          walletId: selectedWallet.id,
          pocketId: pocketId || undefined,
          walletAmount: buyAmount,
          assetAmount: isCrossCurrency ? computedAssetAmount : undefined,
          exchangeRate: isCrossCurrency || isFxMode ? exchangeRate : undefined,
          quantity: isDepositMode ? 0 : isFxMode ? computedFxBuyQty : quantityStr.trim() ? normalizedQty : 0,
          notes: notes.trim(),
          interestRate: isDepositMode ? safeDepositRate : undefined,
          taxRate: isDepositMode ? (depositTaxEnabled ? 20 : 0) : undefined,
          startDate: isDepositMode ? depositStartDate : undefined,
          maturityDate: isDepositMode ? depositMaturityDate : undefined,
          tenorDays: isDepositMode ? depositTenorDays : undefined,
          rolloverMode: isDepositMode ? depositRolloverMode : undefined,
        });
        if (res) onClose();
      } finally {
        setSaving(false);
      }
      return;
    }

    Keyboard.dismiss();
    setSaving(true);
    try {
      const ok = await onSave({
        id: asset?.id,
        name: trimmedName,
        type,
        platform: platform.trim(),
        currency: isFxMode || isDepositMode ? 'IDR' : currency,
        quantity: isDepositMode ? 0 : quantityStr.trim() ? normalizedQty : 0,
        unitLabel: isFxMode ? fxCode : isDepositMode ? '' : unitLabel.trim(),
        costBasis: isDepositMode ? currentValue : costBasis,
        currentValue: isFxMode ? fxLiveValuationIdr : currentValue,
        linkedWalletId: '',
        notes: notes.trim(),
        interestRate: isDepositMode ? safeDepositRate : undefined,
        taxRate: isDepositMode ? (depositTaxEnabled ? 20 : 0) : undefined,
        startDate: isDepositMode ? depositStartDate : undefined,
        maturityDate: isDepositMode ? depositMaturityDate : undefined,
        tenorDays: isDepositMode ? depositTenorDays : undefined,
        rolloverMode: isDepositMode ? depositRolloverMode : undefined,
      });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!asset || !onDelete || saving || deleting) return;
    const title = isDepositMode
      ? 'Delete Deposit'
      : isFxMode
        ? 'Delete Currency'
        : 'Delete Asset';
    const runDelete = async (revertTrades: boolean) => {
      setDeleting(true);
      try {
        const ok = await onDelete(asset.id, { revertTrades });
        if (ok) onClose();
      } finally {
        setDeleting(false);
      }
    };

    if (linkedTrades.length === 0) {
      showAlert(
        title,
        `Remove "${asset.name}" from your portfolio?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              void runDelete(false);
            },
          },
        ],
        'warning'
      );
      return;
    }

    let tradeSummary = '';
    if (linkedTrades.length === 1) {
      const trade = linkedTrades[0];
      const w = wallets.find((item) => item.id === trade.walletId);
      const accountLabel = w?.name || trade.deletedWalletName || 'an account';
      const tradeKind = isDepositMode
        ? trade.type === 'expense'
          ? 'Placement'
          : /^Interest\s*·/i.test(trade.merchantName)
            ? 'Interest'
            : 'Disbursement'
        : trade.type === 'expense'
          ? 'Buy'
          : 'Sell';
      const amtStr = formatCurrency(trade.amount, trade.currency, privacyMode);
      tradeSummary = isDepositMode
        ? `1 linked entry (${tradeKind} ${amtStr} · ${accountLabel})`
        : `1 linked trade (${tradeKind} ${amtStr} · ${accountLabel})`;
    } else if (isDepositMode) {
      const placeCount = linkedTrades.filter((t) => t.type === 'expense').length;
      const payoutCount = linkedTrades.length - placeCount;
      const parts: string[] = [];
      if (placeCount > 0) parts.push(`${placeCount} ${placeCount === 1 ? 'placement' : 'placements'}`);
      if (payoutCount > 0) parts.push(`${payoutCount} ${payoutCount === 1 ? 'payout' : 'payouts'}`);
      tradeSummary = `${linkedTrades.length} linked entries (${parts.join(', ')})`;
    } else {
      const buyCount = linkedTrades.filter((t) => t.type === 'expense').length;
      const sellCount = linkedTrades.length - buyCount;
      const parts: string[] = [];
      if (buyCount > 0) parts.push(`${buyCount} ${buyCount === 1 ? 'buy' : 'buys'}`);
      if (sellCount > 0) parts.push(`${sellCount} ${sellCount === 1 ? 'sell' : 'sells'}`);
      tradeSummary = `${linkedTrades.length} linked trades (${parts.join(', ')})`;
    }

    const deleteOnlyLabel = isDepositMode ? 'Delete Deposit Only' : 'Delete Asset Only';
    const recordNoun = isDepositMode ? 'deposit records' : 'trade records';
    const entityNoun = isDepositMode ? 'deposit' : 'asset';

    if (hasArchivedLinkedTrade) {
      showAlert(
        title,
        `"${asset.name}" has ${tradeSummary}. Automatic balance reversal is unavailable because a linked account or pocket was deleted.\n\nYou can still remove this ${entityNoun} while keeping your transaction history.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: deleteOnlyLabel,
            style: 'destructive',
            onPress: () => {
              void runDelete(false);
            },
          },
        ],
        'warning'
      );
      return;
    }

    showAlert(
      title,
      `"${asset.name}" has ${tradeSummary}.\n\nDelete those ${recordNoun} and restore your account balance, or remove the ${entityNoun} only?`,
      [
        {
          text: 'Delete & Revert Balance',
          style: 'destructive',
          onPress: () => {
            void runDelete(true);
          },
        },
        {
          text: deleteOnlyLabel,
          style: 'secondary',
          onPress: () => {
            void runDelete(false);
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ],
      'warning'
    );
  };

  const canSave =
    !saving &&
    !deleting &&
    Boolean(name.trim()) &&
    (!isDepositMode || depositTenorDays > 0) &&
    (!isBuyNow || (Boolean(selectedWallet) && buyAmount > 0 && !exceedsAvailable && (!isFxMode || computedFxBuyQty > 0)));
  const activeMeta = getInvestmentTypeMeta(type);

  const primaryCtaLabel = isEdit
    ? 'Save Changes'
    : isBuyNow
      ? isDepositMode
        ? buyAmount > 0
          ? `Place ${formatCurrency(buyAmount, 'IDR', privacyMode)}`
          : 'Place Deposit'
        : isFxMode
          ? computedFxBuyQty > 0
            ? `Buy ${formatForeignAmount(computedFxBuyQty, fxCode, privacyMode)}`
            : `Buy ${fxCode}`
          : buyAmount > 0
            ? `Buy ${formatCurrency(buyAmount, wCurr, privacyMode)}`
            : 'Buy Investment'
      : isDepositMode
        ? 'Save Deposit'
        : isFxMode
          ? 'Save Currency'
          : 'Save Holding';

  const modalTitle = isDepositMode
    ? isEdit
      ? 'Edit Deposit'
      : isBuyNow
        ? 'Place Deposit'
        : 'Add Deposit'
    : isFxMode
      ? isEdit
        ? 'Edit Currency'
        : isBuyNow
          ? `Buy ${fxCode}`
          : 'Add Currency'
      : isEdit
        ? 'Edit Investment'
        : isBuyNow
          ? 'Buy Investment'
          : 'Add Holding';

  const heroDisplayCurr: CurrencyType = isBuyNow
    ? wCurr
    : isFxMode || isDepositMode
      ? 'IDR'
      : currency;
  const heroNumericVal = isBuyNow
    ? buyAmount
    : isFxMode
      ? fxLiveValuationIdr
      : currentValue;
  const heroDisplayStr =
    heroNumericVal > 0
      ? privacyMode
        ? '••••••'
        : formatCurrencyNumberForInput(heroNumericVal, heroDisplayCurr)
      : '0';
  const heroCanTap = isBuyNow || !isFxMode;

  return (
    <BottomSheetModal visible={visible} onClose={onClose} fullPage>
      <ModalHeader
        title={modalTitle}
        subtitle={
          isEdit
            ? isFxMode
              ? `${activeFxMeta.code} · ${activeFxMeta.name}`
              : activeMeta.label
            : undefined
        }
        leadingIcon="close"
        onClose={onClose}
      />

      <View style={styles.bodyWrap}>
        <KeyboardSafeContainer
          extraBottomSpace={28}
          contentContainerStyle={styles.scrollContent}
        >
          {/* 1. Create Mode Toggle: Buy/Place Now | Existing Holding/Deposit */}
          {!isEdit && canBuyNew ? (
            <View style={styles.segmentTrack}>
              {(
                [
                  { key: 'buy', label: isDepositMode ? 'Place Now' : 'Buy Now' },
                  {
                    key: 'existing',
                    label: isDepositMode ? 'Existing Deposit' : 'Existing Holding',
                  },
                ] as const
              ).map(({ key, label }) => {
                const active = createMode === key;
                return (
                  <TouchableOpacity
                    key={key}
                    style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    onPress={() => {
                      if (createMode === key) return;
                      AppHaptics.selection();
                      setCreateMode(key);
                    }}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.segmentText,
                        active && styles.segmentTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {/* 2. Amount-First Centered Hero */}
          <TouchableOpacity
            style={styles.amountHeroTap}
            disabled={!heroCanTap}
            onPress={() => {
              AppHaptics.light();
              Keyboard.dismiss();
              setAmountField(isBuyNow ? 'buy' : 'current');
            }}
            activeOpacity={heroCanTap ? 0.75 : 1}
            accessibilityRole={heroCanTap ? 'button' : 'text'}
            accessibilityLabel={isBuyNow ? 'Set purchase amount' : 'Set current value'}
          >
            <Text style={styles.amountHeroCurrency}>
              {heroDisplayCurr === 'IDR' ? 'Rp' : '$'}
            </Text>
            <Text
              style={[
                styles.amountHeroValue,
                heroNumericVal === 0 && styles.amountHeroPlaceholder,
                exceedsAvailable && { color: Palette.error },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.58}
            >
              {heroDisplayStr}
            </Text>
          </TouchableOpacity>

          {/* Hero Contextual Subtitle / Live P&L / Available Funds */}
          <View style={styles.heroMetaSlot}>
            {isBuyNow ? (
              <>
                {exceedsAvailable ? (
                  <Text style={styles.errorMetaText} numberOfLines={1}>
                    Exceeds available balance ({formatCurrency(availableFunds, wCurr, privacyMode)})
                  </Text>
                ) : (
                  <Text style={styles.metaText} numberOfLines={1}>
                    Available: {formatCurrency(availableFunds, wCurr, privacyMode)}
                  </Text>
                )}
                {availableFunds > 0 ? (
                  <View style={styles.quickRatioRow}>
                    {[
                      { label: '25%', ratio: 0.25 },
                      { label: '50%', ratio: 0.5 },
                      { label: 'All', ratio: 1 },
                    ].map((item, idx) => (
                      <React.Fragment key={item.label}>
                        {idx > 0 ? (
                          <Text style={styles.ratioSep} accessibilityElementsHidden>
                            |
                          </Text>
                        ) : null}
                        <TouchableOpacity
                          onPress={() => applyQuickBuyRatio(item.ratio)}
                          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                          activeOpacity={0.7}
                        >
                          <Text style={styles.ratioLinkText}>{item.label}</Text>
                        </TouchableOpacity>
                      </React.Fragment>
                    ))}
                  </View>
                ) : null}
              </>
            ) : (
              <>
                {isDepositMode ? (
                  <Text style={styles.metaText} numberOfLines={1}>
                    {depositPreviewMetrics && depositPreviewMetrics.netInterest > 0
                      ? privacyMode
                        ? 'Principal (IDR)'
                        : `Principal · +${formatCurrency(depositPreviewMetrics.netInterest, 'IDR', false)} est. net`
                      : 'Principal (IDR)'}
                  </Text>
                ) : isFxMode ? (
                  <Text style={styles.metaText} numberOfLines={1}>
                    {`Live value · 1 ${fxCode} = ${formatFxRateIdr(exchangeRate)}`}
                  </Text>
                ) : currency === 'USD' && currentValue > 0 ? (
                  <Text style={styles.metaText} numberOfLines={1}>
                    {`≈ ${formatCurrency(roundCurrencyAmount(currentValue * exchangeRate, 'IDR'), 'IDR', privacyMode)} · 1 USD = ${formatFxRateIdr(exchangeRate)}`}
                  </Text>
                ) : (
                  <Text style={styles.metaText} numberOfLines={1}>
                    Current value
                  </Text>
                )}

                {!isDepositMode && pnlInfo ? (
                  <View style={styles.pnlInlineRow}>
                    {!privacyMode ? (
                      pnlInfo.diff >= 0 ? (
                        <ArrowUpRight size={13} color={Palette.success} strokeWidth={2.4} />
                      ) : (
                        <ArrowDownRight size={13} color={Palette.error} strokeWidth={2.4} />
                      )
                    ) : null}
                    <Text
                      style={[
                        styles.pnlInlineText,
                        {
                          color: privacyMode
                            ? Palette.muted
                            : pnlInfo.diff >= 0
                              ? Palette.success
                              : Palette.error,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      {privacyMode
                        ? '••••••'
                        : `${pnlInfo.diff >= 0 ? '+' : '-'}${formatCurrency(Math.abs(pnlInfo.diff), pnlInfo.currency, false)} (${pnlInfo.pct >= 0 ? '+' : ''}${pnlInfo.pct.toFixed(1)}%)`}
                    </Text>
                  </View>
                ) : null}
              </>
            )}
          </View>

          {/* 3. Unified Warm-White Details Card */}
          <View style={styles.detailsCard}>
            {isDepositMode ? (
              <>
                <Text style={styles.fieldLabel}>Deposit Name</Text>
                <StableTextInput
                  style={styles.textInput}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. bluDeposit 3M, Krom Max 6M"
                  placeholderTextColor={Palette.mutedSoft}
                  maxLength={80}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Bank / Platform</Text>
                <StableTextInput
                  style={styles.textInput}
                  value={platform}
                  onChangeText={setPlatform}
                  placeholder="e.g. blu, Krom Bank, Bank Jago, BCA"
                  placeholderTextColor={Palette.mutedSoft}
                  maxLength={60}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />

                <View style={[styles.rowTwo, { marginTop: 14 }]}>
                  <View style={styles.halfCol}>
                    <Text style={styles.fieldLabel}>Interest (% p.a.)</Text>
                    <TouchableOpacity
                      style={styles.tapValueField}
                      onPress={() => {
                        AppHaptics.light();
                        Keyboard.dismiss();
                        setQuantityModalTarget('depositRate');
                      }}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel="Set annual interest rate"
                    >
                      <Text
                        style={[
                          styles.tapValueText,
                          safeDepositRate <= 0 && styles.tapValuePlaceholder,
                        ]}
                        numberOfLines={1}
                      >
                        {safeDepositRate > 0 ? `${safeDepositRate}% p.a.` : 'e.g. 5.5%'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.halfCol}>
                    <Text style={styles.fieldLabel}>PPh Final (20%)</Text>
                    <View style={styles.taxToggleRow}>
                      <Text style={styles.taxToggleLabel} numberOfLines={1}>
                        {depositTaxEnabled ? '20% tax' : 'Tax-free'}
                      </Text>
                      <Switch
                        value={depositTaxEnabled}
                        onValueChange={(val) => {
                          AppHaptics.selection();
                          setDepositTaxManual(true);
                          setDepositTaxEnabled(val);
                        }}
                        trackColor={{ false: Palette.hairline, true: `${Palette.primary}55` }}
                        thumbColor={depositTaxEnabled ? Palette.primary : Palette.white}
                      />
                    </View>
                  </View>
                </View>
                <Text style={styles.depositHintText}>
                  Auto-enabled above Rp 7.5M principal (PP 131/2000).
                </Text>

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Tenor</Text>
                <View style={styles.tenorChipRow}>
                  {DEPOSIT_TENOR_PRESETS.map((preset) => {
                    const active = depositTenorPreset === preset.key;
                    return (
                      <TouchableOpacity
                        key={preset.key}
                        style={[styles.tenorChip, active && styles.tenorChipActive]}
                        onPress={() => handleSelectDepositTenor(preset.key)}
                        activeOpacity={0.75}
                      >
                        <Text
                          style={[
                            styles.tenorChipText,
                            active && styles.tenorChipTextActive,
                          ]}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <View style={[styles.rowTwo, { marginTop: 12 }]}>
                  <View style={styles.halfCol}>
                    <Text style={styles.microLabel}>Placed Date</Text>
                    <TouchableOpacity
                      style={[styles.tapValueField, styles.tapDateRow]}
                      onPress={() => {
                        AppHaptics.light();
                        Keyboard.dismiss();
                        setDepositDatePickerTarget('start');
                      }}
                      activeOpacity={0.75}
                    >
                      <Calendar size={13} color={Palette.muted} />
                      <Text style={styles.tapValueText} numberOfLines={1}>
                        {formatDate(depositStartDate)}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.halfCol}>
                    <Text style={styles.microLabel}>Maturity Date</Text>
                    <TouchableOpacity
                      style={[styles.tapValueField, styles.tapDateRow]}
                      onPress={() => {
                        AppHaptics.light();
                        Keyboard.dismiss();
                        setDepositDatePickerTarget('maturity');
                      }}
                      activeOpacity={0.75}
                    >
                      <Calendar size={13} color={Palette.primary} />
                      <Text style={styles.tapValueText} numberOfLines={1}>
                        {formatDate(depositMaturityDate)}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>At Maturity</Text>
                <View style={styles.inlineSegmentTrack}>
                  {DEPOSIT_ROLLOVER_OPTIONS.map((opt) => {
                    const selected = depositRolloverMode === opt.value;
                    return (
                      <TouchableOpacity
                        key={opt.value}
                        style={[styles.inlineSegmentBtn, selected && styles.inlineSegmentBtnActive]}
                        onPress={() => {
                          AppHaptics.selection();
                          setDepositRolloverMode(opt.value);
                        }}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                      >
                        <Text
                          style={[
                            styles.inlineSegmentText,
                            selected && styles.inlineSegmentTextActive,
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={styles.depositHintText}>
                  {DEPOSIT_ROLLOVER_OPTIONS.find((o) => o.value === depositRolloverMode)?.shortDesc}
                </Text>

                {depositPreviewMetrics &&
                effectiveDepositPrincipal > 0 &&
                depositPreviewMetrics.grossInterest > 0 ? (
                  <View style={styles.depositPreviewCard}>
                    <View style={styles.depositPreviewRow}>
                      <Text style={styles.depositPreviewLabel}>
                        Est. Gross ({depositPreviewMetrics.tenorDays}d)
                      </Text>
                      <Text style={styles.depositPreviewVal}>
                        {formatCurrency(depositPreviewMetrics.grossInterest, 'IDR', privacyMode)}
                      </Text>
                    </View>
                    <View style={styles.depositPreviewRow}>
                      <Text style={styles.depositPreviewLabel}>
                        {depositTaxEnabled ? 'PPh Final (20%)' : 'Tax (0%)'}
                      </Text>
                      <Text style={styles.depositPreviewVal}>
                        {depositTaxEnabled && depositPreviewMetrics.taxAmount > 0
                          ? privacyMode
                            ? '••••••'
                            : `-${formatCurrency(depositPreviewMetrics.taxAmount, 'IDR', false)}`
                          : 'Rp 0'}
                      </Text>
                    </View>
                    <View style={styles.depositPreviewRow}>
                      <Text style={styles.depositPreviewLabel}>Est. Net Interest</Text>
                      <Text
                        style={[
                          styles.depositPreviewVal,
                          { color: privacyMode ? Palette.muted : Palette.success },
                        ]}
                      >
                        {privacyMode
                          ? '••••••'
                          : `+${formatCurrency(depositPreviewMetrics.netInterest, 'IDR', false)}`}
                      </Text>
                    </View>
                    <View style={styles.depositPreviewDivider} />
                    <View style={styles.depositPreviewRow}>
                      <Text style={styles.depositPreviewTotalLabel}>At Maturity</Text>
                      <Text style={styles.depositPreviewTotalVal}>
                        {formatCurrency(depositPreviewMetrics.maturityValue, 'IDR', privacyMode)}
                      </Text>
                    </View>
                  </View>
                ) : null}
              </>
            ) : isFxMode ? (
              <>
                <Text style={styles.fieldLabel}>
                  {isEdit ? 'Currency (Locked)' : 'Currency'}
                </Text>
                <AnchoredDropdown
                  value={fxCode}
                  options={fxCurrencyDropdownOptions}
                  onSelect={handleSelectFxCode}
                  disabled={isEdit}
                  accessibilityLabel="Foreign currency"
                  showSelectedRightText
                />

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Label</Text>
                <StableTextInput
                  style={styles.textInput}
                  value={name}
                  onChangeText={setName}
                  placeholder={`e.g. ${activeFxMeta.name}, bluValas ${activeFxMeta.code}`}
                  placeholderTextColor={Palette.mutedSoft}
                  maxLength={80}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />
              </>
            ) : (
              <>
                <Text style={styles.fieldLabel}>Asset Class</Text>
                <AnchoredDropdown
                  value={type}
                  options={typeDropdownOptions}
                  onSelect={(val) => handleSelectType(val as InvestmentAssetType)}
                  accessibilityLabel="Investment type"
                />

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Asset Name</Text>
                <StableTextInput
                  style={styles.textInput}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Antam Gold, ORI025, NVDA"
                  placeholderTextColor={Palette.mutedSoft}
                  maxLength={80}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>
                  {isEdit ? 'Asset Currency (Locked)' : 'Asset Currency'}
                </Text>
                <View style={[styles.inlineSegmentTrack, isEdit && styles.inlineSegmentTrackDisabled]}>
                  {(['IDR', 'USD'] as const).map((curr) => {
                    const selected = currency === curr;
                    return (
                      <TouchableOpacity
                        key={curr}
                        style={[styles.inlineSegmentBtn, selected && styles.inlineSegmentBtnActive]}
                        disabled={isEdit}
                        onPress={() => {
                          if (isEdit || currency === curr) return;
                          AppHaptics.selection();
                          const rate = exchangeRate > 0 ? exchangeRate : DEFAULT_RATE;
                          if (!isBuyNow) {
                            const convertVal = (v: number) => {
                              if (v <= 0) return 0;
                              const raw = curr === 'USD' ? v / rate : v * rate;
                              return roundCurrencyAmount(raw, curr);
                            };
                            setCurrentValue((prev) => convertVal(prev));
                            setCostBasis((prev) => convertVal(prev));
                          }
                          setCurrency(curr);
                          setAssetAmountOverride(null);
                        }}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityState={{ selected, disabled: isEdit }}
                      >
                        <Text
                          style={[
                            styles.inlineSegmentText,
                            selected && styles.inlineSegmentTextActive,
                          ]}
                        >
                          {curr === 'USD' ? 'USD (Auto → IDR)' : 'IDR'}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {/* Hairline Divider into Purchase Source OR Cost Basis / Quantity */}
            {!isDepositMode || isBuyNow ? <View style={styles.cardDivider} /> : null}

            {isBuyNow ? (
              <>
                <Text style={styles.fieldLabel}>
                  {isDepositMode ? 'Fund From Account' : 'Pay From Account'}
                </Text>
                <AnchoredDropdown
                  value={selectedWallet?.id || ''}
                  options={walletDropdownOptions}
                  onSelect={(val) => {
                    const nextWallet = selectableWallets.find((w) => w.id === val);
                    const currencyChanged = Boolean(nextWallet && nextWallet.currency !== wCurr);
                    setWalletId(val);
                    setPocketId('');
                    setAssetAmountOverride(null);
                    setFxQtyOverride(null);
                    if (currencyChanged) {
                      setBuyAmount(0);
                    }
                  }}
                  placeholder={isFxMode || isDepositMode ? 'No IDR account available' : 'Select account'}
                  disabled={selectableWallets.length === 0}
                  accessibilityLabel="Pay from account"
                  showSelectedRightText
                />

                {walletPockets.length > 0 ? (
                  <>
                    <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Pocket</Text>
                    <AnchoredDropdown
                      value={pocketId}
                      options={pocketDropdownOptions}
                      onSelect={(val) => setPocketId(val)}
                      placeholder="Main Balance"
                      accessibilityLabel="Select pocket"
                      showSelectedRightText
                    />
                  </>
                ) : null}

                {isFxMode || isCrossCurrency ? (
                  <View style={styles.conversionBlock}>
                    <View style={styles.conversionHeader}>
                      <Text style={styles.conversionTitle}>
                        {isFxMode ? `IDR → ${fxCode}` : `${wCurr} → ${currency}`}
                      </Text>
                      {onRefreshExchangeRate ? (
                        <TouchableOpacity
                          style={styles.refreshLinkBtn}
                          onPress={handleRefreshRate}
                          disabled={refreshingRate}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
                          activeOpacity={0.7}
                        >
                          {refreshingRate ? (
                            <ActivityIndicator size="small" color={Palette.primary} />
                          ) : (
                            <>
                              <RefreshCw size={12} color={Palette.primary} strokeWidth={2.2} />
                              <Text style={styles.refreshLinkText}>Live Rate</Text>
                            </>
                          )}
                        </TouchableOpacity>
                      ) : null}
                    </View>

                    <View style={styles.rowTwo}>
                      <View style={styles.halfCol}>
                        <Text style={styles.microLabel}>
                          {`Rate (1 ${isFxMode ? fxCode : 'USD'})`}
                        </Text>
                        <TouchableOpacity
                          style={styles.tapValueField}
                          onPress={() => {
                            AppHaptics.light();
                            setAmountField('rate');
                          }}
                          activeOpacity={0.75}
                        >
                          <Text style={styles.tapValueText} numberOfLines={1}>
                            {isFxMode
                              ? formatFxRateIdr(exchangeRate)
                              : formatCurrencyInput(String(Math.round(exchangeRate)), 'IDR')}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={styles.halfCol}>
                        <Text style={styles.microLabel}>
                          {isFxMode ? `Received (${fxCode})` : `Asset Value (${currency})`}
                        </Text>
                        <TouchableOpacity
                          style={styles.tapValueField}
                          onPress={() => {
                            AppHaptics.light();
                            setAmountField(isFxMode ? 'fxQty' : 'asset');
                          }}
                          activeOpacity={0.75}
                        >
                          <Text style={styles.tapValueText} numberOfLines={1}>
                            {isFxMode
                              ? formatForeignAmount(computedFxBuyQty, fxCode, privacyMode)
                              : formatCurrency(computedAssetAmount, currency, privacyMode)}
                          </Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ) : null}
              </>
            ) : isFxMode ? (
              <>
                <Text style={styles.fieldLabel}>{`Amount Held (${fxCode})`}</Text>
                <TouchableOpacity
                  style={styles.tapValueField}
                  onPress={() => {
                    AppHaptics.light();
                    Keyboard.dismiss();
                    setQuantityModalTarget('fxHeld');
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={`Set amount held in ${fxCode}`}
                >
                  <Text
                    style={[
                      styles.tapValueText,
                      !quantityStr.trim() && styles.tapValuePlaceholder,
                    ]}
                    numberOfLines={1}
                  >
                    {quantityStr.trim()
                      ? privacyMode
                        ? '••••••'
                        : `${quantityStr.trim()} ${fxCode}`
                      : `e.g. ${activeFxMeta.decimals === 0 ? '50000' : '500'}`}
                  </Text>
                </TouchableOpacity>

                <Text style={[styles.fieldLabel, { marginTop: 14 }]}>
                  Cost Basis in IDR (optional)
                </Text>
                <TouchableOpacity
                  style={styles.tapValueField}
                  onPress={() => {
                    AppHaptics.light();
                    setAmountField('cost');
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Set purchase cost in IDR"
                >
                  <Text
                    style={[
                      styles.tapValueText,
                      costBasis === 0 && styles.tapValuePlaceholder,
                    ]}
                    numberOfLines={1}
                  >
                    {formatCurrency(costBasis, 'IDR', privacyMode)}
                  </Text>
                </TouchableOpacity>
              </>
            ) : isDepositMode ? null : (
              <>
                <Text style={styles.fieldLabel}>Cost Basis (optional)</Text>
                <TouchableOpacity
                  style={styles.tapValueField}
                  onPress={() => {
                    AppHaptics.light();
                    setAmountField('cost');
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Set purchase cost"
                >
                  <Text
                    style={[
                      styles.tapValueText,
                      costBasis === 0 && styles.tapValuePlaceholder,
                    ]}
                    numberOfLines={1}
                  >
                    {formatCurrency(costBasis, currency, privacyMode)}
                  </Text>
                </TouchableOpacity>
              </>
            )}
          </View>

          {/* 4. Progressive Disclosure: More Details */}
          <View style={styles.optionalCard}>
            <TouchableOpacity
              style={styles.optionalToggleRow}
              onPress={() => {
                AppHaptics.selection();
                triggerSmoothLayout();
                setShowMoreDetails((prev) => !prev);
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityState={{ expanded: showMoreDetails }}
            >
              <View style={styles.optionalLeft}>
                <Text style={styles.optionalTitle}>More Details</Text>
                <Text style={styles.optionalHint} numberOfLines={1}>
                  {optionalSummary}
                </Text>
              </View>
              <AnimatedChevron
                open={showMoreDetails}
                size={16}
                color={Palette.muted}
              />
            </TouchableOpacity>

            {showMoreDetails ? (
              <AnimatedDisclosure>
                <View style={styles.optionalBody}>
                  {!isDepositMode ? (
                    <>
                      <Text style={styles.fieldLabel}>Platform</Text>
                      <StableTextInput
                        style={styles.textInput}
                        value={platform}
                        onChangeText={setPlatform}
                        placeholder={isFxMode ? 'e.g. bluValas, BCA, Cash' : 'e.g. Bibit, Pegadaian'}
                        placeholderTextColor={Palette.mutedSoft}
                        maxLength={60}
                      />
                    </>
                  ) : null}

                  {!isFxMode && !isDepositMode ? (
                    <View style={[styles.rowTwo, { marginTop: 14 }]}>
                      <View style={styles.halfCol}>
                        <Text style={styles.fieldLabel}>Quantity</Text>
                        <TouchableOpacity
                          style={styles.tapValueField}
                          onPress={() => {
                            AppHaptics.light();
                            Keyboard.dismiss();
                            setQuantityModalTarget('invQty');
                          }}
                          activeOpacity={0.75}
                          accessibilityRole="button"
                          accessibilityLabel="Set investment quantity"
                        >
                          <Text
                            style={[
                              styles.tapValueText,
                              !quantityStr.trim() && styles.tapValuePlaceholder,
                            ]}
                            numberOfLines={1}
                          >
                            {quantityStr.trim()
                              ? privacyMode
                                ? '••••••'
                                : quantityStr.trim()
                              : '0'}
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ width: 110 }}>
                        <Text style={styles.fieldLabel}>Unit</Text>
                        <StableTextInput
                          style={styles.textInput}
                          value={unitLabel}
                          onChangeText={setUnitLabel}
                          placeholder="g / lots"
                          placeholderTextColor={Palette.mutedSoft}
                          maxLength={20}
                        />
                      </View>
                    </View>
                  ) : null}

                  <Text style={[styles.fieldLabel, !isDepositMode && { marginTop: 14 }]}>Notes</Text>
                  <StableTextInput
                    style={[styles.textInput, styles.notesInput]}
                    value={notes}
                    onChangeText={setNotes}
                    placeholder={
                      isDepositMode
                        ? 'Bilyet number, promo rate, branch contact'
                        : 'Broker ref, maturity date, etc.'
                    }
                    placeholderTextColor={Palette.mutedSoft}
                    multiline
                    maxLength={300}
                  />
                </View>
              </AnimatedDisclosure>
            ) : null}
          </View>

          {/* 5. Progressive Disclosure: Delete Asset in Edit mode */}
          {isEdit && onDelete ? (
            <TouchableOpacity
              style={[styles.deleteInlineRow, (deleting || saving) && { opacity: 0.55 }]}
              onPress={handleConfirmDelete}
              disabled={deleting || saving}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Delete investment asset"
            >
              {deleting ? (
                <ActivityIndicator size="small" color={Palette.error} />
              ) : (
                <Trash2 size={15} color={Palette.error} />
              )}
              <Text style={styles.deleteInlineText}>
                {deleting
                  ? 'Deleting...'
                  : isDepositMode
                    ? 'Delete Deposit'
                    : isFxMode
                      ? 'Delete Currency'
                      : 'Delete Asset'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </KeyboardSafeContainer>

        {/* Pinned Unified Terracotta Primary CTA */}
        {!isKeyboardVisible ? (
          <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <TouchableOpacity
              style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]}
              onPress={handleSubmit}
              disabled={!canSave}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={primaryCtaLabel}
              accessibilityState={{ disabled: !canSave, busy: saving }}
            >
              {saving ? (
                <ActivityIndicator size="small" color={Palette.white} />
              ) : (
                <>
                  {isBuyNow ? (
                    <ArrowUpRight size={17} color={Palette.white} strokeWidth={2.3} />
                  ) : (
                    <Check size={17} color={Palette.white} strokeWidth={2.3} />
                  )}
                  <Text style={styles.saveBtnText} numberOfLines={1}>
                    {primaryCtaLabel}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <AmountInputModal
        visible={amountField !== null}
        title={
          amountField === 'buy'
            ? isDepositMode
              ? 'Principal Amount (IDR)'
              : `Purchase Amount (${wCurr})`
            : amountField === 'rate'
              ? `Exchange Rate (1 ${isFxMode ? fxCode : 'USD'} → IDR)`
              : amountField === 'fxQty'
                ? `Amount Received (${fxCode})`
                : amountField === 'asset'
                  ? `Asset Value (${currency})`
                  : amountField === 'cost'
                    ? isFxMode
                      ? 'Cost Basis (IDR)'
                      : 'Cost Basis'
                    : isDepositMode
                      ? 'Principal Amount (IDR)'
                      : 'Current Value'
        }
        subtitle={name.trim() || (isFxMode ? activeFxMeta.name : activeMeta.label)}
        initialAmount={
          amountField === 'buy'
            ? buyAmount > 0
              ? formatCurrencyNumberForInput(buyAmount, wCurr)
              : ''
            : amountField === 'rate'
              ? formatCurrencyNumberForInput(
                  exchangeRate >= 100 ? Math.round(exchangeRate) : exchangeRate,
                  exchangeRate >= 100 ? 'IDR' : 'USD'
                )
              : amountField === 'fxQty'
                ? computedFxBuyQty > 0
                  ? formatCurrencyNumberForInput(
                      computedFxBuyQty,
                      activeFxMeta.decimals === 0 ? 'IDR' : 'USD'
                    )
                  : ''
                : amountField === 'asset'
                  ? computedAssetAmount > 0
                    ? formatCurrencyNumberForInput(computedAssetAmount, currency)
                    : ''
                  : amountField === 'cost'
                    ? costBasis > 0
                      ? formatCurrencyNumberForInput(costBasis, isFxMode ? 'IDR' : currency)
                      : ''
                    : currentValue > 0
                      ? formatCurrencyNumberForInput(currentValue, currency)
                      : ''
        }
        currency={
          amountField === 'buy'
            ? wCurr
            : amountField === 'rate'
              ? exchangeRate >= 100
                ? 'IDR'
                : 'USD'
              : amountField === 'fxQty'
                ? activeFxMeta.decimals === 0
                  ? 'IDR'
                  : 'USD'
                : isFxMode
                  ? 'IDR'
                  : currency
        }
        prefixLabel={
          amountField === 'rate'
            ? 'Rp'
            : amountField === 'fxQty'
              ? fxCode
              : undefined
        }
        confirmLabel={amountField === 'rate' ? 'Set Rate' : undefined}
        privacyMode={privacyMode}
        allowZero={amountField === 'current' || amountField === 'cost'}
        onConfirm={(_fmt, val) => {
          if (amountField === 'buy') {
            const clean = roundCurrencyAmount(Math.max(0, val), wCurr);
            setBuyAmount(clean);
            syncDepositAutoTax(clean);
            setAssetAmountOverride(null);
            setFxQtyOverride(null);
          } else if (amountField === 'rate') {
            if (val > 0) {
              setExchangeRate(roundFxRate(val));
              setAssetAmountOverride(null);
              setFxQtyOverride(null);
            }
          } else if (amountField === 'fxQty') {
            const cleanQty =
              activeFxMeta.decimals === 0
                ? Math.round(Math.max(0, val))
                : Math.round(Math.max(0, val) * 100) / 100;
            setFxQtyOverride(cleanQty);
            if (cleanQty > 0 && exchangeRate > 0) {
              setBuyAmount(roundCurrencyAmount(cleanQty * exchangeRate, 'IDR'));
            }
          } else if (amountField === 'asset') {
            setAssetAmountOverride(roundCurrencyAmount(Math.max(0, val), currency));
          } else if (amountField === 'cost') {
            setCostBasis(roundCurrencyAmount(Math.max(0, val), isFxMode ? 'IDR' : currency));
          } else {
            const clean = roundCurrencyAmount(Math.max(0, val), isDepositMode ? 'IDR' : currency);
            setCurrentValue(clean);
            syncDepositAutoTax(clean);
          }
          setAmountField(null);
        }}
        onClose={() => setAmountField(null)}
      />

      <QuantityInputModal
        visible={quantityModalTarget !== null}
        title={
          quantityModalTarget === 'depositRate'
            ? 'Interest Rate (% p.a.)'
            : quantityModalTarget === 'fxHeld'
              ? `Amount Held (${fxCode})`
              : unitLabel.trim()
                ? `Quantity (${unitLabel.trim()})`
                : 'Quantity'
        }
        subtitle={name.trim() || (isFxMode ? activeFxMeta.name : activeMeta.label)}
        initialValue={quantityModalTarget === 'depositRate' ? depositRateStr : quantityStr}
        unitLabel={
          quantityModalTarget === 'depositRate'
            ? '% p.a.'
            : quantityModalTarget === 'fxHeld'
              ? fxCode
              : unitLabel.trim()
        }
        maxDecimals={
          quantityModalTarget === 'depositRate'
            ? 2
            : quantityModalTarget === 'fxHeld'
              ? activeFxMeta.decimals === 0
                ? 0
                : 4
              : 6
        }
        maxIntegerDigits={quantityModalTarget === 'depositRate' ? 2 : 12}
        allowZero
        privacyMode={quantityModalTarget === 'depositRate' ? false : privacyMode}
        onConfirm={(normalizedStr) => {
          if (quantityModalTarget === 'depositRate') {
            setDepositRateStr(normalizedStr);
          } else {
            setQuantityStr(normalizedStr);
          }
          setQuantityModalTarget(null);
        }}
        onClose={() => setQuantityModalTarget(null)}
      />

      <DatePickerModal
        visible={depositDatePickerTarget !== null}
        selectedDate={
          depositDatePickerTarget === 'start' ? depositStartDate : depositMaturityDate
        }
        onSelectDate={(selected) => {
          if (depositDatePickerTarget === 'start') {
            setDepositStartDate(selected);
            if (depositTenorPreset !== 'custom') {
              setDepositMaturityDate(computeDepositMaturityDate(selected, depositTenorPreset));
            } else if (diffDaysBetweenDates(selected, depositMaturityDate) <= 0) {
              setDepositMaturityDate(computeDepositMaturityDate(selected, '1m'));
            }
          } else {
            setDepositMaturityDate(selected);
            setDepositTenorPreset(inferTenorPresetKey(depositStartDate, selected));
          }
          setDepositDatePickerTarget(null);
        }}
        onClose={() => setDepositDatePickerTarget(null)}
      />

      <CustomAlertModal
        visible={alertConfig.visible}
        alertId={alertConfig.id}
        title={alertConfig.title}
        message={alertConfig.message}
        buttons={alertConfig.buttons}
        type={alertConfig.type}
        onClose={() => hideAlert(alertConfig.id)}
      />
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  bodyWrap: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },

  /* ── 1. Calm Segmented Toggle ──────────────────────────────────────── */
  segmentTrack: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 3,
    marginBottom: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentBtnActive: {
    backgroundColor: Palette.white,
  },
  segmentText: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.muted,
  },
  segmentTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },

  /* ── 2. Amount-First Centered Hero ─────────────────────────────────── */
  amountHeroTap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 18,
    paddingBottom: 6,
  },
  amountHeroCurrency: {
    ...Typography.subheading,
    fontSize: 20,
    fontWeight: '600',
    color: Palette.muted,
  },
  amountHeroValue: {
    ...Typography.display,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  amountHeroPlaceholder: {
    color: Palette.mutedSoft,
  },
  heroMetaSlot: {
    alignItems: 'center',
    gap: 6,
    marginBottom: 18,
  },
  metaText: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
  },
  errorMetaText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.error,
  },
  quickRatioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  ratioLinkText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  ratioSep: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.hairline,
  },
  pnlInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pnlInlineText: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },

  /* ── 3. Unified Warm-White Details Card ────────────────────────────── */
  detailsCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 16,
    marginBottom: 16,
  },
  fieldLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    ...Typography.body,
    fontSize: 14.5,
    color: Palette.ink,
  },
  notesInput: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  inlineSegmentTrack: {
    flexDirection: 'row',
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 11,
    padding: 3,
  },
  inlineSegmentTrackDisabled: {
    opacity: 0.62,
  },
  inlineSegmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inlineSegmentBtnActive: {
    backgroundColor: Palette.white,
  },
  inlineSegmentText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.muted,
  },
  inlineSegmentTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginVertical: 16,
  },
  conversionBlock: {
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  conversionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  conversionTitle: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.ink,
  },
  refreshLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  refreshLinkText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
  },
  rowTwo: {
    flexDirection: 'row',
    gap: 10,
  },
  halfCol: {
    flex: 1,
    minWidth: 0,
  },
  microLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginBottom: 5,
  },
  tapValueField: {
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  tapValueText: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  tapValuePlaceholder: {
    color: Palette.mutedSoft,
  },
  tapDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  taxToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 11,
    paddingLeft: 12,
    paddingRight: 6,
    minHeight: 42,
  },
  taxToggleLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '500',
    color: Palette.ink,
    flexShrink: 1,
  },
  depositHintText: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '400',
    color: Palette.muted,
    marginTop: 6,
  },
  tenorChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tenorChip: {
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    borderRadius: 9,
    backgroundColor: Palette.surfaceSoft,
  },
  tenorChipActive: {
    backgroundColor: Palette.primary,
  },
  tenorChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.bodyStrong,
  },
  tenorChipTextActive: {
    color: Palette.white,
    fontWeight: '500',
  },
  depositPreviewCard: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    gap: 6,
  },
  depositPreviewRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
  },
  depositPreviewLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.muted,
  },
  depositPreviewVal: {
    ...Typography.mono,
    fontSize: 12.5,
    fontWeight: '500',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  depositPreviewDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginVertical: 2,
  },
  depositPreviewTotalLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '500',
    color: Palette.ink,
  },
  depositPreviewTotalVal: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },

  /* ── 4. Optional Disclosure Card ───────────────────────────────────── */
  optionalCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  optionalToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    gap: 12,
  },
  optionalLeft: {
    flex: 1,
    minWidth: 0,
  },
  optionalTitle: {
    ...Typography.subheading,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  optionalHint: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 1,
  },
  optionalBody: {
    paddingBottom: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },

  /* ── 5. Progressive Disclosure Delete Row ──────────────────────────── */
  deleteInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: `${Palette.error}26`,
    backgroundColor: Palette.white,
  },
  deleteInlineText: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.error,
  },

  /* ── Sticky Footer ─────────────────────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  saveBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  saveBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
