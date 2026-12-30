import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Building2,
  CreditCard,
  Layers,
  RefreshCw,
  Smartphone,
  TrendingUp,
} from 'lucide-react-native';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import {
  AnimatedChevron,
  AnimatedDisclosure,
  triggerSmoothLayout,
} from '../MotionPrimitives';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { resolveCardSkin } from '../../constants/cardSkins';
import { getInvestmentTypeMeta } from '../../constants/investments';
import {
  formatForeignAmount,
  formatFxRateIdr,
  getFxCurrencyMeta,
  getFxRateToIdr,
  normalizeFxCode,
  roundFxRate,
} from '../../constants/currencies';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import {
  ExecuteInvestmentTradeParams,
  ExecuteInvestmentTradeResult,
} from '../../services/database';
import { Palette, Typography } from '../../theme/tokens';
import { CurrencyType, InvestmentAsset, Pocket, Wallet } from '../../types';
import {
  formatCurrency,
  formatCurrencyInput,
  formatCurrencyNumberForInput,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { BottomSheetModal } from '../BottomSheetModal';
import { CustomAlertModal } from '../CustomAlertModal';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { ModalHeader } from '../ModalHeader';
import { StableTextInput } from '../StableTextInput';
import { AmountInputModal } from './AmountInputModal';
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

interface InvestmentTradeModalProps {
  visible: boolean;
  asset: InvestmentAsset | null;
  initialAction: 'buy' | 'sell';
  wallets: Wallet[];
  pockets: Pocket[];
  getUnallocated: (walletId: string) => number;
  initialExchangeRate: number;
  fxRatesToIdr?: Record<string, number>;
  onRefreshExchangeRate?: () => Promise<{ rate: number; ratesToIdr?: Record<string, number> } | any>;
  privacyMode: boolean;
  onExecute: (params: ExecuteInvestmentTradeParams) => Promise<ExecuteInvestmentTradeResult | null>;
  onClose: () => void;
}

export const InvestmentTradeModal: React.FC<InvestmentTradeModalProps> = ({
  visible,
  asset,
  initialAction,
  wallets,
  pockets,
  getUnallocated,
  initialExchangeRate,
  fxRatesToIdr,
  onRefreshExchangeRate,
  privacyMode,
  onExecute,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const [action, setAction] = useState<'buy' | 'sell'>('buy');
  const [walletId, setWalletId] = useState<string>('');
  const [pocketId, setPocketId] = useState<string>('');
  const [walletAmount, setWalletAmount] = useState<number>(0);
  const [assetAmountOverride, setAssetAmountOverride] = useState<number | null>(null);
  const [fxQtyOverride, setFxQtyOverride] = useState<number | null>(null);
  const [exchangeRate, setExchangeRate] = useState<number>(DEFAULT_RATE);
  const [quantityStr, setQuantityStr] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [showOptionalDetails, setShowOptionalDetails] = useState<boolean>(false);
  const [amountModalTarget, setAmountModalTarget] = useState<'wallet' | 'asset' | 'rate' | 'fxQty' | null>(null);
  const [quantityModalVisible, setQuantityModalVisible] = useState<boolean>(false);
  const [refreshingRate, setRefreshingRate] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  // Track whether quantityStr was auto-filled by a quick ratio button (25% / 50% / All)
  // so a subsequent manual hero-amount edit clears it instead of silently wiping 100% of the holding.
  const quantityAutoFilledRef = useRef<boolean>(false);

  const isFxAsset = asset?.type === 'fx';
  const fxCode = normalizeFxCode(asset?.unitLabel || asset?.currency);
  const fxMeta = getFxCurrencyMeta(fxCode);
  const fxDecimals = fxMeta.decimals;

  const tradeWallets = useMemo(
    () => (isFxAsset ? wallets.filter((w) => w.currency === 'IDR') : wallets),
    [isFxAsset, wallets]
  );

  useSyncOnChange([visible, asset, initialAction], () => {
    if (!visible) {
      setAmountModalTarget(null);
      setQuantityModalVisible(false);
      return;
    }
    const assetCanSell = Boolean(
      asset &&
        (asset.type === 'fx'
          ? (asset.quantity ?? 0) > 0
          : asset.currentValue > 0 || (asset.quantity ?? 0) > 0)
    );
    setAction(initialAction === 'sell' && !assetCanSell ? 'buy' : initialAction);
    setSubmitting(false);
    setAmountModalTarget(null);
    setQuantityModalVisible(false);
    setWalletAmount(0);
    setAssetAmountOverride(null);
    setFxQtyOverride(null);
    setQuantityStr('');
    quantityAutoFilledRef.current = false;
    setNotes('');
    setShowOptionalDetails(false);
    setPocketId('');
    const safeUsdRate =
      Number.isFinite(initialExchangeRate) && initialExchangeRate > 0
        ? initialExchangeRate
        : DEFAULT_RATE;
    if (asset && asset.type === 'fx') {
      const code = normalizeFxCode(asset.unitLabel || asset.currency);
      setExchangeRate(getFxRateToIdr(code, fxRatesToIdr, safeUsdRate));
    } else {
      setExchangeRate(safeUsdRate);
    }
    const eligibleWallets =
      asset && asset.type === 'fx'
        ? wallets.filter((w) => w.currency === 'IDR')
        : wallets;
    if (asset && eligibleWallets.length > 0) {
      const idrWallet = eligibleWallets.find((w) => w.currency === 'IDR');
      const sameCurr = eligibleWallets.find((w) => w.currency === asset.currency);
      setWalletId((idrWallet || sameCurr || eligibleWallets[0]).id);
    } else {
      setWalletId(eligibleWallets[0]?.id || '');
    }
  });

  const selectedWallet = useMemo(
    () => tradeWallets.find((w) => w.id === walletId) || tradeWallets[0] || null,
    [tradeWallets, walletId]
  );

  const walletPockets = useMemo(
    () => (selectedWallet ? pockets.filter((p) => p.walletId === selectedWallet.id) : []),
    [pockets, selectedWallet]
  );

  const isCrossCurrency = Boolean(
    asset && !isFxAsset && selectedWallet && selectedWallet.currency !== asset.currency
  );

  const computedAssetAmount = useMemo(() => {
    if (!asset || !selectedWallet) return 0;
    if (!isCrossCurrency) return walletAmount;
    if (assetAmountOverride !== null && assetAmountOverride >= 0) {
      return roundCurrencyAmount(assetAmountOverride, asset.currency);
    }
    if (walletAmount <= 0 || exchangeRate <= 0) return 0;
    const raw =
      selectedWallet.currency === 'IDR' && asset.currency === 'USD'
        ? walletAmount / exchangeRate
        : walletAmount * exchangeRate;
    return roundCurrencyAmount(raw, asset.currency);
  }, [asset, selectedWallet, isCrossCurrency, walletAmount, assetAmountOverride, exchangeRate]);

  const computedFxQty = !isFxAsset
    ? 0
    : fxQtyOverride !== null && fxQtyOverride >= 0
      ? fxDecimals === 0
        ? Math.round(fxQtyOverride)
        : Math.round(fxQtyOverride * 100) / 100
      : walletAmount > 0 && exchangeRate > 0
        ? fxDecimals === 0
          ? Math.round(walletAmount / exchangeRate)
          : Math.round((walletAmount / exchangeRate) * 100) / 100
        : 0;

  const availableSourceFunds = useMemo(() => {
    if (!selectedWallet) return 0;
    if (pocketId) {
      const p = walletPockets.find((item) => item.id === pocketId);
      return p ? p.balance : 0;
    }
    return getUnallocated(selectedWallet.id);
  }, [selectedWallet, pocketId, walletPockets, getUnallocated]);

  const walletDropdownOptions = useMemo<AnchoredDropdownOption[]>(
    () =>
      tradeWallets.map((w) => {
        const skin = resolveCardSkin(w);
        const iconBg = skin.gradient[0] || w.color || Palette.primary;
        const iconColor = skin.isDarkBackground ? Palette.white : skin.primaryText;
        return {
          value: w.id,
          label: w.name?.trim() || w.type,
          subtitle: w.type,
          rightText: formatCurrency(getUnallocated(w.id), w.currency, privacyMode),
          icon: renderAccountTypeIcon(w.type, 14, iconColor),
          iconBg,
        };
      }),
    [tradeWallets, getUnallocated, privacyMode]
  );

  const pocketDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    if (!selectedWallet) return [];
    return [
      {
        value: '',
        label: 'Main Balance',
        subtitle: 'Unallocated balance',
        rightText: formatCurrency(getUnallocated(selectedWallet.id), selectedWallet.currency, privacyMode),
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

  const handleRefreshRate = async () => {
    if (!onRefreshExchangeRate || refreshingRate) return;
    setRefreshingRate(true);
    AppHaptics.light();
    try {
      const res = await onRefreshExchangeRate();
      if (res) {
        if (isFxAsset) {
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

  if (!asset) return null;

  const meta = getInvestmentTypeMeta(asset.type);
  const wCurr: CurrencyType = selectedWallet?.currency || (isFxAsset ? 'IDR' : asset.currency);
  const aCurr: CurrencyType = asset.currency;
  const isBuy = action === 'buy';
  const exceedsAvailable = Boolean(
    isBuy && walletAmount > availableSourceFunds + (wCurr === 'USD' ? 0.005 : 0.01)
  );
  const currentFxHoldingQty = asset.quantity && asset.quantity > 0 ? asset.quantity : 0;
  const canSell = isFxAsset
    ? currentFxHoldingQty > 0
    : asset.currentValue > 0 || (asset.quantity ?? 0) > 0;
  const exceedsFxHolding = Boolean(
    isFxAsset && !isBuy && currentFxHoldingQty > 0 && computedFxQty > currentFxHoldingQty + 1e-6
  );

  const parsedManualQty =
    !isFxAsset && quantityStr.trim() ? Number(quantityStr.trim().replace(',', '.')) : 0;
  const invalidManualQty = Boolean(
    !isFxAsset && quantityStr.trim() && (!Number.isFinite(parsedManualQty) || parsedManualQty < 0)
  );
  const exceedsAssetQty = Boolean(
    !isFxAsset &&
      !isBuy &&
      asset.quantity &&
      asset.quantity > 0 &&
      Number.isFinite(parsedManualQty) &&
      parsedManualQty > asset.quantity + 1e-6
  );

  const fxLiveBalanceIdr = roundCurrencyAmount(currentFxHoldingQty * exchangeRate, 'IDR');
  const holdingValueInWalletCurr = isFxAsset
    ? fxLiveBalanceIdr
    : aCurr === 'USD' && wCurr === 'IDR'
      ? roundCurrencyAmount(asset.currentValue * exchangeRate, 'IDR')
      : aCurr === 'IDR' && wCurr === 'USD'
        ? exchangeRate > 0
          ? roundCurrencyAmount(asset.currentValue / exchangeRate, 'USD')
          : 0
        : asset.currentValue;

  const quickBaseAmount = isBuy ? availableSourceFunds : holdingValueInWalletCurr;

  const applyQuickRatio = (ratio: number) => {
    if (quickBaseAmount <= 0) return;
    AppHaptics.selection();
    if (!isBuy && isFxAsset && currentFxHoldingQty > 0) {
      const targetQty =
        fxDecimals === 0
          ? Math.round(currentFxHoldingQty * ratio)
          : Math.round(currentFxHoldingQty * ratio * 100) / 100;
      setFxQtyOverride(targetQty);
      setWalletAmount(roundCurrencyAmount(targetQty * exchangeRate, 'IDR'));
      return;
    }
    const nextVal = roundCurrencyAmount(quickBaseAmount * ratio, wCurr);
    setWalletAmount(nextVal);
    setAssetAmountOverride(null);
    setFxQtyOverride(null);
    if (!isBuy && !isFxAsset && asset.quantity && asset.quantity > 0) {
      const scaledQty = Number((asset.quantity * ratio).toFixed(6));
      setQuantityStr(scaledQty > 0 ? String(scaledQty) : '');
      quantityAutoFilledRef.current = scaledQty > 0;
    }
  };

  const canSubmit =
    !submitting &&
    Boolean(selectedWallet) &&
    walletAmount > 0 &&
    !exceedsAvailable &&
    !exceedsFxHolding &&
    !invalidManualQty &&
    !exceedsAssetQty &&
    (isBuy || canSell) &&
    (!isFxAsset || computedFxQty > 0);

  const handleSubmit = async () => {
    if (!selectedWallet || submitting) return;
    if (walletAmount <= 0) {
      showAlert('Amount Required', 'Enter a valid trade amount.', undefined, 'warning');
      return;
    }
    if (exceedsAvailable) {
      showAlert(
        'Not Enough Funds',
        `Only ${formatCurrency(availableSourceFunds, wCurr, privacyMode)} is available in this ${pocketId ? 'pocket' : 'account'}.`,
        undefined,
        'warning'
      );
      return;
    }
    if (exceedsFxHolding) {
      showAlert(
        'Exceeds Holding',
        `You only hold ${formatForeignAmount(currentFxHoldingQty, fxCode, privacyMode)}.`,
        undefined,
        'warning'
      );
      return;
    }
    const parsedQty = isFxAsset
      ? computedFxQty
      : quantityStr.trim()
        ? Number(quantityStr.trim().replace(',', '.'))
        : 0;
    if (!isFxAsset && quantityStr.trim() && (!Number.isFinite(parsedQty) || parsedQty < 0)) {
      showAlert('Invalid Quantity', 'Enter a valid non-negative quantity.', undefined, 'warning');
      return;
    }
    if (exceedsAssetQty) {
      showAlert(
        'Exceeds Holding',
        `You only hold ${asset.quantity}${asset.unitLabel ? ` ${asset.unitLabel}` : ''}.`,
        undefined,
        'warning'
      );
      return;
    }
    Keyboard.dismiss();
    setSubmitting(true);
    try {
      const res = await onExecute({
        assetId: asset.id,
        action,
        walletId: selectedWallet.id,
        pocketId: pocketId || undefined,
        walletAmount,
        assetAmount: isCrossCurrency ? computedAssetAmount : undefined,
        exchangeRate: isCrossCurrency || isFxAsset ? exchangeRate : undefined,
        quantity: parsedQty,
        notes: notes.trim(),
      });
      if (res) {
        onClose();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const ctaLabel = isFxAsset
    ? computedFxQty > 0
      ? `${isBuy ? 'Buy' : 'Sell'} ${formatForeignAmount(computedFxQty, fxCode, privacyMode)}`
      : isBuy
        ? `Buy ${fxCode}`
        : `Sell ${fxCode}`
    : walletAmount > 0
      ? `${isBuy ? 'Buy' : 'Sell'} ${formatCurrency(walletAmount, wCurr, privacyMode)}`
      : isBuy
        ? 'Buy'
        : 'Sell';

  const headerSubtitle = isFxAsset
    ? `${formatForeignAmount(currentFxHoldingQty, fxCode, privacyMode)} · ${formatCurrency(fxLiveBalanceIdr, 'IDR', privacyMode)}`
    : `${meta.label} · ${formatCurrency(asset.currentValue, aCurr, privacyMode)}`;

  const formattedHeroNum =
    walletAmount > 0
      ? privacyMode
        ? '••••••'
        : formatCurrencyNumberForInput(walletAmount, wCurr)
      : '0';

  const optionalSummary = [
    !isFxAsset && quantityStr.trim()
      ? privacyMode
        ? `••••${asset.unitLabel ? ` ${asset.unitLabel}` : ''}`
        : `${quantityStr.trim()}${asset.unitLabel ? ` ${asset.unitLabel}` : ''}`
      : '',
    notes.trim() ? 'Note added' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const sellQuickQuantities =
    !isBuy && !isFxAsset && asset.quantity && asset.quantity > 0
      ? [
          { label: '25%', value: Number((asset.quantity * 0.25).toFixed(6)) },
          { label: '50%', value: Number((asset.quantity * 0.5).toFixed(6)) },
          { label: 'All', value: Number(asset.quantity.toFixed(6)) },
        ].filter((item) => item.value > 0)
      : undefined;

  return (
    <BottomSheetModal visible={visible} onClose={onClose} fullPage>
      <ModalHeader
        title={`${isBuy ? 'Buy' : 'Sell'} ${asset.name}`}
        subtitle={headerSubtitle}
        leadingIcon="close"
        onClose={onClose}
      />

      <View style={styles.bodyWrap}>
        <KeyboardSafeContainer
          extraBottomSpace={28}
          contentContainerStyle={styles.scrollContent}
        >
          {/* 1. Calm Segmented Toggle (1:1 ManualTxModal) */}
          <View style={styles.segmentTrack}>
            {(['buy', 'sell'] as const).map((mode) => {
              const active = action === mode;
              const isBuyMode = mode === 'buy';
              const isDisabled = !isBuyMode && !canSell;
              return (
                <TouchableOpacity
                  key={mode}
                  style={[
                    styles.segmentBtn,
                    active && styles.segmentBtnActive,
                    isDisabled && styles.segmentBtnDisabled,
                  ]}
                  disabled={isDisabled}
                  onPress={() => {
                    if (action === mode || isDisabled) return;
                    AppHaptics.selection();
                    setAction(mode);
                    setWalletAmount(0);
                    setAssetAmountOverride(null);
                    setFxQtyOverride(null);
                    setQuantityStr('');
                    quantityAutoFilledRef.current = false;
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active, disabled: isDisabled }}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      active && (isBuyMode ? styles.segmentTextBuy : styles.segmentTextSell),
                      isDisabled && styles.segmentTextDisabled,
                    ]}
                  >
                    {isBuyMode ? 'Buy' : 'Sell'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 2. Amount-First Centered Hero (1:1 TransferModal & ManualTxModal) */}
          <TouchableOpacity
            style={styles.amountHeroTap}
            onPress={() => {
              AppHaptics.light();
              Keyboard.dismiss();
              setAmountModalTarget('wallet');
            }}
            activeOpacity={0.75}
            accessibilityRole="button"
            accessibilityLabel="Enter trade amount"
          >
            <Text style={styles.amountHeroCurrency}>{wCurr === 'IDR' ? 'Rp' : '$'}</Text>
            <Text
              style={[
                styles.amountHeroValue,
                walletAmount === 0 && styles.amountHeroPlaceholder,
                (exceedsAvailable || exceedsFxHolding || exceedsAssetQty || invalidManualQty) && {
                  color: Palette.error,
                },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.58}
            >
              {formattedHeroNum}
            </Text>
          </TouchableOpacity>

          {/* Live Availability / Holding Meta + Subtle 25% | 50% | All Links */}
          <View style={styles.heroMetaSlot}>
            {isFxAsset && tradeWallets.length === 0 ? (
              <Text style={styles.errorMetaText} numberOfLines={2}>
                Create an IDR account first to trade foreign currencies
              </Text>
            ) : exceedsAvailable ? (
              <Text style={styles.errorMetaText} numberOfLines={1}>
                Exceeds available balance ({formatCurrency(availableSourceFunds, wCurr, privacyMode)})
              </Text>
            ) : exceedsFxHolding ? (
              <Text style={styles.errorMetaText} numberOfLines={1}>
                Exceeds holding ({formatForeignAmount(currentFxHoldingQty, fxCode, privacyMode)})
              </Text>
            ) : exceedsAssetQty ? (
              <Text style={styles.errorMetaText} numberOfLines={1}>
                Exceeds holding ({asset.quantity}{asset.unitLabel ? ` ${asset.unitLabel}` : ''})
              </Text>
            ) : invalidManualQty ? (
              <Text style={styles.errorMetaText} numberOfLines={1}>
                Enter a valid non-negative quantity
              </Text>
            ) : (
              <Text style={styles.availMetaText} numberOfLines={1}>
                {isBuy
                  ? `Available: ${formatCurrency(availableSourceFunds, wCurr, privacyMode)}`
                  : isFxAsset && currentFxHoldingQty > 0
                    ? `Held: ${formatForeignAmount(currentFxHoldingQty, fxCode, privacyMode)}`
                    : `Held: ${formatCurrency(holdingValueInWalletCurr, wCurr, privacyMode)}`}
              </Text>
            )}

            {quickBaseAmount > 0 ? (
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
                      onPress={() => applyQuickRatio(item.ratio)}
                      hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`Fill ${item.label}`}
                    >
                      <Text style={styles.ratioLinkText}>{item.label}</Text>
                    </TouchableOpacity>
                  </React.Fragment>
                ))}
              </View>
            ) : null}
          </View>

          {/* 3. Unified Warm-White Details Card */}
          <View style={styles.detailsCard}>
            <Text style={styles.fieldLabel}>
              {isBuy ? 'Pay From Account' : 'Receive Into Account'}
            </Text>
            <AnchoredDropdown
              value={selectedWallet?.id || ''}
              options={walletDropdownOptions}
              onSelect={(val) => {
                const nextWallet = tradeWallets.find((w) => w.id === val);
                const currencyChanged = Boolean(nextWallet && nextWallet.currency !== wCurr);
                setWalletId(val);
                setPocketId('');
                setAssetAmountOverride(null);
                setFxQtyOverride(null);
                if (currencyChanged) {
                  setWalletAmount(0);
                  if (quantityAutoFilledRef.current) {
                    setQuantityStr('');
                    quantityAutoFilledRef.current = false;
                  }
                }
              }}
              placeholder={isFxAsset ? 'No IDR account available' : 'Select account'}
              disabled={tradeWallets.length === 0}
              accessibilityLabel={isBuy ? 'Pay from account' : 'Receive into account'}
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

            {/* Hairline Conversion Section (zero box-in-box clutter) */}
            {isFxAsset || isCrossCurrency ? (
              <View style={styles.conversionBlock}>
                <View style={styles.conversionHeader}>
                  <Text style={styles.conversionTitle}>
                    {isFxAsset
                      ? isBuy
                        ? `IDR → ${fxCode}`
                        : `${fxCode} → IDR`
                      : `${wCurr} → ${aCurr}`}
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
                      {`Rate (1 ${isFxAsset ? fxCode : 'USD'})`}
                    </Text>
                    <TouchableOpacity
                      style={styles.tapValueField}
                      onPress={() => {
                        AppHaptics.light();
                        setAmountModalTarget('rate');
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.tapValueText} numberOfLines={1}>
                        {isFxAsset
                          ? formatFxRateIdr(exchangeRate)
                          : formatCurrencyInput(String(Math.round(exchangeRate)), 'IDR')}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <View style={styles.halfCol}>
                    <Text style={styles.microLabel}>
                      {isFxAsset
                        ? `${isBuy ? 'Received' : 'Sold'} (${fxCode})`
                        : `Asset Value (${aCurr})`}
                    </Text>
                    <TouchableOpacity
                      style={styles.tapValueField}
                      onPress={() => {
                        AppHaptics.light();
                        setAmountModalTarget(isFxAsset ? 'fxQty' : 'asset');
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={styles.tapValueText} numberOfLines={1}>
                        {isFxAsset
                          ? formatForeignAmount(computedFxQty, fxCode, privacyMode)
                          : formatCurrency(computedAssetAmount, aCurr, privacyMode)}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : null}
          </View>

          {/* 4. Progressive Disclosure: Quantity & Notes */}
          <View style={styles.optionalCard}>
            <TouchableOpacity
              style={styles.optionalToggleRow}
              onPress={() => {
                AppHaptics.selection();
                triggerSmoothLayout();
                setShowOptionalDetails((prev) => !prev);
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityState={{ expanded: showOptionalDetails }}
            >
              <View style={styles.optionalLeft}>
                <Text style={styles.optionalTitle}>
                  {isFxAsset ? 'Notes' : 'Quantity & Notes'}
                </Text>
                <Text style={styles.optionalHint} numberOfLines={1}>
                  {optionalSummary || 'Optional'}
                </Text>
              </View>
              <AnimatedChevron
                open={showOptionalDetails}
                size={16}
                color={Palette.muted}
              />
            </TouchableOpacity>

            {showOptionalDetails ? (
              <AnimatedDisclosure>
                <View style={styles.optionalBody}>
                  {!isFxAsset ? (
                    <View style={{ marginBottom: 14 }}>
                      <Text style={styles.fieldLabel}>
                        {`Quantity${asset.unitLabel ? ` (${asset.unitLabel})` : ''}`}
                      </Text>
                      <TouchableOpacity
                        style={styles.tapValueField}
                        onPress={() => {
                          AppHaptics.light();
                          Keyboard.dismiss();
                          setQuantityModalVisible(true);
                        }}
                        activeOpacity={0.75}
                        accessibilityRole="button"
                        accessibilityLabel="Set trade quantity"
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
                              : `${quantityStr.trim()}${asset.unitLabel ? ` ${asset.unitLabel}` : ''}`
                            : asset.quantity && asset.quantity > 0
                              ? privacyMode
                                ? 'Optional'
                                : `Holding: ${asset.quantity}${asset.unitLabel ? ` ${asset.unitLabel}` : ''}`
                              : '0'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ) : null}

                  <Text style={styles.fieldLabel}>Notes</Text>
                  <StableTextInput
                    style={styles.textInput}
                    value={notes}
                    onChangeText={setNotes}
                    placeholder={isFxAsset ? 'Bank spread or rate note' : 'Order ref or broker fee'}
                    placeholderTextColor={Palette.mutedSoft}
                    maxLength={200}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />
                </View>
              </AnimatedDisclosure>
            ) : null}
          </View>
        </KeyboardSafeContainer>

        {/* Pinned Unified Terracotta Primary CTA */}
        {!isKeyboardVisible ? (
          <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <TouchableOpacity
              style={[styles.submitBtn, !canSubmit && styles.submitBtnDisabled]}
              onPress={handleSubmit}
              disabled={!canSubmit}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={ctaLabel}
              accessibilityState={{ disabled: !canSubmit, busy: submitting }}
            >
              {submitting ? (
                <ActivityIndicator size="small" color={Palette.white} />
              ) : (
                <>
                  {isBuy ? (
                    <ArrowUpRight size={17} color={Palette.white} strokeWidth={2.3} />
                  ) : (
                    <ArrowDownLeft size={17} color={Palette.white} strokeWidth={2.3} />
                  )}
                  <Text style={styles.submitText} numberOfLines={1}>
                    {ctaLabel}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        ) : null}
      </View>

      <AmountInputModal
        visible={amountModalTarget !== null}
        title={
          amountModalTarget === 'rate'
            ? `Exchange Rate (1 ${isFxAsset ? fxCode : 'USD'} → IDR)`
            : amountModalTarget === 'fxQty'
              ? `${isBuy ? 'Amount Received' : 'Amount Sold'} (${fxCode})`
              : amountModalTarget === 'asset'
                ? `Asset Value (${aCurr})`
                : `${isBuy ? 'Amount' : 'Proceeds'} (${wCurr})`
        }
        subtitle={asset?.name || undefined}
        initialAmount={
          amountModalTarget === 'rate'
            ? formatCurrencyNumberForInput(
                exchangeRate >= 100 ? Math.round(exchangeRate) : exchangeRate,
                exchangeRate >= 100 ? 'IDR' : 'USD'
              )
            : amountModalTarget === 'fxQty'
              ? computedFxQty > 0
                ? formatCurrencyNumberForInput(
                    computedFxQty,
                    fxMeta.decimals === 0 ? 'IDR' : 'USD'
                  )
                : ''
              : amountModalTarget === 'asset'
                ? computedAssetAmount > 0
                  ? formatCurrencyNumberForInput(computedAssetAmount, aCurr)
                  : ''
                : walletAmount > 0
                  ? formatCurrencyNumberForInput(walletAmount, wCurr)
                  : ''
        }
        currency={
          amountModalTarget === 'asset'
            ? aCurr
            : amountModalTarget === 'rate'
              ? exchangeRate >= 100
                ? 'IDR'
                : 'USD'
              : amountModalTarget === 'fxQty'
                ? fxMeta.decimals === 0
                  ? 'IDR'
                  : 'USD'
                : wCurr
        }
        prefixLabel={
          amountModalTarget === 'rate'
            ? 'Rp'
            : amountModalTarget === 'fxQty'
              ? fxCode
              : undefined
        }
        confirmLabel={amountModalTarget === 'rate' ? 'Set Rate' : undefined}
        privacyMode={privacyMode}
        onConfirm={(_fmt, val) => {
          if (amountModalTarget === 'rate') {
            if (val > 0) {
              setExchangeRate(roundFxRate(val));
              setAssetAmountOverride(null);
              setFxQtyOverride(null);
            }
          } else if (amountModalTarget === 'fxQty') {
            const cleanQty =
              fxMeta.decimals === 0
                ? Math.round(Math.max(0, val))
                : Math.round(Math.max(0, val) * 100) / 100;
            setFxQtyOverride(cleanQty);
            if (cleanQty > 0 && exchangeRate > 0) {
              setWalletAmount(roundCurrencyAmount(cleanQty * exchangeRate, 'IDR'));
            }
          } else if (amountModalTarget === 'asset') {
            setAssetAmountOverride(roundCurrencyAmount(Math.max(0, val), aCurr));
            if (!isFxAsset && quantityAutoFilledRef.current) {
              setQuantityStr('');
              quantityAutoFilledRef.current = false;
            }
          } else {
            setWalletAmount(roundCurrencyAmount(Math.max(0, val), wCurr));
            setAssetAmountOverride(null);
            setFxQtyOverride(null);
            if (!isFxAsset && quantityAutoFilledRef.current) {
              setQuantityStr('');
              quantityAutoFilledRef.current = false;
            }
          }
          setAmountModalTarget(null);
        }}
        onClose={() => setAmountModalTarget(null)}
      />

      <QuantityInputModal
        visible={quantityModalVisible}
        title={asset.unitLabel ? `Quantity (${asset.unitLabel})` : 'Quantity'}
        subtitle={
          asset.quantity && asset.quantity > 0 && !privacyMode
            ? `${asset.name} · Holding ${asset.quantity}${asset.unitLabel ? ` ${asset.unitLabel}` : ''}`
            : asset.name
        }
        initialValue={quantityStr}
        unitLabel={asset.unitLabel || ''}
        maxDecimals={6}
        allowZero
        privacyMode={privacyMode}
        quickValues={sellQuickQuantities}
        validateQuantity={
          !isBuy && !isFxAsset && asset.quantity && asset.quantity > 0
            ? (val) =>
                val > asset.quantity! + 1e-6
                  ? {
                      blocked: true,
                      message: privacyMode
                        ? 'Exceeds current holding'
                        : `Exceeds holding (${asset.quantity}${asset.unitLabel ? ` ${asset.unitLabel}` : ''})`,
                    }
                  : null
            : undefined
        }
        onConfirm={(normalizedStr) => {
          quantityAutoFilledRef.current = false;
          setQuantityStr(normalizedStr);
          setQuantityModalVisible(false);
        }}
        onClose={() => setQuantityModalVisible(false)}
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
  segmentBtnDisabled: {
    opacity: 0.45,
  },
  segmentText: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.muted,
  },
  segmentTextDisabled: {
    color: Palette.mutedSoft,
  },
  segmentTextBuy: {
    color: Palette.accentTeal,
    fontWeight: '700',
  },
  segmentTextSell: {
    color: Palette.primary,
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
    gap: 8,
    marginBottom: 18,
  },
  availMetaText: {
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

  /* ── 4. Optional Disclosure Card ───────────────────────────────────── */
  optionalCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 16,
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

  /* ── Sticky Footer ─────────────────────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  submitBtn: {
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
  submitBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  submitText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
