import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  Pressable,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  Switch,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import * as Clipboard from 'expo-clipboard';
import Svg, { Defs, LinearGradient as SvgLinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ArrowLeftRight,
  Copy,
  Plus,
  Trash2,
  ArrowUpDown,
  CreditCard,
  Layers,
  Edit3,
  SlidersHorizontal,
  Check,
  Building2,
  Banknote,
  TrendingUp,
  Smartphone,
  FileText,
  X,
  ChevronDown,
  ChevronUp,
  ChevronRight,
} from 'lucide-react-native';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { Palette, Typography } from '../../theme/tokens';
import {
  Wallet,
  Pocket,
  Transaction,
  AccountType,
  CategoryIconContext,
  isTransferTransaction,
} from '../../types';
import {
  formatCurrency,
  formatCurrencyNumberForInput,
  parseAmount,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { CategoryIcon, AVAILABLE_ICONS } from '../CategoryIcon';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import {
  triggerSmoothLayout,
  ScalePressable,
  AnimatedProgressBar,
  AnimatedDisclosure,
  AnimatedChevron,
  CollapsibleDrawer,
} from '../MotionPrimitives';
import { POCKET_ICON_CATEGORIES } from './NewPocketModal';
import { TransactionItemRow } from '../TransactionItemRow';
import { BottomSheetModal } from '../BottomSheetModal';
import { AmountInputModal } from './AmountInputModal';
import { CustomAlertModal } from '../CustomAlertModal';
import { CardSkinPickerStrip } from '../CardSkinPickerStrip';
import { CardBrandLogo } from '../CardBrandLogo';
import { resolveCardSkin } from '../../constants/cardSkins';

function getMiniCardLogoScale(skinId: string): number {
  if (
    skinId === 'bni_tapcash' ||
    skinId === 'shopeepay' ||
    skinId === 'gopay' ||
    skinId === 'mandiri_emoney'
  ) {
    return 0.62;
  }
  if (
    skinId === 'seabank' ||
    skinId === 'bni' ||
    skinId.startsWith('bca_paspor') ||
    skinId.startsWith('bca_credit') ||
    skinId.startsWith('mandiri_') ||
    skinId.startsWith('bri_') ||
    skinId === 'pegadaian' ||
    skinId === 'generic_investment' ||
    skinId === 'generic_ewallet' ||
    skinId === 'generic_emoney'
  ) {
    return 0.72;
  }
  return 0.82;
}

const normalizeAccountType = (rawType?: string): AccountType => {
  const t = (rawType || '').toLowerCase();
  if (t === 'e-wallet' || t === 'ewallet') return 'E-Wallet';
  if (t === 'cash') return 'Cash';
  if (t === 'investment') return 'Investment';
  if (t === 'credit card') return 'Credit Card';
  if (t === 'e-money' || t === 'emoney') return 'E-Money';
  return 'Bank';
};

interface AccountDetailModalProps {
  wallet: Wallet | null;
  pockets: Pocket[];
  transactions: Transaction[];
  privacyMode: boolean;
  onRenameWallet: (
    walletId: string,
    newName: string,
    newType?: AccountType | string,
    newAccountNumber?: string,
    newCardSkin?: string
  ) => Promise<boolean | void> | void;
  onAdjustWalletBalance: (walletId: string, newBalance: number) => Promise<boolean | void> | void;
  onReconcileWalletBalance?: (
    walletId: string,
    targetBalance: number,
    mode: 'main' | 'total',
    options?: { logTransaction?: boolean; notes?: string }
  ) => Promise<boolean | void> | void;
  onImportStatement?: (w: Wallet) => void;
  onOpenManualForWallet?: (w: Wallet) => void;
  onOpenTransferFromWallet?: (w: Wallet) => void;
  onRenamePocket?: (
    pocketId: string,
    newName: string,
    newIcon?: string,
    newTargetAmount?: number
  ) => Promise<boolean | void> | void;
  onOpenAddPocket: (w: Wallet) => void;
  onAdjustPocket: (pocket: Pocket, w: Wallet) => void;
  onDirectAdjustPocketBalance?: (pocketId: string, newBalance: number) => Promise<void> | void;
  onDeletePocket: (pocket: Pocket) => void;
  onSelectTransaction: (tx: Transaction) => void;
  onOpenInTracker?: (w: Wallet) => void;
  onDeleteWallet: (w: Wallet) => void;
  getCategoryIconName: (
    category: string,
    type?: Transaction['type'],
    context?: CategoryIconContext
  ) => string;
  onClose: () => void;
}

interface AccountActivityListProps {
  transactions: Transaction[];
  visibleCount: number;
  walletDisplayName: string;
  privacyMode: boolean;
  getCategoryIconName: (
    category: string,
    type?: Transaction['type'],
    context?: CategoryIconContext
  ) => string;
  onSelectTransaction: (tx: Transaction) => void;
  onOpenInTracker?: () => void;
  onLoadMore: () => void;
  onCollapse: () => void;
}

const AccountActivityList = React.memo<AccountActivityListProps>(
  ({
    transactions,
    visibleCount,
    walletDisplayName,
    privacyMode,
    getCategoryIconName,
    onSelectTransaction,
    onOpenInTracker,
    onLoadMore,
    onCollapse,
  }) => {
    const displayed = transactions.slice(0, visibleCount);
    const remaining = Math.max(0, transactions.length - displayed.length);
    const nextBatchSize = Math.min(30, remaining);

    return (
      <View style={styles.sectionBlock}>
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Activity</Text>
          {onOpenInTracker ? (
            <TouchableOpacity
              style={styles.headerLinkRow}
              onPress={() => {
                AppHaptics.light();
                onOpenInTracker();
              }}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`View ${walletDisplayName} in Tracker`}
            >
              <Text style={styles.headerActionLink}>View in Tracker</Text>
              <ChevronRight size={14} color={Palette.primary} strokeWidth={2.3} />
            </TouchableOpacity>
          ) : transactions.length > 10 ? (
            <Text style={styles.activityCountHint}>
              {remaining === 0
                ? `All ${transactions.length}`
                : `${displayed.length} of ${transactions.length}`}
            </Text>
          ) : null}
        </View>

        {transactions.length === 0 ? (
          <View style={styles.emptyEditorialRow}>
            <View style={[styles.editorialIconCircle, { backgroundColor: Palette.surfaceSoft }]}>
              <CreditCard size={18} color={Palette.muted} />
            </View>
            <View style={styles.editorialTextCol}>
              <Text style={styles.editorialTitle} numberOfLines={1}>
                No activity yet
              </Text>
              <Text style={styles.editorialSub} numberOfLines={1}>
                {`Transactions for ${walletDisplayName} will show here`}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.ledgerListWrap}>
            {displayed.map((tx, idx) => {
              const isTransfer = isTransferTransaction(tx);
              return (
                <TransactionItemRow
                  key={tx.id}
                  transaction={tx}
                  categoryIcon={getCategoryIconName(tx.category, tx.type, {
                    merchantName: tx.merchantName,
                    notes: tx.notes,
                  })}
                  walletName={walletDisplayName}
                  privacyMode={privacyMode}
                  isLastInSection={idx === displayed.length - 1}
                  transferFlow={isTransfer ? (tx.type === 'expense' ? 'out' : 'in') : undefined}
                  onPress={onSelectTransaction}
                />
              );
            })}
            {remaining > 0 ? (
              <TouchableOpacity
                style={styles.expandListRow}
                activeOpacity={0.7}
                onPress={onLoadMore}
                accessibilityRole="button"
                accessibilityLabel={`Load ${nextBatchSize} more transactions`}
              >
                <Text style={styles.expandListText}>
                  {`Load ${nextBatchSize} more (${remaining} left)`}
                </Text>
                <ChevronDown size={15} color={Palette.primary} />
              </TouchableOpacity>
            ) : null}
            {transactions.length > 10 && displayed.length > 10 ? (
              <TouchableOpacity
                style={styles.expandListRow}
                activeOpacity={0.7}
                onPress={onCollapse}
                accessibilityRole="button"
                accessibilityLabel="Show latest 10 transactions"
              >
                <Text style={styles.expandListText}>Show latest 10</Text>
                <ChevronUp size={15} color={Palette.primary} />
              </TouchableOpacity>
            ) : null}
          </View>
        )}
      </View>
    );
  }
);
AccountActivityList.displayName = 'AccountActivityList';

