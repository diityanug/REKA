import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Keyboard,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  Check,
  Calendar,
  Clock,
  Building2,
  Smartphone,
  Banknote,
  TrendingUp,
  CreditCard,
  Layers,
} from 'lucide-react-native';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { resolveCardSkin } from '../../constants/cardSkins';
import { Palette, Typography } from '../../theme/tokens';
import {
  Wallet,
  Pocket,
  Category,
  Transaction,
  TransactionType,
  CurrencyType,
  filterSelectableCategories,
} from '../../types';
import { PAYMENT_METHODS } from '../../constants/presets';
import { AppHaptics } from '../../utils/haptics';
import { formatCurrency, parseAmount } from '../../utils/formatters';
import { useCurrentDate } from '../../hooks/useCurrentDate';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { CategoryIcon } from '../CategoryIcon';
import { PaymentMethodIcon } from '../PaymentMethodIcon';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import {
  AnimatedChevron,
  AnimatedDisclosure,
  triggerSmoothLayout,
} from '../MotionPrimitives';
import { AmountInputModal } from './AmountInputModal';
import { DatePickerModal } from './DatePickerModal';
import { BottomSheetModal } from '../BottomSheetModal';

function chunkArray<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

function renderAccountTypeIcon(rawType: string | undefined, size: number, color: string) {
  const t = (rawType || '').toLowerCase();
  if (t === 'e-wallet' || t === 'ewallet') return <Smartphone size={size} color={color} />;
  if (t === 'cash') return <Banknote size={size} color={color} />;
  if (t === 'investment') return <TrendingUp size={size} color={color} />;
  if (t === 'credit card') return <CreditCard size={size} color={color} />;
  if (t === 'e-money' || t === 'emoney') return <ContactlessCardIcon size={size} color={color} />;
  return <Building2 size={size} color={color} />;
}

interface ManualTxModalProps {
  visible: boolean;
  isEditing?: boolean;
  editingTransaction?: Transaction | null;
  manMerchant: string;
  manAmount: string;
  manCategory: string;
  manType: TransactionType;
  manCurrency: CurrencyType;
  manMethod: string;
  manDate: string;
  manTime: string;
  manNotes: string;
  manIsLent?: boolean;
  manLentTo?: string;
  wallets: Wallet[];
  pockets: Pocket[];
  categories: Category[];
  privacyMode: boolean;
  selectedWalletId: string;
  selectedPocketId: string;
  onChangeMerchant: (text: string) => void;
  onChangeAmount: (text: string) => void;
  onChangeCategory: (cat: string) => void;
  onChangeType: (type: TransactionType) => void;
  onChangeCurrency: (currency: CurrencyType) => void;
  onChangeMethod: (method: string) => void;
  onChangeDate: (dateString: string) => void;
  onChangeTime: (time: string) => void;
  onChangeNotes: (notes: string) => void;
  onChangeIsLent?: (isLent: boolean) => void;
  onChangeLentTo?: (lentTo: string) => void;
  onSelectWallet: (id: string) => void;
  onSelectPocket: (id: string) => void;
  onOpenAddAccount: () => void;
  onOpenAddPocket: () => void;
  onOpenCategoryManager: () => void;
  onSave: () => Promise<void>;
  onClose: () => void;
}

const DEFAULT_VISIBLE_CATEGORIES = 8;

