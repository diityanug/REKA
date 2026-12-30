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
  AlertCircle,
  ArrowDownLeft,
  Banknote,
  Building2,
  ChevronRight,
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
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import {
  DisburseDepositParams,
  DisburseDepositResult,
  RolloverDepositParams,
  RolloverDepositResult,
} from '../../services/database';
import { Palette, Typography } from '../../theme/tokens';
import { InvestmentAsset, Pocket, Wallet } from '../../types';
import {
  DEPOSIT_TENOR_PRESETS,
  DepositTenorPresetKey,
  computeDepositMaturityDate,
  computeDepositMetrics,
  computeNextRolloverDates,
  diffDaysBetweenDates,
  getDefaultTaxRateForPrincipal,
  inferTenorPresetKey,
} from '../../utils/deposits';
import {
  formatCurrency,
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

function renderAccountTypeIcon(rawType: string | undefined, size: number, color: string) {
  const t = (rawType || '').toLowerCase();
  if (t === 'cash') return <Banknote size={size} color={color} />;
  if (t === 'e-wallet' || t === 'ewallet') return <Smartphone size={size} color={color} />;
  if (t === 'credit card') return <CreditCard size={size} color={color} />;
  if (t === 'investment') return <TrendingUp size={size} color={color} />;
  if (t === 'e-money' || t === 'emoney') return <ContactlessCardIcon size={size} color={color} />;
  return <Building2 size={size} color={color} />;
}

interface DepositActionModalProps {
  visible: boolean;
  asset: InvestmentAsset | null;
  initialMode: 'disburse' | 'rollover';
  wallets: Wallet[];
  pockets: Pocket[];
  getUnallocated: (walletId: string) => number;
  privacyMode: boolean;
  onDisburse: (params: DisburseDepositParams) => Promise<DisburseDepositResult | null>;
  onRollover: (params: RolloverDepositParams) => Promise<RolloverDepositResult | null>;
  onClose: () => void;
}

export const DepositActionModal: React.FC<DepositActionModalProps> = ({
  visible,
  asset,
  initialMode,
  wallets,
  pockets,
  getUnallocated,
  privacyMode,
  onDisburse,
  onRollover,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const { todayStr } = useCurrentDate();
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const [mode, setMode] = useState<'disburse' | 'rollover'>('disburse');
  const [rolloverType, setRolloverType] = useState<'aro' | 'aro_plus'>('aro');
  const [walletId, setWalletId] = useState<string>('');
  const [pocketId, setPocketId] = useState<string>('');
  const [principalReturned, setPrincipalReturned] = useState<number>(0);
  const [netInterest, setNetInterest] = useState<number>(0);
  const [nextStartDate, setNextStartDate] = useState<string>(todayStr);
  const [nextMaturityDate, setNextMaturityDate] = useState<string>(todayStr);
  const [tenorPreset, setTenorPreset] = useState<DepositTenorPresetKey>('1m');
  const [nextRateStr, setNextRateStr] = useState<string>('');
  const [applyTaxNext, setApplyTaxNext] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');
  const [showNote, setShowNote] = useState<boolean>(false);
  const [amountModalTarget, setAmountModalTarget] = useState<'principal' | 'interest' | null>(null);
  const [rateModalOpen, setRateModalOpen] = useState<boolean>(false);
  const [datePickerTarget, setDatePickerTarget] = useState<'start' | 'maturity' | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const idrWallets = useMemo(
    () => wallets.filter((w) => w.currency === 'IDR'),
    [wallets]
  );

  useSyncOnChange([visible, asset?.id, initialMode], () => {
    if (!visible || !asset) {
      setAmountModalTarget(null);
      setRateModalOpen(false);
      setDatePickerTarget(null);
      setSubmitting(false);
      return;
    }

    const currentMetrics = computeDepositMetrics({
      principal: asset.currentValue,
      interestRate: asset.interestRate,
      taxRate: asset.taxRate,
      startDate: asset.startDate,
      maturityDate: asset.maturityDate,
      tenorDays: asset.tenorDays,
      todayStr,
      currency: 'IDR',
    });

    setMode(initialMode);
    setRolloverType(asset.rolloverMode === 'aro_plus' ? 'aro_plus' : 'aro');
    setPrincipalReturned(roundCurrencyAmount(asset.currentValue, 'IDR'));
    setNetInterest(currentMetrics.netInterest);

    const nextCycle = computeNextRolloverDates(
      asset.startDate,
      asset.maturityDate,
      todayStr,
      asset.tenorDays || 30
    );
    setNextStartDate(nextCycle.nextStartDate);
    setNextMaturityDate(nextCycle.nextMaturityDate);
    setTenorPreset(inferTenorPresetKey(nextCycle.nextStartDate, nextCycle.nextMaturityDate));
    setNextRateStr(asset.interestRate && asset.interestRate > 0 ? String(asset.interestRate) : '');

    const projectedAroPlusPrincipal =
      asset.rolloverMode === 'aro_plus'
        ? roundCurrencyAmount(asset.currentValue + currentMetrics.netInterest, 'IDR')
        : asset.currentValue;
    const defaultNextTax =
      asset.taxRate !== undefined && asset.taxRate > 0
        ? true
        : getDefaultTaxRateForPrincipal(projectedAroPlusPrincipal, 'IDR') > 0;
    setApplyTaxNext(defaultNextTax);

    setWalletId(idrWallets[0]?.id || '');
    setPocketId('');
    setNotes('');
    setShowNote(false);
    setAmountModalTarget(null);
    setRateModalOpen(false);
    setDatePickerTarget(null);
    setSubmitting(false);
  });

  const selectedWallet = useMemo(
    () => idrWallets.find((w) => w.id === walletId) || idrWallets[0] || null,
    [idrWallets, walletId]
  );

  const walletPockets = useMemo(
    () => (selectedWallet ? pockets.filter((p) => p.walletId === selectedWallet.id) : []),
    [pockets, selectedWallet]
  );

  const walletDropdownOptions = useMemo<AnchoredDropdownOption[]>(
    () =>
      idrWallets.map((w) => {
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
    [idrWallets, getUnallocated, privacyMode]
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

  if (!asset) return null;

  const currentMetrics = computeDepositMetrics({
    principal: asset.currentValue,
    interestRate: asset.interestRate,
    taxRate: asset.taxRate,
    startDate: asset.startDate,
    maturityDate: asset.maturityDate,
    tenorDays: asset.tenorDays,
    todayStr,
    currency: 'IDR',
  });

  const isDisburse = mode === 'disburse';
  const isEarlyBreak = isDisburse && currentMetrics.hasSchedule && currentMetrics.remainingDays > 0;
  const totalDisbursement = roundCurrencyAmount(principalReturned + netInterest, 'IDR');
  const nextPrincipal =
    rolloverType === 'aro_plus'
      ? roundCurrencyAmount(asset.currentValue + netInterest, 'IDR')
      : roundCurrencyAmount(asset.currentValue, 'IDR');
  const parsedNextRate = nextRateStr.trim() ? Number(nextRateStr.trim().replace(',', '.')) : 0;
  const safeNextRate = Number.isFinite(parsedNextRate) && parsedNextRate >= 0 ? parsedNextRate : 0;
  const nextCycleDays = diffDaysBetweenDates(nextStartDate, nextMaturityDate);
  const nextCycleMetrics = computeDepositMetrics({
    principal: nextPrincipal,
    interestRate: safeNextRate,
    taxRate: applyTaxNext ? 20 : 0,
    startDate: nextStartDate,
    maturityDate: nextMaturityDate,
    todayStr,
    currency: 'IDR',
  });

  const needsDestinationAccount =
    isDisburse || (rolloverType === 'aro' && netInterest > 0);

  const canSubmit = !submitting && (
    isDisburse
      ? Boolean(selectedWallet) && totalDisbursement > 0
      : nextCycleDays > 0 && (!needsDestinationAccount || Boolean(selectedWallet))
  );

  const handleSelectTenorPreset = (presetKey: DepositTenorPresetKey) => {
    AppHaptics.selection();
    setTenorPreset(presetKey);
    if (presetKey === 'custom') {
      setDatePickerTarget('maturity');
      return;
    }
    setNextMaturityDate(computeDepositMaturityDate(nextStartDate, presetKey));
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    Keyboard.dismiss();

    if (isDisburse) {
      if (!selectedWallet) {
        showAlert('Account Required', 'Select an IDR account to receive funds.', undefined, 'warning');
        return;
      }
      setSubmitting(true);
      try {
        const res = await onDisburse({
          assetId: asset.id,
          walletId: selectedWallet.id,
          pocketId: pocketId || undefined,
          principalReturned,
          netInterest,
          earlyBreak: isEarlyBreak,
          notes: notes.trim(),
        });
        if (res) onClose();
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (nextCycleDays <= 0) {
      showAlert('Invalid Dates', 'Maturity date must be after the start date.', undefined, 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onRollover({
        assetId: asset.id,
        mode: rolloverType,
        nextStartDate,
        nextMaturityDate,
        nextInterestRate: safeNextRate,
        nextTaxRate: applyTaxNext ? 20 : 0,
        netInterest,
        walletId: rolloverType === 'aro' && netInterest > 0 ? selectedWallet?.id : undefined,
        pocketId: rolloverType === 'aro' && netInterest > 0 ? pocketId || undefined : undefined,
        notes: notes.trim(),
      });
      if (res) onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const ctaLabel = submitting
    ? isDisburse
      ? 'Disbursing...'
      : 'Renewing...'
    : isDisburse
      ? privacyMode
        ? 'Disburse Deposit'
        : `Disburse ${formatCurrency(totalDisbursement, 'IDR', false)}`
      : rolloverType === 'aro_plus'
        ? 'Renew (ARO+)'
        : 'Renew (ARO)';

  const heroAmountNum = isDisburse ? totalDisbursement : nextPrincipal;
  const heroFormatted =
    heroAmountNum > 0
      ? privacyMode
        ? '••••••'
        : formatCurrencyNumberForInput(heroAmountNum, 'IDR')
      : '0';

  const heroMetaText = isDisburse
    ? isEarlyBreak
      ? `Total to account · Early break (${currentMetrics.remainingDays}d left)`
      : 'Total to account'
    : rolloverType === 'aro_plus'
      ? netInterest > 0 && !privacyMode
        ? `New principal · +${formatCurrency(netInterest, 'IDR', false)} compounded`
        : 'New principal'
      : netInterest > 0 && !privacyMode
        ? `Principal stays · +${formatCurrency(netInterest, 'IDR', false)} to account`
        : 'Principal renews as-is';

  const formattedCtaIcon = isDisburse ? (
    <ArrowDownLeft size={17} color={Palette.white} strokeWidth={2.3} />
  ) : (
    <RefreshCw size={16} color={Palette.white} strokeWidth={2.3} />
  );

  return (
    <BottomSheetModal visible={visible} onClose={onClose} fullPage>
      <ModalHeader
        title={isDisburse ? 'Disburse Deposit' : 'Rollover Deposit'}
        subtitle={
          asset.platform
            ? `${asset.name} · ${asset.platform}`
            : asset.name
        }
        leadingIcon="close"
        onClose={onClose}
      />

      <View style={styles.bodyWrap}>
        <KeyboardSafeContainer
          extraBottomSpace={28}
          contentContainerStyle={styles.scrollContent}
        >
          {/* 1. Calm Segmented Toggle */}
          <View style={styles.segmentTrack}>
            {(['disburse', 'rollover'] as const).map((tab) => {
              const active = mode === tab;
              return (
                <TouchableOpacity
                  key={tab}
                  style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                  onPress={() => {
                    if (mode === tab) return;
                    AppHaptics.selection();
                    setMode(tab);
                  }}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
                    {tab === 'disburse' ? 'Disburse' : 'Rollover'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* 2. Amount-First Centered Hero */}
          <View style={styles.heroStage}>
            <View style={styles.heroAmountRow}>
              <Text style={styles.heroCurrency}>Rp</Text>
              <Text
                style={[
                  styles.heroValue,
                  heroAmountNum === 0 && styles.heroValuePlaceholder,
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.58}
              >
                {heroFormatted}
              </Text>
            </View>
            <Text
              style={[
                styles.heroMeta,
                isEarlyBreak && styles.heroMetaAmber,
              ]}
              numberOfLines={2}
            >
              {heroMetaText}
            </Text>
          </View>

          {/* Subtle Early-Break Strip (borderless warm tint) */}
          {isEarlyBreak ? (
            <View style={styles.earlyStrip}>
              <AlertCircle size={14} color={Palette.accentAmber} strokeWidth={2.1} />
              <View style={styles.earlyStripBody}>
                <Text style={styles.earlyStripText}>
                  Forfeited interest on early break? Set net interest to Rp 0 below.
                </Text>
                {netInterest > 0 ? (
                  <TouchableOpacity
                    onPress={() => {
                      AppHaptics.selection();
                      setNetInterest(0);
                    }}
                    hitSlop={{ top: 6, bottom: 6, left: 4, right: 8 }}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.earlyResetLink}>Set interest to Rp 0</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* 3. Unified Warm-White Details Card */}
          <View style={styles.detailsCard}>
            {isDisburse ? (
              <>
                <TouchableOpacity
                  style={styles.kvRow}
                  onPress={() => {
                    AppHaptics.light();
                    Keyboard.dismiss();
                    setAmountModalTarget('principal');
                  }}
                  activeOpacity={0.72}
                  accessibilityRole="button"
                  accessibilityLabel="Adjust returned principal"
                >
                  <View style={styles.kvLeft}>
                    <Text style={styles.kvLabel}>Principal Returned</Text>
                    <Text style={styles.kvSub}>Transfer · neutral cashflow</Text>
                  </View>
                  <View style={styles.kvRight}>
                    <Text style={styles.kvValue} numberOfLines={1}>
                      {formatCurrency(principalReturned, 'IDR', privacyMode)}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} strokeWidth={2} />
                  </View>
                </TouchableOpacity>

                <View style={styles.divider} />

                <TouchableOpacity
                  style={styles.kvRow}
                  onPress={() => {
                    AppHaptics.light();
                    Keyboard.dismiss();
                    setAmountModalTarget('interest');
                  }}
                  activeOpacity={0.72}
                  accessibilityRole="button"
                  accessibilityLabel="Adjust net interest payout"
                >
                  <View style={styles.kvLeft}>
                    <Text style={styles.kvLabel}>Net Interest</Text>
                    <Text style={styles.kvSub}>Logged as Income (Interest)</Text>
                  </View>
                  <View style={styles.kvRight}>
                    <Text
                      style={[
                        styles.kvValue,
                        netInterest > 0 && !privacyMode && { color: Palette.success },
                      ]}
                      numberOfLines={1}
                    >
                      {privacyMode
                        ? '••••••'
                        : `${netInterest > 0 ? '+' : ''}${formatCurrency(netInterest, 'IDR', false)}`}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} strokeWidth={2} />
                  </View>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <Text style={styles.sectionEyebrow}>ROLLOVER MODE</Text>
                <View style={styles.radioPair}>
                  {(
                    [
                      {
                        key: 'aro',
                        title: 'ARO',
                        sub: 'Interest to account',
                      },
                      {
                        key: 'aro_plus',
                        title: 'ARO+',
                        sub: 'Compound principal',
                      },
                    ] as const
                  ).map((opt, idx) => {
                    const active = rolloverType === opt.key;
                    return (
                      <React.Fragment key={opt.key}>
                        {idx > 0 ? <View style={styles.radioDivider} /> : null}
                        <TouchableOpacity
                          style={styles.radioOption}
                          onPress={() => {
                            AppHaptics.selection();
                            setRolloverType(opt.key);
                            const proj =
                              opt.key === 'aro_plus'
                                ? roundCurrencyAmount(asset.currentValue + netInterest, 'IDR')
                                : asset.currentValue;
                            if (getDefaultTaxRateForPrincipal(proj, 'IDR') > 0) {
                              setApplyTaxNext(true);
                            }
                          }}
                          activeOpacity={0.72}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: active }}
                        >
                          <View
                            style={[
                              styles.radioOuter,
                              active && styles.radioOuterActive,
                            ]}
                          >
                            {active ? <View style={styles.radioInner} /> : null}
                          </View>
                          <View style={styles.radioTextCol}>
                            <Text
                              style={[
                                styles.radioTitle,
                                active && styles.radioTitleActive,
                              ]}
                              numberOfLines={1}
                            >
                              {opt.title}
                            </Text>
                            <Text style={styles.radioSub}>
                              {opt.sub}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      </React.Fragment>
                    );
                  })}
                </View>

                <View style={[styles.divider, { marginTop: 14 }]} />

                <TouchableOpacity
                  style={styles.kvRow}
                  onPress={() => {
                    AppHaptics.light();
                    Keyboard.dismiss();
                    setAmountModalTarget('interest');
                  }}
                  activeOpacity={0.72}
                  accessibilityRole="button"
                  accessibilityLabel="Adjust net interest earned"
                >
                  <View style={styles.kvLeft}>
                    <Text style={styles.kvLabel}>Cycle Net Interest</Text>
                    <Text style={styles.kvSub}>
                      {rolloverType === 'aro_plus'
                        ? 'Compounded into principal'
                        : 'Paid as Income (Interest)'}
                    </Text>
                  </View>
                  <View style={styles.kvRight}>
                    <Text
                      style={[
                        styles.kvValue,
                        netInterest > 0 && !privacyMode && { color: Palette.success },
                      ]}
                      numberOfLines={1}
                    >
                      {privacyMode
                        ? '••••••'
                        : `+${formatCurrency(netInterest, 'IDR', false)}`}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} strokeWidth={2} />
                  </View>
                </TouchableOpacity>
              </>
            )}

            {/* Destination Account (Disburse or ARO with interest > 0) */}
            {needsDestinationAccount ? (
              <View style={styles.accountBlock}>
                <Text style={styles.fieldLabel}>
                  {isDisburse ? 'Credit To Account' : 'Interest Payout Account'}
                </Text>
                {idrWallets.length === 0 ? (
                  <Text style={styles.emptyWalletText}>
                    Create an IDR account first to receive this payout.
                  </Text>
                ) : (
                  <>
                    <AnchoredDropdown
                      value={selectedWallet?.id || ''}
                      options={walletDropdownOptions}
                      placeholder="Select IDR account"
                      accessibilityLabel="Select destination account"
                      showSelectedRightText
                      onSelect={(nextId) => {
                        setWalletId(nextId);
                        setPocketId('');
                      }}
                    />

                    {walletPockets.length > 0 ? (
                      <>
                        <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Pocket</Text>
                        <AnchoredDropdown
                          value={pocketId}
                          options={pocketDropdownOptions}
                          placeholder="Main Balance"
                          accessibilityLabel="Select destination pocket"
                          showSelectedRightText
                          onSelect={setPocketId}
                        />
                      </>
                    ) : null}
                  </>
                )}
              </View>
            ) : null}

            {/* Renewal Terms (Rollover only) */}
            {!isDisburse ? (
              <View style={styles.termsBlock}>
                <Text style={styles.sectionEyebrow}>RENEWAL TERMS</Text>

                <View style={styles.tenorTrack}>
                  {DEPOSIT_TENOR_PRESETS.map((preset) => {
                    const active = tenorPreset === preset.key;
                    return (
                      <TouchableOpacity
                        key={preset.key}
                        style={[
                          styles.tenorOption,
                          preset.key === 'custom' && styles.tenorOptionWide,
                          active && styles.tenorOptionActive,
                        ]}
                        onPress={() => handleSelectTenorPreset(preset.key)}
                        activeOpacity={0.78}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.tenorOptionText,
                            active && styles.tenorOptionTextActive,
                          ]}
                          numberOfLines={1}
                        >
                          {preset.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TouchableOpacity
                  style={styles.kvRow}
                  onPress={() => {
                    AppHaptics.light();
                    setDatePickerTarget('start');
                  }}
                  activeOpacity={0.72}
                  accessibilityRole="button"
                  accessibilityLabel="Change start date"
                >
                  <Text style={styles.kvLabel}>Start Date</Text>
                  <View style={styles.kvRight}>
                    <Text style={styles.kvValue} numberOfLines={1}>
                      {formatDate(nextStartDate)}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} strokeWidth={2} />
                  </View>
                </TouchableOpacity>

                <View style={styles.divider} />

                <TouchableOpacity
                  style={styles.kvRow}
                  onPress={() => {
                    AppHaptics.light();
                    setDatePickerTarget('maturity');
                  }}
                  activeOpacity={0.72}
                  accessibilityRole="button"
                  accessibilityLabel="Change maturity date"
                >
                  <Text style={styles.kvLabel}>Maturity Date</Text>
                  <View style={styles.kvRight}>
                    <Text
                      style={[
                        styles.kvValue,
                        { color: nextCycleDays <= 0 ? Palette.error : Palette.primary },
                      ]}
                      numberOfLines={1}
                    >
                      {formatDate(nextMaturityDate)}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} strokeWidth={2} />
                  </View>
                </TouchableOpacity>

                <View style={styles.divider} />

                <TouchableOpacity
                  style={styles.kvRow}
                  onPress={() => {
                    AppHaptics.light();
                    setRateModalOpen(true);
                  }}
                  activeOpacity={0.72}
                  accessibilityRole="button"
                  accessibilityLabel="Change interest rate"
                >
                  <Text style={styles.kvLabel}>Interest Rate</Text>
                  <View style={styles.kvRight}>
                    <Text style={styles.kvValue} numberOfLines={1}>
                      {safeNextRate > 0 ? `${safeNextRate}% p.a.` : '0% p.a.'}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} strokeWidth={2} />
                  </View>
                </TouchableOpacity>

                <View style={styles.divider} />

                <View style={styles.kvRow}>
                  <View style={styles.kvLeft}>
                    <Text style={styles.kvLabel}>PPh Final (20%)</Text>
                    <Text style={styles.kvSub}>
                      {applyTaxNext ? '20% tax deducted' : 'Tax-free'}
                    </Text>
                  </View>
                  <Switch
                    value={applyTaxNext}
                    onValueChange={(val) => {
                      AppHaptics.selection();
                      setApplyTaxNext(val);
                    }}
                    trackColor={{ false: Palette.hairline, true: `${Palette.primary}55` }}
                    thumbColor={applyTaxNext ? Palette.primary : Palette.white}
                  />
                </View>

                {nextCycleMetrics.netInterest > 0 ? (
                  <>
                    <View style={styles.divider} />
                    <View style={styles.previewRow}>
                      <Text style={styles.previewLabel}>
                        Est. next interest · {nextCycleMetrics.tenorDays}d
                      </Text>
                      <Text style={styles.previewVal} numberOfLines={1}>
                        {privacyMode
                          ? '••••••'
                          : `+${formatCurrency(nextCycleMetrics.netInterest, 'IDR', false)}`}
                      </Text>
                    </View>
                  </>
                ) : null}
              </View>
            ) : null}
          </View>

          {/* 4. Progressive Disclosure: Optional Note */}
          <View style={styles.optionalCard}>
            <TouchableOpacity
              style={styles.optionalToggleRow}
              onPress={() => {
                AppHaptics.selection();
                triggerSmoothLayout();
                setShowNote((prev) => !prev);
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityState={{ expanded: showNote }}
            >
              <View style={styles.optionalLeft}>
                <Text style={styles.optionalTitle}>Note</Text>
                <Text style={styles.optionalHint} numberOfLines={1}>
                  {notes.trim() ? 'Note added' : 'Optional'}
                </Text>
              </View>
              <AnimatedChevron open={showNote} size={16} color={Palette.muted} />
            </TouchableOpacity>

            {showNote ? (
              <AnimatedDisclosure>
                <View style={styles.optionalBody}>
                  <StableTextInput
                    style={styles.textInput}
                    value={notes}
                    onChangeText={setNotes}
                    placeholder={isDisburse ? 'Bilyet ref or payout note' : 'Renewal rate note'}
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
                  {formattedCtaIcon}
                  <Text style={styles.submitBtnText} numberOfLines={1}>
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
        title={amountModalTarget === 'principal' ? 'Principal Returned' : 'Net Interest'}
        subtitle={asset.name}
        initialAmount={
          amountModalTarget === 'principal'
            ? principalReturned > 0
              ? formatCurrencyNumberForInput(principalReturned, 'IDR')
              : ''
            : netInterest > 0
              ? formatCurrencyNumberForInput(netInterest, 'IDR')
              : ''
        }
        currency="IDR"
        allowZero
        privacyMode={privacyMode}
        onConfirm={(_fmt, val) => {
          const clean = roundCurrencyAmount(Math.max(0, val), 'IDR');
          if (amountModalTarget === 'principal') {
            setPrincipalReturned(clean);
          } else {
            setNetInterest(clean);
          }
          setAmountModalTarget(null);
        }}
        onClose={() => setAmountModalTarget(null)}
      />

      <QuantityInputModal
        visible={rateModalOpen}
        title="Interest Rate (% p.a.)"
        subtitle={asset.name}
        initialValue={nextRateStr}
        unitLabel="% p.a."
        maxDecimals={2}
        maxIntegerDigits={2}
        allowZero
        privacyMode={false}
        onConfirm={(str) => {
          setNextRateStr(str);
          setRateModalOpen(false);
        }}
        onClose={() => setRateModalOpen(false)}
      />

      <DatePickerModal
        visible={datePickerTarget !== null}
        selectedDate={datePickerTarget === 'start' ? nextStartDate : nextMaturityDate}
        onSelectDate={(selected) => {
          if (datePickerTarget === 'start') {
            setNextStartDate(selected);
            if (tenorPreset !== 'custom') {
              setNextMaturityDate(computeDepositMaturityDate(selected, tenorPreset));
            } else if (diffDaysBetweenDates(selected, nextMaturityDate) <= 0) {
              setNextMaturityDate(computeDepositMaturityDate(selected, '1m'));
            }
          } else {
            setNextMaturityDate(selected);
            setTenorPreset(inferTenorPresetKey(nextStartDate, selected));
          }
          setDatePickerTarget(null);
        }}
        onClose={() => setDatePickerTarget(null)}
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
  heroStage: {
    alignItems: 'center',
    paddingTop: 18,
    paddingBottom: 20,
    gap: 6,
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
  },
  heroCurrency: {
    ...Typography.subheading,
    fontSize: 20,
    fontWeight: '600',
    color: Palette.muted,
  },
  heroValue: {
    ...Typography.display,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  heroValuePlaceholder: {
    color: Palette.mutedSoft,
  },
  heroMeta: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    textAlign: 'center',
  },
  heroMetaAmber: {
    color: Palette.accentAmber,
    fontWeight: '500',
  },

  /* ── Subtle Early-Break Strip ──────────────────────────────────────── */
  earlyStrip: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 9,
    backgroundColor: Palette.tintWarning,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    marginBottom: 14,
  },
  earlyStripBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  earlyStripText: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.accentAmber,
  },
  earlyResetLink: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.primary,
  },

  /* ── 3. Unified Warm-White Details Card ────────────────────────────── */
  detailsCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 16,
    marginBottom: 14,
  },
  sectionEyebrow: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    marginBottom: 10,
  },
  radioPair: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  radioDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginHorizontal: 12,
    marginVertical: 2,
  },
  radioOption: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 4,
  },
  radioOuter: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 1.6,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterActive: {
    borderColor: Palette.primary,
  },
  radioInner: {
    width: 9,
    height: 9,
    borderRadius: 4.5,
    backgroundColor: Palette.primary,
  },
  radioTextCol: {
    flex: 1,
    minWidth: 0,
  },
  radioTitle: {
    ...Typography.subheading,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.muted,
  },
  radioTitleActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  radioSub: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  kvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 46,
    paddingVertical: 8,
    gap: 12,
  },
  kvLeft: {
    flex: 1,
    minWidth: 0,
  },
  kvLabel: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '500',
    color: Palette.ink,
  },
  kvSub: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  kvRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  kvValue: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginVertical: 4,
  },
  accountBlock: {
    marginTop: 10,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  fieldLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
    marginBottom: 6,
  },
  emptyWalletText: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.error,
  },
  termsBlock: {
    marginTop: 10,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  tenorTrack: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    padding: 3,
    gap: 2,
    marginBottom: 10,
  },
  tenorOption: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tenorOptionWide: {
    flex: 1.4,
  },
  tenorOptionActive: {
    backgroundColor: Palette.white,
  },
  tenorOptionText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '500',
    color: Palette.muted,
  },
  tenorOptionTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingTop: 8,
    paddingBottom: 2,
    gap: 10,
  },
  previewLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
  },
  previewVal: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.success,
    fontVariant: ['tabular-nums'],
  },

  /* ── 4. Collapsible Optional Note ──────────────────────────────────── */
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
  submitBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