export const AccountDetailModal: React.FC<AccountDetailModalProps> = ({
  wallet: propWallet,
  pockets,
  transactions,
  privacyMode,
  onRenameWallet,
  onAdjustWalletBalance,
  onReconcileWalletBalance,
  onImportStatement,
  onOpenManualForWallet,
  onOpenTransferFromWallet,
  onRenamePocket,
  onOpenAddPocket,
  onAdjustPocket,
  onDirectAdjustPocketBalance,
  onDeletePocket,
  onSelectTransaction,
  onOpenInTracker,
  onDeleteWallet,
  getCategoryIconName,
  onClose,
}) => {
  const insets = useSafeAreaInsets();

  // Keep the last viewed wallet while the sheet slides out (pockets/transactions are kept by the parent)
  const wallet = useLastDefined(propWallet);
  const currentPockets = pockets;
  const currentTransactions = transactions;

  const [isRenaming, setIsRenaming] = useState<boolean>(false);
  const [editName, setEditName] = useState<string>('');
  const [editType, setEditType] = useState<AccountType>('Bank');
  const [editAccountNumber, setEditAccountNumber] = useState<string>('');
  const [editCardSkin, setEditCardSkin] = useState<string>('');
  const [showAdjustAmountModal, setShowAdjustAmountModal] = useState<boolean>(false);
  const [adjustMode, setAdjustMode] = useState<'main' | 'total'>('main');
  const [logAdjustAsTx, setLogAdjustAsTx] = useState<boolean>(false);
  const [adjustingPocket, setAdjustingPocket] = useState<Pocket | null>(null);
  const lastAdjustingPocket = useLastDefined(adjustingPocket);
  const [expandedPocketId, setExpandedPocketId] = useState<string | null>(null);
  const [editingPocketId, setEditingPocketId] = useState<string | null>(null);
  const [pocketEditName, setPocketEditName] = useState<string>('');
  const [pocketEditIcon, setPocketEditIcon] = useState<string>('Briefcase');
  const [pocketEditTarget, setPocketEditTarget] = useState<string>('');
  const [showPocketTargetModal, setShowPocketTargetModal] = useState<boolean>(false);
  const [pocketIconGroupKey, setPocketIconGroupKey] = useState<string>('all');
  // Measured width of the icon viewport so the 6-column grid always fits narrow phones
  const [pocketIconBoxWidth, setPocketIconBoxWidth] = useState<number>(0);
  const [visibleActivityCount, setVisibleActivityCount] = useState<number>(10);
  const [copiedAccountNumber, setCopiedAccountNumber] = useState<boolean>(false);
  const copyFeedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const savingRenameRef = useRef<boolean>(false);
  const detailScrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const accountNumberInputRef = useRef<React.ComponentRef<typeof StableTextInput>>(null);
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const displayedPocketIcons = useMemo(() => {
    if (pocketIconGroupKey === 'all') {
      return AVAILABLE_ICONS;
    }
    const group = POCKET_ICON_CATEGORIES.find((g) => g.key === pocketIconGroupKey);
    return group ? group.icons : AVAILABLE_ICONS;
  }, [pocketIconGroupKey]);

  const pocketIconRows = useMemo(() => {
    const rows: string[][] = [];
    for (let i = 0; i < displayedPocketIcons.length; i += 6) {
      rows.push(displayedPocketIcons.slice(i, i + 6));
    }
    return rows;
  }, [displayedPocketIcons]);

  // 6 columns per row: derive the cell size from the measured viewport instead of
  // hardcoding 42px, otherwise 6 cells (252px) overflow narrow screens and the row
  // paints outside the bordered box.
  const pocketIconCellSize = useMemo(() => {
    if (!pocketIconBoxWidth) return 42;
    const innerWidth = pocketIconBoxWidth - 16; // box horizontal padding (8 + 8)
    const raw = Math.floor((innerWidth - 5 * 8) / 6); // 5 gaps of 8px
    return Math.max(30, Math.min(raw, 42));
  }, [pocketIconBoxWidth]);

  const propWalletOpen = Boolean(propWallet);

  // Reset modal UI state only when switching to a different wallet or reopening (not on every balance reload)
  useSyncOnChange([propWallet?.id, propWalletOpen], () => {
    if (propWallet) {
      setEditName(propWallet.name);
      setEditType(normalizeAccountType(propWallet.type));
      setEditAccountNumber(
        propWallet.accountNumber && propWallet.accountNumber !== 'Main'
          ? propWallet.accountNumber
          : ''
      );
      setEditCardSkin(propWallet.cardSkin || '');
      setIsRenaming(false);
      setExpandedPocketId(null);
      setEditingPocketId(null);
      setAdjustingPocket(null);
      setShowAdjustAmountModal(false);
      setAdjustMode('main');
      setLogAdjustAsTx(false);
      setShowPocketTargetModal(false);
      setVisibleActivityCount(10);
      setCopiedAccountNumber(false);
    }
  });

  useEffect(() => {
    savingRenameRef.current = false;
    if (copyFeedbackTimerRef.current) {
      clearTimeout(copyFeedbackTimerRef.current);
      copyFeedbackTimerRef.current = null;
    }
  }, [propWallet?.id, propWalletOpen]);

  useEffect(() => {
    return () => {
      if (copyFeedbackTimerRef.current) {
        clearTimeout(copyFeedbackTimerRef.current);
      }
    };
  }, []);

  const handleLoadMoreActivity = useCallback(() => {
    AppHaptics.selection();
    setVisibleActivityCount((prev) => prev + 30);
  }, []);

  const handleCollapseActivity = useCallback(() => {
    AppHaptics.selection();
    triggerSmoothLayout();
    setVisibleActivityCount(10);
  }, []);

  if (!wallet) return null;

  const walletDisplayName =
    wallet.name?.trim() ||
    (wallet.type ? `${wallet.type} Account` : 'Account');

  const allocatedSum = roundCurrencyAmount(
    currentPockets.reduce((sum, p) => sum + p.balance, 0),
    wallet.currency
  );
  const rawMainBal = roundCurrencyAmount(wallet.balance - allocatedSum, wallet.currency);
  const isMainBalNegative = rawMainBal < 0;
  const allocatedPct =
    wallet.balance > 0 ? Math.min(Math.max((allocatedSum / wallet.balance) * 100, 0), 100) : 0;

  const canSaveAccount = !!editName.trim() && !!editType.trim();
  const canSavePocket = !!pocketEditName.trim() && !!pocketEditIcon.trim();

  const handleSaveRename = async () => {
    if (savingRenameRef.current) return;
    const trimmed = editName.trim();
    if (!trimmed || !canSaveAccount) {
      showAlert('Invalid Name', 'Account name cannot be empty.', undefined, 'warning');
      return;
    }
    Keyboard.dismiss();
    savingRenameRef.current = true;
    try {
      const ok = await onRenameWallet(
        wallet.id,
        trimmed,
        editType,
        editAccountNumber.trim(),
        editCardSkin
      );
      if (ok !== false) {
        setIsRenaming(false);
      }
    } finally {
      savingRenameRef.current = false;
    }
  };

  const handleSavePocketRename = async (pocketId: string) => {
    if (savingRenameRef.current) return;
    const trimmed = pocketEditName.trim();
    if (!trimmed || !canSavePocket) {
      showAlert('Invalid Name', 'Pocket name cannot be empty.', undefined, 'warning');
      return;
    }
    Keyboard.dismiss();
    const parsedTarget = pocketEditTarget.trim()
      ? parseAmount(pocketEditTarget, wallet.currency)
      : 0;
    const safeTarget = isNaN(parsedTarget) || parsedTarget < 0 ? 0 : parsedTarget;
    savingRenameRef.current = true;
    try {
      if (onRenamePocket) {
        const ok = await onRenamePocket(pocketId, trimmed, pocketEditIcon, safeTarget);
        if (ok !== false) {
          setEditingPocketId(null);
        }
      } else {
        setEditingPocketId(null);
      }
    } finally {
      savingRenameRef.current = false;
    }
  };

  const toggleAccountEdit = () => {
    AppHaptics.light();
    triggerSmoothLayout();
    if (isRenaming) {
      Keyboard.dismiss();
      setIsRenaming(false);
    } else {
      setEditName(wallet.name);
      setEditType(normalizeAccountType(wallet.type));
      setEditAccountNumber(
        wallet.accountNumber && wallet.accountNumber !== 'Main'
          ? wallet.accountNumber
          : ''
      );
      setEditCardSkin(wallet.cardSkin || '');
      setIsRenaming(true);
      requestAnimationFrame(() => {
        detailScrollRef.current?.scrollTo({ y: 0, animated: true });
      });
    }
  };

  const previewWallet = isRenaming
    ? {
        ...wallet,
        name: editName.trim() || wallet.name,
        type: editType,
        accountNumber: editAccountNumber.trim(),
        cardSkin: editCardSkin,
      }
    : wallet;
  const activeSkin = resolveCardSkin(previewWallet);
  const swatchBg = activeSkin.gradient[0] || wallet.color || Palette.primary;
  const swatchGradId = `acc-mini-${activeSkin.id}`;
  const miniLogoScale = getMiniCardLogoScale(activeSkin.id);
  const rawAccountNumber =
    previewWallet.accountNumber &&
    previewWallet.accountNumber.trim().toLowerCase() !== 'main'
      ? previewWallet.accountNumber.trim()
      : '';
  const accountMetaSubtitle = [previewWallet.type || 'Account', rawAccountNumber]
    .filter(Boolean)
    .join(' · ');

  const handleCopyAccountNumber = async () => {
    if (!rawAccountNumber) return;
    const copyValue = /^[\d\s-]+$/.test(rawAccountNumber)
      ? rawAccountNumber.replace(/[\s-]+/g, '')
      : rawAccountNumber;
    try {
      await Clipboard.setStringAsync(copyValue);
      AppHaptics.success();
      setCopiedAccountNumber(true);
      if (copyFeedbackTimerRef.current) {
        clearTimeout(copyFeedbackTimerRef.current);
      }
      copyFeedbackTimerRef.current = setTimeout(() => {
        copyFeedbackTimerRef.current = null;
        setCopiedAccountNumber(false);
      }, 1800);
    } catch {
      AppHaptics.error();
    }
  };

  const accountTypeDropdownOptions: AnchoredDropdownOption[] = [
    {
      value: 'Bank',
      label: 'Bank',
      icon: <Building2 size={14} color={Palette.primary} />,
      iconBg: Palette.tintExpense,
    },
    {
      value: 'E-Wallet',
      label: 'E-Wallet',
      icon: <Smartphone size={14} color={Palette.accentTeal} />,
      iconBg: Palette.tintIncome,
    },
    {
      value: 'Cash',
      label: 'Cash',
      icon: <Banknote size={14} color={Palette.accentAmber} />,
      iconBg: Palette.surfaceSoft,
    },
    {
      value: 'Investment',
      label: 'Investment',
      icon: <TrendingUp size={14} color={Palette.success} />,
      iconBg: '#EAF8ED',
    },
    {
      value: 'Credit Card',
      label: 'Credit Card',
      icon: <CreditCard size={14} color={Palette.accentBlue} />,
      iconBg: '#EDF5FF',
    },
    {
      value: 'E-Money',
      label: 'E-Money',
      icon: <ContactlessCardIcon size={14} color={Palette.ink} />,
      iconBg: Palette.surfaceSoft,
    },
  ];

  const isModalOpen = Boolean(propWallet);

  return (
    <BottomSheetModal
      visible={isModalOpen}
      onClose={onClose}
      fullPage={true}
      presentation="push"
      sheetStyle={styles.fullPageCanvas}
    >
      {/* Clean Top Navigation Bar (max 2 trailing actions per Apple HIG / MD3) */}
      <View style={[styles.topNavBar, { paddingTop: insets.top + 10 }]}>
        <ScalePressable
          contentStyle={styles.navCircleBtn}
          scaleTo={0.9}
          onPress={() => {
            AppHaptics.light();
            onClose();
          }}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={19} color={Palette.ink} strokeWidth={2.1} />
        </ScalePressable>

        <View style={styles.topNavRightCluster}>
          {onImportStatement ? (
            <ScalePressable
              contentStyle={styles.navCircleBtn}
              scaleTo={0.9}
              onPress={() => {
                AppHaptics.light();
                setIsRenaming(false);
                onImportStatement(wallet);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Import e-Statement"
            >
              <FileText size={16} color={Palette.ink} strokeWidth={2} />
            </ScalePressable>
          ) : null}
          <ScalePressable
            contentStyle={[styles.navCircleBtn, isRenaming && styles.navCircleBtnActive]}
            scaleTo={0.9}
            onPress={toggleAccountEdit}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={isRenaming ? 'Close edit account' : 'Edit account'}
          >
            {isRenaming ? (
              <X size={18} color={Palette.white} strokeWidth={2.2} />
            ) : (
              <Edit3 size={17} color={Palette.ink} strokeWidth={2} />
            )}
          </ScalePressable>
        </View>
      </View>

      <KeyboardSafeContainer
        scrollRef={detailScrollRef}
        contentContainerStyle={styles.scrollContent}
        extraBottomSpace={Math.max(insets.bottom, 20) + 24}
      >
        {/* 1. Modern Neobank Balance-First Header (Opsi A — Wise/Revolut editorial hierarchy) */}
        <View style={styles.heroHeader}>
          <View style={styles.identityRow}>
            <View
              style={[
                styles.miniCardSwatch,
                {
                  backgroundColor: swatchBg,
                  borderColor: activeSkin.borderColor,
                },
              ]}
            >
              <Svg
                width="100%"
                height="100%"
                viewBox="0 0 68 44"
                preserveAspectRatio="none"
                style={StyleSheet.absoluteFill}
                pointerEvents="none"
              >
                <Defs>
                  <SvgLinearGradient id={swatchGradId} x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor={activeSkin.gradient[0]} />
                    <Stop
                      offset="55%"
                      stopColor={activeSkin.gradient[1] || activeSkin.gradient[0]}
                    />
                    <Stop
                      offset="100%"
                      stopColor={
                        activeSkin.gradient[2] ||
                        activeSkin.gradient[1] ||
                        activeSkin.gradient[0]
                      }
                    />
                  </SvgLinearGradient>
                </Defs>
                <Rect x={0} y={0} width={68} height={44} fill={`url(#${swatchGradId})`} />
              </Svg>
              <View style={styles.miniCardSheen} />
              <View
                style={[
                  styles.miniCardLogoWrap,
                  { transform: [{ scale: miniLogoScale }] },
                ]}
              >
                <CardBrandLogo skin={activeSkin} variant="portrait" />
              </View>
            </View>
            <View style={styles.identityTextCol}>
              <Text style={styles.identityTitle} numberOfLines={1}>
                {previewWallet.name?.trim() || walletDisplayName}
              </Text>
              <View style={styles.identitySubRow}>
                <Text style={styles.identitySubtitle} numberOfLines={1}>
                  {accountMetaSubtitle}
                </Text>
                {rawAccountNumber ? (
                  <TouchableOpacity
                    style={[
                      styles.copyAccountBtn,
                      copiedAccountNumber && styles.copyAccountBtnDone,
                    ]}
                    onPress={handleCopyAccountNumber}
                    activeOpacity={0.7}
                    hitSlop={{ top: 10, bottom: 10, left: 8, right: 12 }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      copiedAccountNumber
                        ? 'Account number copied'
                        : `Copy account number ${rawAccountNumber}`
                    }
                  >
                    {copiedAccountNumber ? (
                      <Check size={13} color={Palette.success} strokeWidth={2.5} />
                    ) : (
                      <Copy size={13} color={Palette.muted} strokeWidth={2} />
                    )}
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          </View>

          <Text
            style={styles.heroBalanceAmount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {formatCurrency(wallet.balance, wallet.currency, privacyMode)}
          </Text>

          {/* Main | Pockets Split — shown cleanly ONLY when pockets exist */}
          {currentPockets.length > 0 ? (
            <View style={styles.balanceSplitBlock}>
              <AnimatedProgressBar
                percentage={privacyMode ? 0 : allocatedPct}
                fillColor={Palette.accentTeal}
                trackColor={Palette.surfaceSoft}
                height={3.5}
                borderRadius={2}
                style={styles.allocationTrack}
              />
              <View style={styles.splitRow}>
                <View style={styles.splitCol}>
                  <Text style={styles.splitLabel}>Main Balance</Text>
                  <Text
                    style={[styles.splitValue, isMainBalNegative && { color: Palette.error }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatCurrency(rawMainBal, wallet.currency, privacyMode)}
                  </Text>
                </View>

                <View style={styles.splitDivider} />

                <View style={styles.splitCol}>
                  <Text style={styles.splitLabel}>
                    {`Pockets (${currentPockets.length})`}
                  </Text>
                  <Text
                    style={[styles.splitValue, { color: Palette.accentTeal }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatCurrency(allocatedSum, wallet.currency, privacyMode)}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>

        {/* 2. Collapsible Inline Edit Account Card (with AnchoredDropdown + Delete Account) */}
        {isRenaming && (
          <AnimatedDisclosure>
            <View style={styles.editCard}>
              <View style={styles.editCardHeaderRow}>
                <Text style={styles.editCardTitle}>Edit Account</Text>
                <TouchableOpacity
                  onPress={() => {
                    Keyboard.dismiss();
                    triggerSmoothLayout();
                    setIsRenaming(false);
                  }}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel editing account"
                >
                  <X size={16} color={Palette.muted} />
                </TouchableOpacity>
              </View>

              <Text style={styles.editFieldLabel}>
                Account Name <Text style={styles.requiredStar}>*</Text>
              </Text>
              <StableTextInput
                style={styles.editInput}
                value={editName}
                onChangeText={setEditName}
                placeholder="Enter account name"
                placeholderTextColor={Palette.mutedSoft}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => accountNumberInputRef.current?.focus()}
                maxLength={40}
              />

              <Text style={styles.editFieldLabel}>Card Design</Text>
              <View style={{ marginBottom: 14 }}>
                <CardSkinPickerStrip
                  selectedSkin={editCardSkin}
                  accountName={editName.trim() || wallet.name}
                  accountType={editType}
                  onSelectSkin={setEditCardSkin}
                />
              </View>

              <Text style={styles.editFieldLabel}>Note / Account Number</Text>
              <StableTextInput
                ref={accountNumberInputRef}
                style={styles.editInput}
                value={editAccountNumber}
                onChangeText={setEditAccountNumber}
                placeholder="e.g. 1234 5678 or short note"
                placeholderTextColor={Palette.mutedSoft}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                maxLength={40}
              />

              <Text style={styles.editFieldLabel}>
                Account Category <Text style={styles.requiredStar}>*</Text>
              </Text>
              <View style={{ marginBottom: 14 }}>
                <AnchoredDropdown
                  value={editType}
                  options={accountTypeDropdownOptions}
                  onSelect={(val) => setEditType(val as AccountType)}
                  placeholder="Select category"
                  accessibilityLabel="Account category"
                  triggerStyle={styles.editDropdownTrigger}
                />
              </View>

              <View style={styles.editActionRow}>
                <TouchableOpacity
                  style={styles.cancelEditBtn}
                  onPress={() => {
                    Keyboard.dismiss();
                    triggerSmoothLayout();
                    setIsRenaming(false);
                  }}
                  activeOpacity={0.7}
                >
                  <Text style={styles.cancelEditBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.saveEditBtn, !canSaveAccount && { opacity: 0.5 }]}
                  onPress={handleSaveRename}
                  disabled={!canSaveAccount}
                  activeOpacity={0.8}
                  accessibilityState={{ disabled: !canSaveAccount }}
                >
                  <Check size={14} color={Palette.white} />
                  <Text style={styles.saveEditBtnText}>Save Changes</Text>
                </TouchableOpacity>
              </View>

              {/* Progressive Disclosure: Destructive Delete Account inside Edit Panel */}
              <TouchableOpacity
                style={styles.deleteAccountInlineRow}
                onPress={() => {
                  AppHaptics.medium();
                  onDeleteWallet(wallet);
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Delete account ${walletDisplayName}`}
              >
                <Trash2 size={15} color={Palette.error} />
                <View style={styles.deleteAccountTextCol}>
                  <Text style={styles.deleteAccountTitle}>Delete Account</Text>
                  <Text style={styles.deleteAccountSub}>
                    Removes account while keeping archived history
                  </Text>
                </View>
                <ChevronRight size={15} color={Palette.error} />
              </TouchableOpacity>
            </View>
          </AnimatedDisclosure>
        )}

        {/* 3. Modern 4-Circle Quick Actions Bar (Primary solid + 3 clean neutral circles) */}
        <View style={styles.quickActionBar}>
          {onOpenManualForWallet ? (
            <ScalePressable
              style={styles.quickActionCol}
              contentStyle={styles.quickActionInner}
              scaleTo={0.92}
              onPress={() => {
                AppHaptics.light();
                setIsRenaming(false);
                onOpenManualForWallet(wallet);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Record transaction for ${walletDisplayName}`}
            >
              <View style={styles.quickCirclePrimary}>
                <Edit3 size={18} color={Palette.white} strokeWidth={2.1} />
              </View>
              <Text style={styles.quickActionLabel} numberOfLines={1}>
                Record
              </Text>
            </ScalePressable>
          ) : null}

          {onOpenTransferFromWallet ? (
            <ScalePressable
              style={styles.quickActionCol}
              contentStyle={styles.quickActionInner}
              scaleTo={0.92}
              onPress={() => {
                AppHaptics.light();
                setIsRenaming(false);
                onOpenTransferFromWallet(wallet);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Transfer from ${walletDisplayName}`}
            >
              <View style={styles.quickCircleNeutral}>
                <ArrowLeftRight size={18} color={Palette.ink} strokeWidth={2} />
              </View>
              <Text style={styles.quickActionLabel} numberOfLines={1}>
                Transfer
              </Text>
            </ScalePressable>
          ) : null}

          <ScalePressable
            style={styles.quickActionCol}
            contentStyle={styles.quickActionInner}
            scaleTo={0.92}
            onPress={() => onOpenAddPocket(wallet)}
            accessibilityRole="button"
            accessibilityLabel={`Add pocket in ${walletDisplayName}`}
          >
            <View style={styles.quickCircleNeutral}>
              <Plus size={19} color={Palette.ink} strokeWidth={2.2} />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={1}>
              Pocket
            </Text>
          </ScalePressable>

          <ScalePressable
            style={styles.quickActionCol}
            contentStyle={styles.quickActionInner}
            scaleTo={0.92}
            onPress={() => {
              AppHaptics.light();
              setIsRenaming(false);
              setAdjustMode(allocatedSum > 0.005 ? 'main' : 'total');
              setLogAdjustAsTx(false);
              setShowAdjustAmountModal(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Adjust account balance"
          >
            <View style={styles.quickCircleNeutral}>
              <SlidersHorizontal size={17} color={Palette.ink} strokeWidth={2} />
            </View>
            <Text style={styles.quickActionLabel} numberOfLines={1}>
              Adjust
            </Text>
          </ScalePressable>
        </View>

        {/* 4. Pockets Section — Open Editorial Rows with Tap-to-Reveal Actions */}
        <View style={styles.sectionBlock}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Pockets</Text>
            {currentPockets.length > 0 ? (
              <TouchableOpacity
                onPress={() => {
                  AppHaptics.light();
                  onOpenAddPocket(wallet);
                }}
                activeOpacity={0.7}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Add pocket in ${walletDisplayName}`}
              >
                <Text style={styles.headerActionLink}>+ Add</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {currentPockets.length === 0 ? (
            <Pressable
              style={({ pressed }) => [
                styles.emptyEditorialRow,
                pressed && styles.pocketEditorialRowPressed,
              ]}
              onPress={() => {
                AppHaptics.light();
                onOpenAddPocket(wallet);
              }}
              accessibilityRole="button"
              accessibilityLabel={`Create a pocket in ${walletDisplayName}`}
            >
              <View style={[styles.editorialIconCircle, { backgroundColor: Palette.tintExpense }]}>
                <Layers size={18} color={Palette.primary} />
              </View>
              <View style={styles.editorialTextCol}>
                <Text style={styles.editorialTitle} numberOfLines={1}>
                  Create a Pocket
                </Text>
                <Text style={styles.editorialSub} numberOfLines={1}>
                  Set aside funds for goals or bills
                </Text>
              </View>
              <ChevronRight size={15} color={Palette.mutedSoft} style={styles.rowChevron} />
            </Pressable>
          ) : (
            <View>
              {currentPockets.map((p, idx) => {
                const isLast = idx === currentPockets.length - 1;
                const isEditingThisPocket = editingPocketId === p.id;
                const isExpanded = expandedPocketId === p.id || isEditingThisPocket;
                const hasGoal = Boolean(p.targetAmount && p.targetAmount > 0);
                const goalPct = hasGoal
                  ? Math.min(Math.round((p.balance / (p.targetAmount || 1)) * 100), 100)
                  : 0;
                const goalWidth = hasGoal
                  ? Math.min(Math.max((p.balance / (p.targetAmount || 1)) * 100, 0), 100)
                  : 0;
                const goalReached = hasGoal && p.balance >= (p.targetAmount || 0);
                const accentColor = p.color || Palette.primary;

                return (
                  <View key={p.id}>
                    <Pressable
                      style={({ pressed }) => [
                        styles.pocketEditorialRow,
                        pressed && styles.pocketEditorialRowPressed,
                      ]}
                      onPress={() => {
                        AppHaptics.selection();
                        if (isEditingThisPocket) {
                          Keyboard.dismiss();
                          setEditingPocketId(null);
                          setExpandedPocketId(null);
                        } else {
                          setExpandedPocketId((prev) => (prev === p.id ? null : p.id));
                        }
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`${p.name}, ${formatCurrency(p.balance, wallet.currency, privacyMode)}`}
                      accessibilityState={{ expanded: isExpanded }}
                    >
                      <View
                        style={[
                          styles.editorialIconCircle,
                          { backgroundColor: `${accentColor}1A` },
                        ]}
                      >
                        <CategoryIcon
                          name={isEditingThisPocket ? pocketEditIcon : p.icon}
                          size={18}
                          color={accentColor}
                        />
                      </View>

                      <View style={styles.pocketTextCol}>
                        <Text style={styles.editorialTitle} numberOfLines={1}>
                          {isEditingThisPocket ? pocketEditName || p.name : p.name}
                        </Text>
                        <Text
                          style={[
                            styles.editorialSub,
                            goalReached && !privacyMode && { color: Palette.success },
                          ]}
                          numberOfLines={1}
                        >
                          {hasGoal && p.targetAmount
                            ? privacyMode
                              ? 'Target goal set'
                              : goalReached
                                ? 'Goal reached'
                                : `${goalPct}% · Target ${formatCurrency(p.targetAmount, wallet.currency, false)}`
                            : 'Pocket'}
                        </Text>
                        {hasGoal && p.targetAmount ? (
                          <AnimatedProgressBar
                            percentage={privacyMode ? 0 : goalWidth}
                            fillColor={goalReached ? Palette.success : accentColor}
                            trackColor={Palette.surfaceSoft}
                            height={3.5}
                            borderRadius={2}
                            style={styles.pocketRowProgress}
                          />
                        ) : null}
                      </View>

                      <View style={styles.pocketRightCluster}>
                        <Text
                          style={styles.pocketBalanceText}
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.78}
                        >
                          {formatCurrency(p.balance, wallet.currency, privacyMode)}
                        </Text>
                        <View style={styles.rowChevron}>
                          <AnimatedChevron
                            open={isExpanded}
                            size={15}
                            color={Palette.mutedSoft}
                          />
                        </View>
                      </View>
                    </Pressable>

                    {/* Progressive Disclosure: Inline Action Strip OR Inline Pocket Editor */}
                    {isEditingThisPocket ? (
                      <AnimatedDisclosure>
                        <View style={styles.pocketEditPanel}>
                          <Text style={styles.editFieldLabel}>
                            Pocket Name <Text style={styles.requiredStar}>*</Text>
                          </Text>
                          <StableTextInput
                            style={[styles.editInput, styles.pocketEditInput]}
                            value={pocketEditName}
                            onChangeText={setPocketEditName}
                            placeholder="Enter pocket name"
                            placeholderTextColor={Palette.mutedSoft}
                            returnKeyType="done"
                            onSubmitEditing={Keyboard.dismiss}
                            maxLength={30}
                          />

                          <Text style={styles.editFieldLabel}>Target Goal (Optional)</Text>
                          <View style={styles.pocketTargetPickerRow}>
                            <TouchableOpacity
                              style={styles.pocketTargetPickerBox}
                              onPress={() => {
                                AppHaptics.light();
                                Keyboard.dismiss();
                                setShowPocketTargetModal(true);
                              }}
                              activeOpacity={0.8}
                              accessibilityRole="button"
                              accessibilityLabel={
                                privacyMode
                                  ? 'Target goal, hidden'
                                  : `Target goal, ${pocketEditTarget || 'none'} ${wallet.currency}`
                              }
                            >
                              <Text style={styles.pocketTargetPrefixInline}>
                                {wallet.currency === 'IDR' ? 'Rp' : '$'}
                              </Text>
                              <Text
                                style={[
                                  styles.pocketTargetValue,
                                  !pocketEditTarget && styles.pocketTargetPlaceholder,
                                ]}
                                numberOfLines={1}
                              >
                                {privacyMode && pocketEditTarget
                                  ? '••••••'
                                  : pocketEditTarget ||
                                    (wallet.currency === 'IDR'
                                      ? '0 (no target)'
                                      : '0.00 (no target)')}
                              </Text>
                            </TouchableOpacity>
                            {pocketEditTarget ? (
                              <TouchableOpacity
                                style={styles.pocketTargetClearBtn}
                                onPress={() => {
                                  AppHaptics.selection();
                                  setPocketEditTarget('');
                                }}
                                activeOpacity={0.75}
                                accessibilityRole="button"
                                accessibilityLabel="Clear target goal"
                                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                              >
                                <X size={15} color={Palette.muted} />
                              </TouchableOpacity>
                            ) : null}
                          </View>

                          <Text style={styles.editFieldLabel}>
                            Pocket Icon <Text style={styles.requiredStar}>*</Text>
                          </Text>
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            keyboardShouldPersistTaps="handled"
                            style={styles.pocketIconFilterScroll}
                            contentContainerStyle={styles.pocketIconFilterContent}
                          >
                            <TouchableOpacity
                              style={[
                                styles.pocketIconFilterChip,
                                pocketIconGroupKey === 'all' && styles.pocketIconFilterChipActive,
                              ]}
                              onPress={() => {
                                AppHaptics.selection();
                                setPocketIconGroupKey('all');
                              }}
                              activeOpacity={0.7}
                            >
                              <Text
                                style={[
                                  styles.pocketIconFilterChipText,
                                  pocketIconGroupKey === 'all' &&
                                    styles.pocketIconFilterChipTextActive,
                                ]}
                              >
                                All
                              </Text>
                            </TouchableOpacity>
                            {POCKET_ICON_CATEGORIES.map((cat) => {
                              const isActive = pocketIconGroupKey === cat.key;
                              return (
                                <TouchableOpacity
                                  key={cat.key}
                                  style={[
                                    styles.pocketIconFilterChip,
                                    isActive && styles.pocketIconFilterChipActive,
                                  ]}
                                  onPress={() => {
                                    AppHaptics.selection();
                                    setPocketIconGroupKey(cat.key);
                                  }}
                                  activeOpacity={0.7}
                                >
                                  <Text
                                    style={[
                                      styles.pocketIconFilterChipText,
                                      isActive && styles.pocketIconFilterChipTextActive,
                                    ]}
                                  >
                                    {cat.name}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </ScrollView>

                          <View
                            style={styles.pocketIconScrollBox}
                            onLayout={(e) => {
                              const w = Math.round(e.nativeEvent.layout.width);
                              if (w > 0 && Math.abs(w - pocketIconBoxWidth) > 1) {
                                setPocketIconBoxWidth(w);
                              }
                            }}
                          >
                            <ScrollView
                              style={styles.pocketIconScrollView}
                              contentContainerStyle={styles.pocketIconGridContent}
                              nestedScrollEnabled={true}
                              keyboardShouldPersistTaps="handled"
                              showsVerticalScrollIndicator={false}
                            >
                              {pocketIconRows.map((row, rowIdx) => (
                                <View key={`p-icon-row-${rowIdx}`} style={styles.pocketIconRow}>
                                  {row.map((iconName) => {
                                    const isIconSelected = pocketEditIcon === iconName;
                                    return (
                                      <TouchableOpacity
                                        key={iconName}
                                        style={[
                                          styles.pocketIconOptionBtn,
                                          { width: pocketIconCellSize, height: pocketIconCellSize },
                                          isIconSelected && styles.pocketIconOptionBtnSelected,
                                        ]}
                                        onPress={() => {
                                          AppHaptics.selection();
                                          setPocketEditIcon(iconName);
                                        }}
                                        activeOpacity={0.75}
                                        accessibilityRole="button"
                                        accessibilityLabel={`Select icon ${iconName}`}
                                        accessibilityState={{ selected: isIconSelected }}
                                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                                      >
                                        <CategoryIcon
                                          name={iconName}
                                          size={Math.min(19, Math.floor(pocketIconCellSize * 0.46))}
                                          color={isIconSelected ? Palette.white : Palette.ink}
                                        />
                                      </TouchableOpacity>
                                    );
                                  })}
                                  {row.length < 6 &&
                                    Array.from({ length: 6 - row.length }).map((_, emptyIdx) => (
                                      <View
                                        key={`p-icon-placeholder-${emptyIdx}`}
                                        style={[
                                          styles.pocketIconPlaceholder,
                                          { width: pocketIconCellSize, height: pocketIconCellSize },
                                        ]}
                                      />
                                    ))}
                                </View>
                              ))}
                            </ScrollView>
                          </View>

                          <View style={[styles.editActionRow, { marginTop: 12 }]}>
                            <TouchableOpacity
                              style={styles.cancelEditBtn}
                              onPress={() => {
                                Keyboard.dismiss();
                                triggerSmoothLayout();
                                setEditingPocketId(null);
                              }}
                              activeOpacity={0.7}
                            >
                              <Text style={styles.cancelEditBtnText}>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.saveEditBtn, !canSavePocket && { opacity: 0.5 }]}
                              onPress={() => handleSavePocketRename(p.id)}
                              disabled={!canSavePocket}
                              activeOpacity={0.8}
                              accessibilityState={{ disabled: !canSavePocket }}
                            >
                              <Check size={14} color={Palette.white} />
                              <Text style={styles.saveEditBtnText}>Save Pocket</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </AnimatedDisclosure>
                    ) : (
                      <CollapsibleDrawer open={isExpanded} estimatedHeight={58}>
                        <View style={styles.pocketRevealWrap}>
                          <View style={styles.pocketRevealActionBar}>
                            <Pressable
                              style={({ pressed }) => [
                                styles.pocketInlineAction,
                                pressed && styles.pocketInlineActionPressed,
                              ]}
                              onPress={() => {
                                AppHaptics.light();
                                onAdjustPocket(p, wallet);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel="Move funds between pocket and account"
                            >
                              <ArrowUpDown size={13} color={Palette.primary} />
                              <Text style={[styles.pocketInlineActionText, { color: Palette.primary }]}>
                                Move
                              </Text>
                            </Pressable>

                            <View style={styles.pocketInlineSep} />

                            <Pressable
                              style={({ pressed }) => [
                                styles.pocketInlineAction,
                                pressed && styles.pocketInlineActionPressed,
                              ]}
                              onPress={() => {
                                AppHaptics.light();
                                setAdjustingPocket(p);
                              }}
                              accessibilityRole="button"
                              accessibilityLabel="Directly adjust pocket balance"
                            >
                              <SlidersHorizontal size={13} color={Palette.ink} />
                              <Text style={styles.pocketInlineActionText}>Adjust</Text>
                            </Pressable>

                            <View style={styles.pocketInlineSep} />

                            <Pressable
                              style={({ pressed }) => [
                                styles.pocketInlineAction,
                                pressed && styles.pocketInlineActionPressed,
                              ]}
                              onPress={() => {
                                AppHaptics.light();
                                setEditingPocketId(p.id);
                                setPocketEditName(p.name);
                                setPocketEditIcon(p.icon || 'Briefcase');
                                setPocketEditTarget(
                                  p.targetAmount && p.targetAmount > 0
                                    ? formatCurrencyNumberForInput(p.targetAmount, wallet.currency)
                                    : ''
                                );
                                setPocketIconGroupKey('all');
                              }}
                              accessibilityRole="button"
                              accessibilityLabel={`Edit pocket ${p.name}`}
                            >
                              <Edit3 size={13} color={Palette.ink} />
                              <Text style={styles.pocketInlineActionText}>Edit</Text>
                            </Pressable>

                            <View style={styles.pocketInlineSep} />

                            <Pressable
                              style={({ pressed }) => [
                                styles.pocketInlineAction,
                                pressed && styles.pocketInlineActionPressed,
                              ]}
                              onPress={() => onDeletePocket(p)}
                              accessibilityRole="button"
                              accessibilityLabel={`Delete pocket ${p.name}`}
                            >
                              <Trash2 size={13} color={Palette.error} />
                              <Text style={[styles.pocketInlineActionText, { color: Palette.error }]}>
                                Delete
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      </CollapsibleDrawer>
                    )}

                    {!isLast ? <View style={styles.insetDivider} /> : null}
                  </View>
                );
              })}
            </View>
          )}
        </View>

        {/* 5. Account Activity — Unified Editorial Ledger (1:1 Tracker style) */}
        <AccountActivityList
          transactions={currentTransactions}
          visibleCount={visibleActivityCount}
          walletDisplayName={walletDisplayName}
          privacyMode={privacyMode}
          getCategoryIconName={getCategoryIconName}
          onSelectTransaction={onSelectTransaction}
          onOpenInTracker={onOpenInTracker ? () => onOpenInTracker(wallet) : undefined}
          onLoadMore={handleLoadMoreActivity}
          onCollapse={handleCollapseActivity}
        />
      </KeyboardSafeContainer>

      <AmountInputModal
        visible={showAdjustAmountModal}
        title={
          allocatedSum > 0.005
            ? adjustMode === 'main'
              ? 'Adjust Main Balance'
              : 'Adjust Total Balance'
            : 'Adjust Balance'
        }
        subtitle={`${walletDisplayName} · Current ${formatCurrency(
          allocatedSum > 0.005 && adjustMode === 'main' ? rawMainBal : wallet.balance,
          wallet.currency,
          privacyMode
        )}`}
        resetKey={allocatedSum > 0.005 ? adjustMode : 'total'}
        initialAmount={
          allocatedSum > 0.005 && adjustMode === 'main'
            ? formatCurrencyNumberForInput(Math.max(0, rawMainBal), wallet.currency)
            : formatCurrencyNumberForInput(wallet.balance, wallet.currency)
        }
        privacyMode={privacyMode}
        headerAccessory={
          allocatedSum > 0.005 ? (
            <View style={styles.adjustModeWrap}>
              <View style={styles.adjustModeRow}>
                {(
                  [
                    { key: 'main' as const, label: 'Main Balance' },
                    { key: 'total' as const, label: 'Total Account' },
                  ] as const
                ).map((opt) => {
                  const active = adjustMode === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      style={[styles.adjustModeBtn, active && styles.adjustModeBtnActive]}
                      onPress={() => {
                        if (adjustMode === opt.key) return;
                        AppHaptics.selection();
                        setAdjustMode(opt.key);
                      }}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[styles.adjustModeText, active && styles.adjustModeTextActive]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <Text style={styles.adjustModeHint} numberOfLines={1}>
                {adjustMode === 'main'
                  ? `Pockets locked: ${formatCurrency(allocatedSum, wallet.currency, privacyMode)}`
                  : `Includes pockets: ${formatCurrency(allocatedSum, wallet.currency, privacyMode)}`}
              </Text>
            </View>
          ) : undefined
        }
        validateAmount={(num) => {
          const effectiveMode: 'main' | 'total' = allocatedSum > 0.005 ? adjustMode : 'total';
          const eps = wallet.currency === 'USD' ? 0.0001 : 0;
          if (effectiveMode === 'total' && allocatedSum > 0.005 && num < allocatedSum - eps) {
            return {
              blocked: true,
              message: `Below pocket reserve (${formatCurrency(allocatedSum, wallet.currency, privacyMode)})`,
            };
          }
          const nextMain =
            effectiveMode === 'main'
              ? roundCurrencyAmount(num, wallet.currency)
              : roundCurrencyAmount(num - allocatedSum, wallet.currency);
          const nextTotal =
            effectiveMode === 'main'
              ? roundCurrencyAmount(allocatedSum + nextMain, wallet.currency)
              : roundCurrencyAmount(num, wallet.currency);
          const delta = roundCurrencyAmount(nextTotal - wallet.balance, wallet.currency);
          if (Math.abs(delta) <= eps) {
            return { blocked: true };
          }
          return null;
        }}
        renderLiveMeta={(num) => {
          const effectiveMode: 'main' | 'total' = allocatedSum > 0.005 ? adjustMode : 'total';
          const eps = wallet.currency === 'USD' ? 0.0001 : 0;
          const nextMain =
            effectiveMode === 'main'
              ? roundCurrencyAmount(num, wallet.currency)
              : roundCurrencyAmount(num - allocatedSum, wallet.currency);
          const nextTotal =
            effectiveMode === 'main'
              ? roundCurrencyAmount(allocatedSum + nextMain, wallet.currency)
              : roundCurrencyAmount(num, wallet.currency);
          const delta = roundCurrencyAmount(nextTotal - wallet.balance, wallet.currency);

          if (Math.abs(delta) <= eps) {
            return <Text style={styles.liveDeltaMuted}>No change</Text>;
          }

          const deltaStr = privacyMode
            ? '••••••'
            : delta > 0
              ? `+${formatCurrency(delta, wallet.currency)}`
              : `-${formatCurrency(Math.abs(delta), wallet.currency)}`;

          return (
            <View style={styles.liveDeltaRow}>
              <Text
                style={[
                  styles.liveDeltaValue,
                  !privacyMode && (delta > 0 ? styles.liveDeltaPositive : styles.liveDeltaNegative),
                ]}
                numberOfLines={1}
              >
                {deltaStr}
              </Text>
              {allocatedSum > 0.005 ? (
                <Text style={styles.liveDeltaCounterpart} numberOfLines={1}>
                  {effectiveMode === 'main'
                    ? `· Total → ${formatCurrency(nextTotal, wallet.currency, privacyMode)}`
                    : `· Main → ${formatCurrency(nextMain, wallet.currency, privacyMode)}`}
                </Text>
              ) : null}
            </View>
          );
        }}
        renderFooterAccessory={
          onReconcileWalletBalance
            ? (num, isValid) => {
                const effectiveMode: 'main' | 'total' = allocatedSum > 0.005 ? adjustMode : 'total';
                const eps = wallet.currency === 'USD' ? 0.0001 : 0;
                const nextMain =
                  effectiveMode === 'main'
                    ? roundCurrencyAmount(num, wallet.currency)
                    : roundCurrencyAmount(num - allocatedSum, wallet.currency);
                const nextTotal =
                  effectiveMode === 'main'
                    ? roundCurrencyAmount(allocatedSum + nextMain, wallet.currency)
                    : roundCurrencyAmount(num, wallet.currency);
                const delta = roundCurrencyAmount(nextTotal - wallet.balance, wallet.currency);
                const hasDelta = isValid && Math.abs(delta) > eps;
                const deltaStr = privacyMode
                  ? '••••••'
                  : delta > 0
                    ? `+${formatCurrency(delta, wallet.currency)}`
                    : `-${formatCurrency(Math.abs(delta), wallet.currency)}`;

                return (
                  <Pressable
                    style={({ pressed }) => [
                      styles.adjustToggleCard,
                      pressed && styles.adjustToggleCardPressed,
                    ]}
                    onPress={() => {
                      AppHaptics.selection();
                      setLogAdjustAsTx((prev) => !prev);
                    }}
                    accessibilityRole="switch"
                    accessibilityLabel="Log difference as transaction"
                    accessibilityState={{ checked: logAdjustAsTx }}
                  >
                    <View style={styles.adjustToggleTextCol}>
                      <Text style={styles.adjustToggleTitle}>Log difference as transaction</Text>
                      <Text style={styles.adjustToggleSub} numberOfLines={1}>
                        {logAdjustAsTx
                          ? hasDelta
                            ? `Records ${deltaStr} as ${delta > 0 ? 'income' : 'expense'}`
                            : 'Records the difference in Tracker'
                          : 'Off — updates balance only'}
                      </Text>
                    </View>
                    <Switch
                      value={logAdjustAsTx}
                      onValueChange={(nextVal) => {
                        AppHaptics.selection();
                        setLogAdjustAsTx(nextVal);
                      }}
                      trackColor={{ false: Palette.surfaceCreamStrong, true: Palette.primary }}
                      thumbColor={Palette.white}
                      ios_backgroundColor={Palette.surfaceCreamStrong}
                    />
                  </Pressable>
                );
              }
            : undefined
        }
        confirmLabel="Update Balance"
        currency={wallet.currency}
        allowZero
        onConfirm={async (_str, num) => {
          const effectiveMode: 'main' | 'total' = allocatedSum > 0.005 ? adjustMode : 'total';
          const eps = wallet.currency === 'USD' ? 0.0001 : 0;
          if (effectiveMode === 'total' && allocatedSum > 0.005 && num < allocatedSum - eps) {
            return;
          }

          const nextMain =
            effectiveMode === 'main'
              ? roundCurrencyAmount(num, wallet.currency)
              : roundCurrencyAmount(num - allocatedSum, wallet.currency);
          const nextTotal =
            effectiveMode === 'main'
              ? roundCurrencyAmount(allocatedSum + nextMain, wallet.currency)
              : roundCurrencyAmount(num, wallet.currency);
          const delta = roundCurrencyAmount(nextTotal - wallet.balance, wallet.currency);
          if (Math.abs(delta) <= eps) {
            return;
          }

          if (onReconcileWalletBalance) {
            await onReconcileWalletBalance(wallet.id, num, effectiveMode, {
              logTransaction: logAdjustAsTx,
            });
          } else {
            await onAdjustWalletBalance(wallet.id, nextTotal);
          }
        }}
        onClose={() => setShowAdjustAmountModal(false)}
      />

      {/* Pocket Direct Balance Adjustment Modal (stays mounted so close animation completes smoothly) */}
      <AmountInputModal
        visible={!!adjustingPocket}
        title={lastAdjustingPocket ? `Adjust ${lastAdjustingPocket.name}` : 'Adjust Pocket'}
        subtitle={
          lastAdjustingPocket
            ? `${walletDisplayName} · Current ${formatCurrency(lastAdjustingPocket.balance, wallet.currency, privacyMode)}`
            : 'Set actual pocket balance'
        }
        initialAmount={
          lastAdjustingPocket
            ? formatCurrencyNumberForInput(lastAdjustingPocket.balance, wallet.currency)
            : ''
        }
        privacyMode={privacyMode}
        currency={wallet.currency}
        allowZero
        validateAmount={(num) => {
          if (!lastAdjustingPocket) return { blocked: true };
          const eps = wallet.currency === 'USD' ? 0.0001 : 0;
          const delta = roundCurrencyAmount(num - lastAdjustingPocket.balance, wallet.currency);
          if (Math.abs(delta) <= eps) return { blocked: true };
          return null;
        }}
        renderLiveMeta={(num) => {
          if (!lastAdjustingPocket) return null;
          const eps = wallet.currency === 'USD' ? 0.0001 : 0;
          const delta = roundCurrencyAmount(num - lastAdjustingPocket.balance, wallet.currency);
          if (Math.abs(delta) <= eps) {
            return <Text style={styles.liveDeltaMuted}>No change</Text>;
          }
          const deltaStr = privacyMode
            ? '••••••'
            : delta > 0
              ? `+${formatCurrency(delta, wallet.currency)}`
              : `-${formatCurrency(Math.abs(delta), wallet.currency)}`;
          return (
            <View style={styles.liveDeltaRow}>
              <Text
                style={[
                  styles.liveDeltaValue,
                  !privacyMode && (delta > 0 ? styles.liveDeltaPositive : styles.liveDeltaNegative),
                ]}
                numberOfLines={1}
              >
                {deltaStr}
              </Text>
              <Text style={styles.liveDeltaCounterpart} numberOfLines={1}>
                · Account total updates automatically
              </Text>
            </View>
          );
        }}
        confirmLabel="Update Pocket"
        onConfirm={async (_str, num) => {
          const targetPocket = adjustingPocket;
          if (!targetPocket || !onDirectAdjustPocketBalance) return;
          const eps = wallet.currency === 'USD' ? 0.0001 : 0;
          const delta = roundCurrencyAmount(num - targetPocket.balance, wallet.currency);
          if (Math.abs(delta) <= eps) return;
          await onDirectAdjustPocketBalance(targetPocket.id, num);
        }}
        onClose={() => setAdjustingPocket(null)}
      />

      {/* Pocket Target Goal Input Modal */}
      <AmountInputModal
        visible={showPocketTargetModal}
        title="Target Goal"
        subtitle="Set savings goal (enter 0 to remove target)"
        initialAmount={pocketEditTarget}
        privacyMode={privacyMode}
        currency={wallet.currency}
        allowZero
        onConfirm={(_str, num) => {
          setPocketEditTarget(
            num > 0 ? formatCurrencyNumberForInput(num, wallet.currency) : ''
          );
          setShowPocketTargetModal(false);
        }}
        onClose={() => setShowPocketTargetModal(false)}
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
  fullPageCanvas: {
    backgroundColor: Palette.canvas,
    paddingTop: 0,
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 8,
  },
  topNavRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.white,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  navCircleBtnActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },

  /* ── 1. Balance-First Neobank Header ────────────────────────────────── */
  heroHeader: {
    paddingTop: 4,
    paddingBottom: 6,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  miniCardSwatch: {
    width: 68,
    height: 44,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    flexShrink: 0,
  },
  miniCardLogoWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCardSheen: {
    position: 'absolute',
    top: -8,
    right: -10,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  identityTextCol: {
    flex: 1,
    minWidth: 0,
  },
  identityTitle: {
    ...Typography.editorialTitle,
    fontSize: 19,
    lineHeight: 24,
    color: Palette.ink,
  },
  identitySubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  identitySubtitle: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 17,
    color: Palette.muted,
    flexShrink: 1,
  },
  copyAccountBtn: {
    width: 24,
    height: 24,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  copyAccountBtnDone: {
    backgroundColor: Palette.tintIncome,
  },
  heroBalanceAmount: {
    ...Typography.display,
    fontSize: 32,
    lineHeight: 39,
    fontWeight: '700',
    color: Palette.ink,
    marginTop: 16,
    includeFontPadding: false,
  },
  balanceSplitBlock: {
    marginTop: 14,
  },
  allocationTrack: {
    marginBottom: 12,
  },
  splitRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  splitCol: {
    flex: 1,
    minWidth: 0,
  },
  splitDivider: {
    width: StyleSheet.hairlineWidth,
    height: 28,
    backgroundColor: Palette.hairline,
    marginHorizontal: 14,
  },
  splitLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginBottom: 3,
  },
  splitValue: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },

  /* ── 2. Modern 4-Circle Quick Actions ───────────────────────────────── */
  quickActionBar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 24,
    paddingHorizontal: 4,
  },
  quickActionCol: {
    flex: 1,
  },
  quickActionInner: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  quickCirclePrimary: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickCircleNeutral: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },

  /* ── 3. Section Headers & Open Editorial Rows ───────────────────────── */
  sectionBlock: {
    marginBottom: 22,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 8,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
  },
  headerLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  headerActionLink: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  activityCountHint: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },
  emptyEditorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginHorizontal: -8,
    borderRadius: 14,
    minHeight: 66,
  },
  editorialIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    flexShrink: 0,
  },
  editorialTextCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 10,
  },
  editorialTitle: {
    ...Typography.subheading,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
  },
  editorialSub: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 2,
  },
  rowChevron: {
    marginLeft: 6,
    flexShrink: 0,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 54,
  },

  /* ── 4. Pockets Open Editorial Rows + Tap-to-Reveal Bar ─────────────── */
  pocketEditorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 8,
    marginHorizontal: -8,
    borderRadius: 14,
    minHeight: 68,
  },
  pocketEditorialRowPressed: {
    backgroundColor: 'rgba(20, 20, 19, 0.045)',
  },
  pocketTextCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
  },
  pocketRowProgress: {
    marginTop: 7,
  },
  pocketRightCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 0,
    maxWidth: '46%',
  },
  pocketBalanceText: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: Palette.ink,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
  },
  pocketRevealWrap: {
    paddingTop: 2,
    paddingBottom: 12,
  },
  pocketRevealActionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 54,
    paddingVertical: 4,
    paddingHorizontal: 4,
    backgroundColor: Palette.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  pocketInlineAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 8,
  },
  pocketInlineActionPressed: {
    backgroundColor: 'rgba(20, 20, 19, 0.045)',
  },
  pocketInlineActionText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },
  pocketInlineSep: {
    width: StyleSheet.hairlineWidth,
    height: 16,
    backgroundColor: Palette.hairline,
  },

  /* ── 5. Activity Unified Ledger ─────────────────────────────────────── */
  ledgerListWrap: {
    marginHorizontal: -4,
  },
  expandListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 14,
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  expandListText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },

  /* ── 6. Inline Forms (Edit Account & Edit Pocket) ───────────────────── */
  editCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    padding: 16,
    marginTop: 14,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  editCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  editCardTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
  },
  editInput: {
    backgroundColor: Palette.canvas,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...Typography.body,
    fontSize: 14.5,
    color: Palette.ink,
    borderWidth: 1,
    borderColor: Palette.hairline,
    marginBottom: 10,
  },
  editDropdownTrigger: {
    backgroundColor: Palette.canvas,
  },
  pocketEditInput: {
    backgroundColor: Palette.white,
  },
  pocketTargetPickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  pocketTargetPickerBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
    gap: 8,
  },
  pocketTargetPrefixInline: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.muted,
  },
  pocketTargetValue: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
  },
  pocketTargetPlaceholder: {
    color: Palette.mutedSoft,
    fontWeight: '400',
  },
  pocketTargetClearBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelEditBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: Palette.surfaceSoft,
  },
  cancelEditBtnText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  saveEditBtn: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: Palette.primary,
  },
  saveEditBtnText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.white,
  },
  deleteAccountInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  deleteAccountTextCol: {
    flex: 1,
    minWidth: 0,
  },
  deleteAccountTitle: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.error,
  },
  deleteAccountSub: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  requiredStar: {
    color: Palette.primary,
    fontWeight: '700',
  },
  editFieldLabel: {
    ...Typography.label,
    fontSize: 10.5,
    color: Palette.muted,
    marginBottom: 6,
    marginTop: 2,
  },
  pocketEditPanel: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
    // Containment guard: the icon chips row + grid are bounded viewports, so nothing
    // inside this panel may paint outside its border.
    overflow: 'hidden',
  },
  pocketIconFilterScroll: {
    marginBottom: 8,
  },
  pocketIconFilterContent: {
    gap: 6,
    paddingRight: 4,
  },
  pocketIconFilterChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  pocketIconFilterChipActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  pocketIconFilterChipText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
  },
  pocketIconFilterChipTextActive: {
    color: Palette.white,
  },
  pocketIconScrollBox: {
    height: 162,
    backgroundColor: Palette.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 8,
    // Fixed-height viewport: clip, and let the inner ScrollView reveal the remaining rows
    overflow: 'hidden',
  },
  pocketIconScrollView: {
    flex: 1,
  },
  pocketIconGridContent: {
    gap: 8,
    paddingBottom: 2,
  },
  pocketIconRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  pocketIconOptionBtn: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pocketIconOptionBtnSelected: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  pocketIconPlaceholder: {
    width: 42,
    height: 42,
  },
  adjustModeWrap: {
    marginBottom: 8,
  },
  adjustModeRow: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 3,
  },
  adjustModeBtn: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adjustModeBtnActive: {
    backgroundColor: Palette.white,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Palette.hairline,
  },
  adjustModeText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.muted,
  },
  adjustModeTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  adjustModeHint: {
    ...Typography.caption,
    fontSize: 11.5,
    lineHeight: 16,
    color: Palette.muted,
    marginTop: 6,
    textAlign: 'center',
  },
  liveDeltaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'nowrap',
    gap: 5,
    maxWidth: '100%',
  },
  liveDeltaValue: {
    ...Typography.mono,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  liveDeltaPositive: {
    color: Palette.accentTeal,
  },
  liveDeltaNegative: {
    color: Palette.error,
  },
  liveDeltaCounterpart: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    flexShrink: 1,
  },
  liveDeltaMuted: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },
  adjustToggleCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Palette.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  adjustToggleCardPressed: {
    backgroundColor: Palette.surfaceSoft,
  },
  adjustToggleTextCol: {
    flex: 1,
    marginRight: 12,
  },
  adjustToggleTitle: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    lineHeight: 18,
  },
  adjustToggleSub: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
});