export const ManualTxModal = React.memo<ManualTxModalProps>(({
  visible,
  isEditing = false,
  editingTransaction = null,
  manMerchant,
  manAmount,
  manCategory,
  manType,
  manCurrency,
  manMethod,
  manDate,
  manTime,
  manNotes,
  manIsLent = false,
  manLentTo = '',
  wallets,
  pockets,
  categories,
  privacyMode,
  selectedWalletId,
  selectedPocketId,
  onChangeMerchant,
  onChangeAmount,
  onChangeCategory,
  onChangeType,
  onChangeCurrency,
  onChangeMethod,
  onChangeDate,
  onChangeTime,
  onChangeNotes,
  onChangeIsLent,
  onChangeLentTo,
  onSelectWallet,
  onSelectPocket,
  onOpenAddAccount,
  onOpenAddPocket,
  onOpenCategoryManager,
  onSave,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [datePickerVisible, setDatePickerVisible] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [amountModalVisible, setAmountModalVisible] = useState<boolean>(false);
  const [showAllCategories, setShowAllCategories] = useState<boolean>(false);
  const [showOptionalDetails, setShowOptionalDetails] = useState<boolean>(false);
  const [wasVisible, setWasVisible] = useState<boolean>(visible);
  const isKeyboardVisible = useKeyboardHeight() > 0;

  if (visible !== wasVisible) {
    setWasVisible(visible);
    setDatePickerVisible(false);
    setAmountModalVisible(false);
    if (visible) {
      const initialCats = filterSelectableCategories(categories, manType);
      const initialIdx = initialCats.findIndex(
        (c) => c.name.toLowerCase() === manCategory.toLowerCase()
      );
      setShowAllCategories(initialIdx >= DEFAULT_VISIBLE_CATEGORIES);
      setShowOptionalDetails(
        Boolean(
          manNotes.trim() ||
            manIsLent ||
            (isEditing && editingTransaction?.lentParentTxId)
        )
      );
    }
  }

  // Freeze wallets and pockets while saving or closing so balances/warnings never jump
  const isStable = !saving && visible;
  const stableWallets = useLastDefined(isStable ? wallets : null) ?? wallets;
  const stablePockets = useLastDefined(isStable ? pockets : null) ?? pockets;

  const relevantWallets = isEditing
    ? stableWallets.filter((w) => w.currency === manCurrency)
    : stableWallets;
  const walletPockets = stablePockets.filter((p) => p.walletId === selectedWalletId);
  const activeCategories = useMemo(
    () => filterSelectableCategories(categories, manType),
    [categories, manType]
  );

  const selectedWallet = relevantWallets.find((w) => w.id === selectedWalletId);
  const selectedPocket = walletPockets.find((p) => p.id === selectedPocketId);
  const selectedWalletAllocated = walletPockets.reduce((sum, p) => sum + p.balance, 0);
  const selectedWalletMainBalance = selectedWallet
    ? Math.max(selectedWallet.balance - selectedWalletAllocated, 0)
    : 0;

  const pocketChoices = useMemo(() => {
    const mainChoice = {
      id: '',
      name: 'Main Balance',
      balance: selectedWalletMainBalance,
      icon: 'Wallet',
      color: Palette.primary,
      isMain: true as const,
    };
    const subChoices = walletPockets.map((p) => ({
      id: p.id,
      name: p.name,
      balance: p.balance,
      icon: p.icon || 'Briefcase',
      color: p.color || Palette.accentTeal,
      isMain: false as const,
    }));
    return [mainChoice, ...subChoices];
  }, [walletPockets, selectedWalletMainBalance]);

  const showPocketDropdown =
    Boolean(selectedWalletId) && (walletPockets.length > 0 || Boolean(selectedPocketId));

  const accountDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    return relevantWallets.map((w) => {
      const skin = resolveCardSkin(w);
      const iconBg = skin.gradient[0] || w.color || Palette.primary;
      const iconFg = skin.isDarkBackground ? Palette.white : skin.primaryText;
      const accDisplayName =
        w.name?.trim() || (w.type ? `${w.type} Account` : 'Account');
      return {
        value: w.id,
        label: accDisplayName,
        subtitle: w.currency === 'USD' ? `${w.type || 'Account'} · USD` : w.type || 'Account',
        rightText: formatCurrency(w.balance, w.currency, privacyMode),
        icon: renderAccountTypeIcon(w.type, 14, iconFg),
        iconBg,
      };
    });
  }, [relevantWallets, privacyMode]);

  const pocketDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    const curr = selectedWallet?.currency || manCurrency;
    return pocketChoices.map((choice) => ({
      value: choice.id,
      label: choice.name,
      subtitle: choice.isMain ? 'Unallocated balance' : 'Pocket',
      rightText: formatCurrency(choice.balance, curr, privacyMode),
      icon: choice.isMain ? (
        <Layers size={14} color={Palette.primary} />
      ) : (
        <CategoryIcon name={choice.icon} size={14} color={choice.color} />
      ),
      iconBg: choice.isMain ? Palette.tintExpense : Palette.surfaceSoft,
    }));
  }, [pocketChoices, selectedWallet, manCurrency, privacyMode]);

  const paymentMethodDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    const methods =
      manMethod && !PAYMENT_METHODS.includes(manMethod)
        ? [manMethod, ...PAYMENT_METHODS]
        : PAYMENT_METHODS;
    return methods.map((method) => ({
      value: method,
      label: method,
      icon: <PaymentMethodIcon method={method} size={15} color={Palette.ink} />,
      iconBg: Palette.surfaceSoft,
    }));
  }, [manMethod]);

  const selectedCategoryIdx = useMemo(
    () =>
      activeCategories.findIndex(
        (c) => c.name.toLowerCase() === manCategory.toLowerCase()
      ),
    [activeCategories, manCategory]
  );

  // Reveal deep categories automatically when picked or newly created via CategoryManagerModal
  useSyncOnChange([visible, selectedCategoryIdx], () => {
    if (visible && selectedCategoryIdx >= DEFAULT_VISIBLE_CATEGORIES) {
      setShowAllCategories(true);
    }
  });

  const isCategoryExpanded =
    showAllCategories || activeCategories.length <= DEFAULT_VISIBLE_CATEGORIES;

  const displayedCategories = useMemo(
    () =>
      isCategoryExpanded
        ? activeCategories
        : activeCategories.slice(0, DEFAULT_VISIBLE_CATEGORIES),
    [activeCategories, isCategoryExpanded]
  );

  const categoryRows = useMemo(
    () => chunkArray(displayedCategories, 4),
    [displayedCategories]
  );

  const parsedAmount = useMemo(
    () => parseAmount(manAmount, manCurrency),
    [manAmount, manCurrency]
  );

  const isEditingRepayment = Boolean(isEditing && editingTransaction?.lentParentTxId);
  const hasRecordedRepayments = Boolean(
    isEditing && editingTransaction && (editingTransaction.lentRepaidAmount || 0) > 0
  );
  const loanTypeLocked = isEditingRepayment || hasRecordedRepayments;

  const revertOldDelta =
    isEditing &&
    editingTransaction &&
    editingTransaction.walletId === selectedWalletId
      ? editingTransaction.type === 'expense'
        ? editingTransaction.amount
        : -editingTransaction.amount
      : 0;
  const effectiveWalletBalance = selectedWallet
    ? selectedWallet.balance + revertOldDelta
    : 0;
  const samePocketRevert =
    isEditing &&
    editingTransaction &&
    selectedPocket &&
    editingTransaction.walletId === selectedWalletId &&
    (editingTransaction.pocketId || '') === selectedPocket.id
      ? revertOldDelta
      : 0;
  const effectivePocketBalance = selectedPocket
    ? selectedPocket.balance + samePocketRevert
    : 0;
  const oldPocketRevertForAllocated =
    isEditing &&
    editingTransaction &&
    editingTransaction.walletId === selectedWalletId &&
    editingTransaction.pocketId
      ? revertOldDelta
      : 0;
  const effectiveAllocated = Math.max(0, selectedWalletAllocated + oldPocketRevertForAllocated);
  const effectiveMainBalance = Math.max(0, effectiveWalletBalance - effectiveAllocated);

  const eps = manCurrency === 'USD' ? 0.0001 : 0;
  const exceedsPocketBalance =
    manType === 'expense' &&
    !!selectedPocket &&
    parsedAmount > effectivePocketBalance + eps;
  const exceedsBalance =
    manType === 'expense' &&
    !!selectedWallet &&
    parsedAmount > effectiveWalletBalance + eps;
  const exceedsMainUnallocated =
    manType === 'expense' &&
    !!selectedWallet &&
    !selectedPocket &&
    effectiveAllocated > 0 &&
    parsedAmount > effectiveMainBalance + eps;
  const categoryMissing = selectedCategoryIdx < 0;

  // Keep the last strictly valid HH:mm so an invalid blur can revert to it
  const lastValidTimeRef = useRef<string>(manTime || '00:00');
  useEffect(() => {
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(manTime)) {
      lastValidTimeRef.current = manTime;
    }
  }, [manTime]);

  const handleTimeBlur = () => {
    const trimmed = (manTime || '').trim();
    if (/^([01]?\d|2[0-3]):[0-5]\d$/.test(trimmed)) {
      const [hour, minute] = trimmed.split(':');
      const normalized = `${hour.padStart(2, '0')}:${minute}`;
      lastValidTimeRef.current = normalized;
      if (normalized !== manTime) onChangeTime(normalized);
      return;
    }
    onChangeTime(lastValidTimeRef.current);
  };

  const canSubmit =
    !saving &&
    !!manMerchant.trim() &&
    !!manCurrency &&
    !isNaN(parsedAmount) &&
    parsedAmount > 0 &&
    !!manDate.trim() &&
    !!selectedWalletId &&
    !!selectedWallet &&
    !!manCategory.trim() &&
    !categoryMissing &&
    !!manMethod.trim();

  const handleSubmit = async () => {
    if (!canSubmit) return;
    handleTimeBlur();
    setSaving(true);
    try {
      await onSave();
    } finally {
      setSaving(false);
    }
  };

  const { todayStr, yesterdayStr } = useCurrentDate(visible);

  // If the modal stays open across midnight on a new entry, roll "Today" forward automatically
  const prevTodayRef = useRef<string>(todayStr);
  useEffect(() => {
    if (prevTodayRef.current !== todayStr) {
      if (!isEditing && manDate === prevTodayRef.current) {
        onChangeDate(todayStr);
      }
      prevTodayRef.current = todayStr;
    }
  }, [todayStr, isEditing, manDate, onChangeDate]);

  const isCustomDate = manDate !== todayStr && manDate !== yesterdayStr;

  const dateFormattedLabel = useMemo(() => {
    if (!manDate) return 'Pick Date';
    const parts = manDate.split('-');
    if (parts.length === 3) {
      const y = parseInt(parts[0], 10);
      const m = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(y, m, day);
      if (!isNaN(d.getTime())) {
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        return `${day} ${months[d.getMonth()]} '${String(y).slice(-2)}`;
      }
    }
    return manDate;
  }, [manDate]);

  const categoryTint = manType === 'expense' ? Palette.primary : Palette.accentTeal;
  const hasPositiveAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;
  const ctaLabel = saving
    ? 'Saving...'
    : isEditing
      ? 'Save Changes'
      : hasPositiveAmount && !privacyMode
        ? `Save ${manType === 'expense' ? 'Expense' : 'Income'} · ${formatCurrency(parsedAmount, manCurrency, false)}`
        : manType === 'expense'
          ? 'Save Expense'
          : 'Save Income';

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullPage={true}
      dismissOnBackdropPress={false}
    >
      <ModalHeader
        title={isEditing ? 'Edit Transaction' : 'New Transaction'}
        onClose={onClose}
        leadingIcon="close"
      />

      <KeyboardSafeContainer
        extraBottomSpace={36}
        contentContainerStyle={styles.scrollContent}
      >
        {/* 1. Clean Expense | Income Segmented Control */}
        <View style={styles.typeSegmentTrack}>
          <TouchableOpacity
            style={[
              styles.typeSegmentBtn,
              manType === 'expense' && styles.typeSegmentBtnActive,
              loanTypeLocked && manType !== 'expense' && { opacity: 0.45 },
            ]}
            disabled={loanTypeLocked}
            onPress={() => {
              AppHaptics.selection();
              onChangeType('expense');
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: manType === 'expense', disabled: loanTypeLocked }}
          >
            <Text
              style={[
                styles.typeSegmentText,
                manType === 'expense' && styles.typeSegmentTextExpense,
              ]}
            >
              Expense
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.typeSegmentBtn,
              manType === 'income' && styles.typeSegmentBtnActive,
              loanTypeLocked && manType !== 'income' && { opacity: 0.45 },
            ]}
            disabled={loanTypeLocked}
            onPress={() => {
              AppHaptics.selection();
              onChangeType('income');
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityState={{ selected: manType === 'income', disabled: loanTypeLocked }}
          >
            <Text
              style={[
                styles.typeSegmentText,
                manType === 'income' && styles.typeSegmentTextIncome,
              ]}
            >
              Income
            </Text>
          </TouchableOpacity>
        </View>

        {/* 2. Amount-First Centered Hero (matches TransferModal & RoutineModal) */}
        <TouchableOpacity
          style={styles.amountHeroTap}
          onPress={() => {
            AppHaptics.light();
            Keyboard.dismiss();
            setAmountModalVisible(true);
          }}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={
            privacyMode
              ? 'Transaction amount, hidden in privacy mode'
              : `Transaction amount, ${manAmount || '0'} ${manCurrency}`
          }
        >
          <Text style={styles.amountHeroCurrency}>
            {manCurrency === 'IDR' ? 'Rp' : '$'}
          </Text>
          <Text
            style={[
              styles.amountHeroValue,
              !manAmount && styles.amountHeroPlaceholder,
            ]}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.58}
          >
            {privacyMode && manAmount ? '••••••' : (manAmount || '0')}
          </Text>
        </TouchableOpacity>

        {/* Dedicated fixed-height warning slot so layout never shifts */}
        <View style={styles.balanceWarningSlot}>
          {exceedsPocketBalance ? (
            <Text style={styles.balanceWarning}>
              Exceeds selected pocket balance
            </Text>
          ) : exceedsBalance ? (
            <Text style={styles.balanceWarning}>
              Exceeds selected account balance
            </Text>
          ) : exceedsMainUnallocated ? (
            <Text style={styles.balanceWarning}>
              Exceeds available main balance (funds reserved in pockets)
            </Text>
          ) : null}
        </View>

        {/* 3. Inline Date & Time Bar (zero boxy segmented pills) */}
        <View style={styles.dateTimeBar}>
          <View style={styles.dateInlineGroup}>
            <TouchableOpacity
              onPress={() => {
                AppHaptics.selection();
                onChangeDate(todayStr);
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: manDate === todayStr }}
            >
              <Text
                style={[
                  styles.dateLinkText,
                  manDate === todayStr && styles.dateLinkTextActive,
                ]}
              >
                Today
              </Text>
            </TouchableOpacity>

            <Text style={styles.inlineSep} accessibilityElementsHidden>
              |
            </Text>

            <TouchableOpacity
              onPress={() => {
                AppHaptics.selection();
                onChangeDate(yesterdayStr);
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: manDate === yesterdayStr }}
            >
              <Text
                style={[
                  styles.dateLinkText,
                  manDate === yesterdayStr && styles.dateLinkTextActive,
                ]}
              >
                Yesterday
              </Text>
            </TouchableOpacity>

            <Text style={styles.inlineSep} accessibilityElementsHidden>
              |
            </Text>

            <TouchableOpacity
              style={styles.pickDateBtn}
              onPress={() => {
                AppHaptics.light();
                setDatePickerVisible(true);
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityState={{ selected: isCustomDate }}
            >
              <Calendar
                size={12}
                color={isCustomDate ? Palette.primary : Palette.muted}
                strokeWidth={2.1}
              />
              <Text
                style={[
                  styles.dateLinkText,
                  isCustomDate && styles.dateLinkTextActive,
                ]}
                numberOfLines={1}
              >
                {isCustomDate ? dateFormattedLabel : 'Pick Date'}
              </Text>
            </TouchableOpacity>
          </View>

          <View style={styles.timeInlinePill}>
            <Clock size={12} color={Palette.muted} strokeWidth={2} />
            <StableTextInput
              style={styles.timeInput}
              value={manTime}
              onChangeText={onChangeTime}
              onBlur={handleTimeBlur}
              placeholder="HH:mm"
              placeholderTextColor={Palette.mutedSoft}
              maxLength={5}
              keyboardType="numbers-and-punctuation"
              returnKeyType="done"
              onSubmitEditing={Keyboard.dismiss}
            />
          </View>
        </View>

        {/* 4. Unified Warm-White Details Card */}
        <View style={styles.detailsCard}>
          <Text style={styles.fieldLabel}>Description</Text>
          <StableTextInput
            style={styles.textInput}
            placeholder={manType === 'income' ? 'e.g. Monthly Salary, Bonus' : 'e.g. Kopi Kenangan, MRT Jakarta'}
            placeholderTextColor={Palette.mutedSoft}
            value={manMerchant}
            onChangeText={onChangeMerchant}
            maxLength={50}
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
          />

          {/* Account */}
          <View style={[styles.fieldHeaderRow, { marginTop: 14 }]}>
            <Text style={styles.fieldLabelInline}>Account</Text>
            <TouchableOpacity
              onPress={() => {
                AppHaptics.light();
                onOpenAddAccount();
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 10, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="New Account"
            >
              <Text style={styles.inlineActionLink}>+ New</Text>
            </TouchableOpacity>
          </View>
          {relevantWallets.length === 0 ? (
            <TouchableOpacity
              style={styles.emptySelectorCard}
              onPress={() => {
                AppHaptics.light();
                onOpenAddAccount();
              }}
              activeOpacity={0.8}
            >
              <Plus size={15} color={Palette.primary} />
              <Text style={styles.emptySelectorText}>Add your first account</Text>
            </TouchableOpacity>
          ) : (
            <AnchoredDropdown
              value={selectedWalletId}
              options={accountDropdownOptions}
              onSelect={(nextWalletId) => {
                const target = relevantWallets.find((w) => w.id === nextWalletId);
                if (target && target.currency !== manCurrency) {
                  onChangeCurrency(target.currency);
                }
                if (nextWalletId !== selectedWalletId) {
                  onSelectWallet(nextWalletId);
                  onSelectPocket('');
                }
              }}
              placeholder="Select account"
              accessibilityLabel="Select account"
              showSelectedRightText
            />
          )}

          {/* Pocket (only when selected account has pockets) */}
          {showPocketDropdown ? (
            <>
              <View style={[styles.fieldHeaderRow, { marginTop: 14 }]}>
                <Text style={styles.fieldLabelInline}>Pocket</Text>
                <TouchableOpacity
                  onPress={() => {
                    AppHaptics.light();
                    onOpenAddPocket();
                  }}
                  activeOpacity={0.7}
                  hitSlop={{ top: 8, bottom: 8, left: 10, right: 6 }}
                  accessibilityRole="button"
                  accessibilityLabel="New Pocket"
                >
                  <Text style={styles.inlineActionLink}>+ New</Text>
                </TouchableOpacity>
              </View>
              <AnchoredDropdown
                value={selectedPocketId}
                options={pocketDropdownOptions}
                onSelect={(nextPocketId) => onSelectPocket(nextPocketId)}
                placeholder="Main Balance"
                accessibilityLabel="Select pocket"
                showSelectedRightText
              />
            </>
          ) : null}

          {/* Payment Method */}
          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Payment Method</Text>
          <AnchoredDropdown
            value={manMethod}
            options={paymentMethodDropdownOptions}
            onSelect={(nextMethod) => onChangeMethod(nextMethod)}
            placeholder="Select payment method"
            accessibilityLabel="Select payment method"
          />
        </View>

        {/* 5. Opsi B: 1-Tap Borderless 4-Column Circular Category Grid (Top-8 + Show All) */}
        <View style={styles.categorySection}>
          <View style={styles.categoryHeaderRow}>
            <Text style={styles.sectionTitle}>Category</Text>
            <TouchableOpacity
              onPress={() => {
                AppHaptics.light();
                onOpenCategoryManager();
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 10, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel="Manage Categories"
            >
              <Text style={styles.inlineActionLink}>Manage</Text>
            </TouchableOpacity>
          </View>

          {categoryMissing ? (
            <Text
              style={[
                styles.categoryHintInline,
                Boolean(manCategory.trim()) && styles.categoryHintError,
              ]}
              numberOfLines={1}
            >
              {manCategory.trim()
                ? 'Previous category is unavailable — please pick another.'
                : 'Select a category below'}
            </Text>
          ) : null}

          <View style={styles.categoryGrid}>
            {categoryRows.map((row, rowIdx) => (
              <View key={`cat-row-${rowIdx}`} style={styles.categoryGridRow}>
                {row.map((cat) => {
                  const isSelected =
                    manCategory.toLowerCase() === cat.name.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={cat.id}
                      style={styles.categoryCell}
                      onPress={() => {
                        AppHaptics.selection();
                        onChangeCategory(cat.name);
                      }}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={cat.name}
                      accessibilityState={{ selected: isSelected }}
                    >
                      <View
                        style={[
                          styles.categoryCircle,
                          isSelected && {
                            backgroundColor: categoryTint,
                            borderColor: categoryTint,
                          },
                        ]}
                      >
                        <CategoryIcon
                          name={cat.icon}
                          size={19}
                          color={isSelected ? Palette.white : categoryTint}
                        />
                      </View>
                      <Text
                        style={[
                          styles.categoryLabel,
                          isSelected && styles.categoryLabelActive,
                        ]}
                        numberOfLines={2}
                      >
                        {cat.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                {row.length < 4
                  ? Array.from({ length: 4 - row.length }).map((_, emptyIdx) => (
                      <View
                        key={`cat-empty-${rowIdx}-${emptyIdx}`}
                        style={styles.categoryCellEmpty}
                      />
                    ))
                  : null}
              </View>
            ))}
          </View>

          {activeCategories.length > DEFAULT_VISIBLE_CATEGORIES ? (
            <TouchableOpacity
              style={styles.expandCategoriesBtn}
              onPress={() => {
                AppHaptics.selection();
                triggerSmoothLayout();
                setShowAllCategories((prev) => !prev);
              }}
              activeOpacity={0.72}
              accessibilityRole="button"
              accessibilityLabel={
                isCategoryExpanded
                  ? 'Show fewer categories'
                  : `Show all ${activeCategories.length} categories`
              }
            >
              <Text style={styles.expandCategoriesText}>
                {isCategoryExpanded
                  ? 'Show fewer'
                  : `Show all (${activeCategories.length})`}
              </Text>
              <AnimatedChevron
                open={isCategoryExpanded}
                size={14}
                color={Palette.primary}
              />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* 6. Progressive Disclosure: Notes & Lent / Borrowed Split */}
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
            accessibilityLabel="Toggle optional notes and lent split"
            accessibilityState={{ expanded: showOptionalDetails }}
          >
            <View style={styles.optionalToggleLeft}>
              <Text style={styles.optionalToggleTitle}>Notes & Lent Split</Text>
              <Text style={styles.optionalToggleHint} numberOfLines={1}>
                {manNotes.trim() || manIsLent || isEditingRepayment
                  ? [
                      manNotes.trim() ? 'Note added' : '',
                      manIsLent
                        ? manType === 'income'
                          ? 'Borrowed'
                          : 'Lent'
                        : isEditingRepayment
                          ? 'Repayment'
                          : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : 'Optional'}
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
                <Text style={styles.fieldLabel}>Notes</Text>
                <StableTextInput
                  style={styles.textInput}
                  placeholder="Add a note"
                  placeholderTextColor={Palette.mutedSoft}
                  value={manNotes}
                  onChangeText={onChangeNotes}
                  maxLength={100}
                  returnKeyType="done"
                  onSubmitEditing={Keyboard.dismiss}
                />

                <View style={styles.lentRow}>
                  <View style={styles.lentTextCol}>
                    <Text style={styles.lentTitle}>
                      {isEditingRepayment
                        ? 'Loan Repayment'
                        : manType === 'income'
                          ? 'Borrowed Money'
                          : 'Lent Money'}
                    </Text>
                    {loanTypeLocked ? (
                      <Text style={styles.lentLockedHint}>
                        {isEditingRepayment ? 'Linked to parent loan' : 'Has linked repayments'}
                      </Text>
                    ) : null}
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.switchTrack,
                      manIsLent && styles.switchTrackOn,
                      loanTypeLocked && { opacity: 0.45 },
                    ]}
                    disabled={loanTypeLocked}
                    onPress={() => {
                      AppHaptics.selection();
                      triggerSmoothLayout();
                      onChangeIsLent?.(!manIsLent);
                    }}
                    activeOpacity={0.8}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: manIsLent, disabled: loanTypeLocked }}
                    accessibilityLabel={manType === 'income' ? 'Borrowed Money' : 'Lent Money'}
                  >
                    <View
                      style={[
                        styles.switchThumb,
                        manIsLent && styles.switchThumbOn,
                      ]}
                    />
                  </TouchableOpacity>
                </View>

                {manIsLent ? (
                  <View style={styles.lentCounterpartyWrap}>
                    <Text style={styles.fieldLabel}>
                      {manType === 'income' ? 'Borrowed from' : 'Lent to'}
                    </Text>
                    <StableTextInput
                      style={styles.textInput}
                      placeholder="Person's name"
                      placeholderTextColor={Palette.mutedSoft}
                      value={manLentTo}
                      onChangeText={onChangeLentTo}
                      maxLength={50}
                      returnKeyType="done"
                      onSubmitEditing={Keyboard.dismiss}
                    />
                  </View>
                ) : null}
              </View>
            </AnimatedDisclosure>
          ) : null}
        </View>
      </KeyboardSafeContainer>

      {!isKeyboardVisible && (
        <View
          style={[
            styles.stickyFooter,
            { paddingBottom: Math.max(insets.bottom, 16) },
          ]}
        >
          <TouchableOpacity
            style={[styles.confirmBtn, !canSubmit && styles.confirmBtnDisabled]}
            onPress={handleSubmit}
            disabled={!canSubmit}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={isEditing ? 'Save changes' : 'Save transaction'}
            accessibilityState={{ disabled: !canSubmit, busy: saving }}
          >
            {saving ? (
              <ActivityIndicator
                size="small"
                color={Palette.white}
                style={{ marginRight: 8 }}
              />
            ) : (
              <Check size={17} color={Palette.white} style={{ marginRight: 8 }} />
            )}
            <Text style={styles.confirmBtnText} numberOfLines={1}>
              {ctaLabel}
            </Text>
          </TouchableOpacity>
        </View>
      )}

      <DatePickerModal
        visible={datePickerVisible}
        selectedDate={manDate}
        onSelectDate={(picked) => {
          onChangeDate(picked);
          setDatePickerVisible(false);
        }}
        onClose={() => setDatePickerVisible(false)}
      />

      <AmountInputModal
        visible={amountModalVisible}
        title={isEditing ? 'Edit Amount' : 'Enter Amount'}
        subtitle={manMerchant.trim() ? manMerchant.trim() : undefined}
        initialAmount={manAmount}
        privacyMode={privacyMode}
        currency={manCurrency}
        onConfirm={(formatted) => {
          onChangeAmount(formatted);
          setAmountModalVisible(false);
        }}
        onClose={() => setAmountModalVisible(false)}
      />
    </BottomSheetModal>
  );
});

ManualTxModal.displayName = 'ManualTxModal';

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 24,
  },

  /* ── 1. Expense | Income Segmented Control ─────────────────────────── */
  typeSegmentTrack: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 3,
    marginBottom: 8,
  },
  typeSegmentBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeSegmentBtnActive: {
    backgroundColor: Palette.white,
  },
  typeSegmentText: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.muted,
  },
  typeSegmentTextExpense: {
    color: Palette.primary,
    fontWeight: '700',
  },
  typeSegmentTextIncome: {
    color: Palette.accentTeal,
    fontWeight: '700',
  },

  /* ── 2. Amount-First Centered Hero ─────────────────────────────────── */
  amountHeroTap: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 18,
    paddingBottom: 8,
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
  balanceWarningSlot: {
    minHeight: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  balanceWarning: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.error,
    textAlign: 'center',
  },

  /* ── 3. Inline Date & Time Bar ─────────────────────────────────────── */
  dateTimeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
    paddingHorizontal: 2,
  },
  dateInlineGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    flexShrink: 1,
  },
  dateLinkText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '500',
    color: Palette.muted,
  },
  dateLinkTextActive: {
    color: Palette.primary,
    fontWeight: '700',
  },
  inlineSep: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.hairline,
  },
  pickDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  timeInlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 9,
    paddingHorizontal: 9,
    paddingVertical: 4,
    flexShrink: 0,
  },
  timeInput: {
    ...Typography.mono,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.ink,
    minWidth: 40,
    textAlign: 'center',
    paddingVertical: 0,
    paddingHorizontal: 0,
  },

  /* ── 4. Grouped Details Card ───────────────────────────────────────── */
  detailsCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 16,
    marginBottom: 20,
  },
  fieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  fieldLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
    marginBottom: 6,
  },
  fieldLabelInline: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
  },
  inlineActionLink: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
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
  emptySelectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  emptySelectorText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
  },

  /* ── 5. Opsi B: 4-Column Open Circular Category Grid ───────────────── */
  categorySection: {
    marginBottom: 20,
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
  },
  categoryHintInline: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginBottom: 10,
  },
  categoryHintError: {
    color: Palette.error,
    fontWeight: '600',
  },
  categoryGrid: {
    gap: 14,
  },
  categoryGridRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
  },
  categoryCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 2,
  },
  categoryCellEmpty: {
    flex: 1,
  },
  categoryCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  categoryLabel: {
    ...Typography.caption,
    fontSize: 10.5,
    lineHeight: 13.5,
    fontWeight: '500',
    color: Palette.muted,
    textAlign: 'center',
  },
  categoryLabelActive: {
    color: Palette.ink,
    fontWeight: '600',
  },
  expandCategoriesBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    marginTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  expandCategoriesText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },

  /* ── 6. Optional Notes & Lent Split ────────────────────────────────── */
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
  optionalToggleLeft: {
    flex: 1,
    minWidth: 0,
  },
  optionalToggleTitle: {
    ...Typography.subheading,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  optionalToggleHint: {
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
  lentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  lentTextCol: {
    flex: 1,
    minWidth: 0,
  },
  lentTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  lentLockedHint: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
  switchTrack: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: Palette.hairline,
    padding: 3,
    justifyContent: 'center',
  },
  switchTrackOn: {
    backgroundColor: Palette.primary,
  },
  switchThumb: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Palette.white,
  },
  switchThumbOn: {
    transform: [{ translateX: 18 }],
  },
  lentCounterpartyWrap: {
    marginTop: 12,
  },

  /* ── Sticky Footer ─────────────────────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  confirmBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
