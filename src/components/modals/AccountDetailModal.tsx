import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  useWindowDimensions,
  Platform,
} from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Rect } from 'react-native-svg';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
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
import { Wallet, Pocket, Transaction, AccountType, CategoryIconContext } from '../../types';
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
import {
  triggerSmoothLayout,
  ScalePressable,
  AnimatedProgressBar,
  StaggeredReveal,
  AnimatedDisclosure,
} from '../MotionPrimitives';
import { POCKET_ICON_CATEGORIES } from './NewPocketModal';
import { TransactionItemRow } from '../TransactionItemRow';
import { BottomSheetModal } from '../BottomSheetModal';
import { AmountInputModal } from './AmountInputModal';
import { CustomAlertModal } from '../CustomAlertModal';
import { WalletCardVisual, CARD_ASPECT_RATIO } from '../WalletCardVisual';
import { CardSkinPickerStrip } from '../CardSkinPickerStrip';
import { resolveCardSkin } from '../../constants/cardSkins';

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
  onDeleteWallet: (w: Wallet) => void;
  getCategoryIconName: (
    category: string,
    type?: Transaction['type'],
    context?: CategoryIconContext
  ) => string;
  getPocketName: (pocketId?: string) => string;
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
  getPocketName: (pocketId?: string) => string;
  onSelectTransaction: (tx: Transaction) => void;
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
    getPocketName,
    onSelectTransaction,
    onLoadMore,
    onCollapse,
  }) => {
    const displayed = transactions.slice(0, visibleCount);
    const remaining = Math.max(0, transactions.length - displayed.length);
    const nextBatchSize = Math.min(30, remaining);

    return (
      <>
        <View style={[styles.sectionHeaderRow, { marginTop: 18 }]}>
          <View style={styles.sectionTitleCluster}>
            <Text style={styles.sectionTitle}>Activity</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{transactions.length}</Text>
            </View>
          </View>
          {transactions.length > 10 ? (
            <Text style={styles.activityCountHint}>
              {remaining === 0
                ? `All ${transactions.length}`
                : `Showing ${displayed.length} of ${transactions.length}`}
            </Text>
          ) : null}
        </View>

        {transactions.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={[styles.emptyIconCircle, { backgroundColor: Palette.surfaceSoft }]}>
              <CreditCard size={20} color={Palette.muted} />
            </View>
            <Text style={styles.emptyTitle}>No Activity Yet</Text>
            <Text style={styles.emptyDesc} textBreakStrategy="simple">
              {`Transactions linked to ${walletDisplayName} will appear here.`}
            </Text>
          </View>
        ) : (
          <>
            {displayed.map((tx) => (
              <TransactionItemRow
                key={tx.id}
                transaction={tx}
                categoryIcon={getCategoryIconName(tx.category, tx.type, {
                  merchantName: tx.merchantName,
                  notes: tx.notes,
                })}
                walletName={walletDisplayName}
                pocketName={getPocketName(tx.pocketId)}
                privacyMode={privacyMode}
                onPress={onSelectTransaction}
              />
            ))}
            {remaining > 0 ? (
              <ScalePressable
                contentStyle={styles.showAllActivityBtn}
                scaleTo={0.97}
                onPress={onLoadMore}
                accessibilityRole="button"
                accessibilityLabel={`Load ${nextBatchSize} more transactions`}
              >
                <Text style={styles.showAllActivityBtnText}>
                  {`Load ${nextBatchSize} More (${remaining} left)`}
                </Text>
                <ChevronDown size={15} color={Palette.primary} />
              </ScalePressable>
            ) : null}
            {transactions.length > 10 && displayed.length > 10 ? (
              <ScalePressable
                contentStyle={[styles.showAllActivityBtn, remaining > 0 && { marginTop: 8 }]}
                scaleTo={0.97}
                onPress={onCollapse}
                accessibilityRole="button"
                accessibilityLabel="Show latest 10 transactions"
              >
                <Text style={styles.showAllActivityBtnText}>Show Latest 10</Text>
                <ChevronUp size={15} color={Palette.primary} />
              </ScalePressable>
            ) : null}
          </>
        )}
      </>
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
  onRenamePocket,
  onOpenAddPocket,
  onAdjustPocket,
  onDirectAdjustPocketBalance,
  onDeletePocket,
  onSelectTransaction,
  onDeleteWallet,
  getCategoryIconName,
  getPocketName,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const heroCardWidth = Math.max(240, Math.round(windowWidth - 40));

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
  const [adjustingPocket, setAdjustingPocket] = useState<Pocket | null>(null);
  const lastAdjustingPocket = useLastDefined(adjustingPocket);
  const [editingPocketId, setEditingPocketId] = useState<string | null>(null);
  const [pocketEditName, setPocketEditName] = useState<string>('');
  const [pocketEditIcon, setPocketEditIcon] = useState<string>('Briefcase');
  const [pocketEditTarget, setPocketEditTarget] = useState<string>('');
  const [showPocketTargetModal, setShowPocketTargetModal] = useState<boolean>(false);
  const [pocketIconGroupKey, setPocketIconGroupKey] = useState<string>('all');
  // Measured width of the icon viewport so the 6-column grid always fits narrow phones
  const [pocketIconBoxWidth, setPocketIconBoxWidth] = useState<number>(0);
  const [visibleActivityCount, setVisibleActivityCount] = useState<number>(10);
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
      setEditingPocketId(null);
      setAdjustingPocket(null);
      setShowAdjustAmountModal(false);
      setAdjustMode('main');
      setShowPocketTargetModal(false);
      setVisibleActivityCount(10);
    }
  });

  useEffect(() => {
    savingRenameRef.current = false;
  }, [propWallet?.id, propWalletOpen]);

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
  const ambientTintColor = activeSkin.gradient[0] || wallet.color || Palette.primary;
  const heroCardHeight = Math.round(heroCardWidth / CARD_ASPECT_RATIO);
  const topWashHeight = Math.round(heroCardHeight * 0.92) + insets.top + 48;
  const isModalOpen = Boolean(propWallet);

  return (
    <BottomSheetModal
      visible={isModalOpen}
      onClose={onClose}
      fullPage={true}
      presentation="push"
      sheetStyle={styles.fullPageCanvas}
    >
      {/* Hybrid Adaptive Wash: Tinted softly from active card skin, fading into neutral REKA Canvas */}
      <View pointerEvents="none" style={[styles.topWashWrap, { height: topWashHeight }]}>
        <Svg width="100%" height="100%" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="accountDetailTopWash" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={ambientTintColor} stopOpacity="0.22" />
              <Stop offset="0.55" stopColor={ambientTintColor} stopOpacity="0.08" />
              <Stop offset="1" stopColor={Palette.canvas} stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#accountDetailTopWash)" />
        </Svg>
      </View>

      {/* Floating Top Navigation Bar */}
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
          <View style={styles.currencyBadgePill}>
            <Text style={styles.currencyBadgeText}>{wallet.currency}</Text>
          </View>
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
        {/* 1. Hybrid Hero: Authentic Card Visual + Neutral Main/Allocated Summary Strip */}
        <StaggeredReveal visible={isModalOpen} index={0}>
          <View style={styles.heroDeckWrap}>
            <View style={styles.heroCardFrame}>
              <WalletCardVisual
                wallet={previewWallet}
                width={heroCardWidth}
                privacyMode={privacyMode}
              />
            </View>

            <View style={styles.allocationSummaryCard}>
              <AnimatedProgressBar
                percentage={privacyMode ? 0 : allocatedPct}
                fillColor={Palette.accentTeal}
                trackColor={Palette.surfaceSoft}
                height={6}
                borderRadius={3}
                style={styles.allocationTrack}
              />

              <View style={styles.splitRow}>
                <View style={styles.splitCol}>
                  <View style={styles.splitLabelRow}>
                    <View style={[styles.splitDot, { backgroundColor: Palette.ink }]} />
                    <Text style={styles.splitLabel}>Main Balance</Text>
                  </View>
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

                <View style={[styles.splitCol, { alignItems: 'flex-end' }]}>
                  <View style={styles.splitLabelRow}>
                    <View style={[styles.splitDot, { backgroundColor: Palette.accentTeal }]} />
                    <Text style={styles.splitLabel}>
                      {`Allocated (${currentPockets.length})`}
                    </Text>
                  </View>
                  <Text
                    style={[styles.splitValue, { color: '#1F7A54' }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {formatCurrency(allocatedSum, wallet.currency, privacyMode)}
                  </Text>
                </View>
              </View>
            </View>
          </View>
        </StaggeredReveal>

        {/* 2. Collapsible Inline Edit Account Form */}
        {isRenaming && (
          <AnimatedDisclosure>
            <View style={styles.editCard}>
            <View style={styles.editCardHeaderRow}>
              <View style={styles.editCardTitleCluster}>
                <View style={styles.editCardIconTile}>
                  <Edit3 size={14} color={Palette.primary} />
                </View>
                <Text style={styles.editCardTitle}>Edit Account Details</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  Keyboard.dismiss();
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
            <View style={styles.typeGrid2Col}>
              {(
                [
                  { key: 'Bank' as const, label: 'Bank', Icon: Building2 },
                  { key: 'E-Wallet' as const, label: 'E-Wallet', Icon: Smartphone },
                  { key: 'Cash' as const, label: 'Cash', Icon: Banknote },
                  { key: 'Investment' as const, label: 'Investment', Icon: TrendingUp },
                  { key: 'Credit Card' as const, label: 'Credit Card', Icon: CreditCard },
                  { key: 'E-Money' as const, label: 'E-Money', Icon: ContactlessCardIcon },
                ] as const
              ).map(({ key, label, Icon }) => {
                const isSelected = editType.toLowerCase() === key.toLowerCase();
                return (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.typeOptionCard,
                      isSelected && styles.typeOptionCardSelected,
                    ]}
                    onPress={() => {
                      AppHaptics.selection();
                      setEditType(key);
                    }}
                    activeOpacity={0.8}
                  >
                    <View
                      style={[
                        styles.typeOptionIconBox,
                        {
                          backgroundColor: isSelected
                            ? Palette.primary
                            : Palette.surfaceSoft,
                        },
                      ]}
                    >
                      <Icon
                        size={15}
                        color={isSelected ? Palette.white : Palette.primary}
                      />
                    </View>
                    <Text
                      style={[
                        styles.typeOptionLabel,
                        isSelected && styles.typeOptionLabelSelected,
                      ]}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.editActionRow}>
              <TouchableOpacity
                style={styles.cancelEditBtn}
                onPress={() => {
                  Keyboard.dismiss();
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
            </View>
          </AnimatedDisclosure>
        )}

        {/* 3. Balanced Quick Actions Dock */}
        <StaggeredReveal visible={isModalOpen} index={1}>
          <View style={styles.quickActionDock}>
            <ScalePressable
              style={styles.quickActionWrap}
              contentStyle={styles.quickActionTile}
              scaleTo={0.94}
              onPress={() => onOpenAddPocket(wallet)}
              accessibilityRole="button"
              accessibilityLabel={`Add pocket in ${walletDisplayName}`}
            >
              <View style={[styles.quickActionIconCircle, { backgroundColor: Palette.tintExpense }]}>
                <Plus size={18} color={Palette.primary} strokeWidth={2.2} />
              </View>
              <Text style={styles.quickActionLabel} numberOfLines={1}>
                New Pocket
              </Text>
            </ScalePressable>

            <ScalePressable
              style={styles.quickActionWrap}
              contentStyle={styles.quickActionTile}
              scaleTo={0.94}
              onPress={() => {
                AppHaptics.light();
                setIsRenaming(false);
                setAdjustMode(allocatedSum > 0.005 ? 'main' : 'total');
                setShowAdjustAmountModal(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Adjust account balance"
            >
              <View style={[styles.quickActionIconCircle, { backgroundColor: Palette.surfaceSoft }]}>
                <SlidersHorizontal size={17} color={Palette.ink} strokeWidth={2} />
              </View>
              <Text style={styles.quickActionLabel} numberOfLines={1}>
                Adjust Balance
              </Text>
            </ScalePressable>

            {onImportStatement ? (
              <ScalePressable
                style={styles.quickActionWrap}
                contentStyle={styles.quickActionTile}
                scaleTo={0.94}
                onPress={() => {
                  AppHaptics.light();
                  setIsRenaming(false);
                  onImportStatement(wallet);
                }}
                accessibilityRole="button"
                accessibilityLabel="Import e-Statement"
              >
                <View style={[styles.quickActionIconCircle, { backgroundColor: Palette.tintIncome }]}>
                  <FileText size={17} color="#1F7A54" strokeWidth={2} />
                </View>
                <Text style={styles.quickActionLabel} numberOfLines={1}>
                  e-Statement
                </Text>
              </ScalePressable>
            ) : null}
          </View>
        </StaggeredReveal>

        {/* 4. Pockets Section */}
        <StaggeredReveal visible={isModalOpen} index={2}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionTitleCluster}>
              <Text style={styles.sectionTitle}>Pockets</Text>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{currentPockets.length}</Text>
              </View>
            </View>
          </View>

          {currentPockets.length === 0 ? (
            <ScalePressable
              contentStyle={styles.emptyCard}
              scaleTo={0.98}
              onPress={() => onOpenAddPocket(wallet)}
            >
              <View style={styles.emptyIconCircle}>
                <Layers size={20} color={Palette.primary} />
              </View>
              <Text style={styles.emptyTitle}>No Pockets Yet</Text>
              <Text style={styles.emptyDesc} textBreakStrategy="simple">
                {`Set aside funds inside ${walletDisplayName} for goals, bills, or savings.`}
              </Text>
            </ScalePressable>
          ) : (
            currentPockets.map((p) => {
              const isEditingThisPocket = editingPocketId === p.id;
              const hasGoal = Boolean(p.targetAmount && p.targetAmount > 0);
              const goalPct = hasGoal
                ? Math.min(Math.round((p.balance / (p.targetAmount || 1)) * 100), 100)
                : 0;
              const goalWidth = hasGoal
                ? Math.min(Math.max((p.balance / (p.targetAmount || 1)) * 100, 0), 100)
                : 0;
              const goalReached = hasGoal && p.balance >= (p.targetAmount || 0);

              return (
                <View
                  key={p.id}
                  style={[styles.pocketCard, isEditingThisPocket && styles.pocketCardEditing]}
                >
                  {/* Pocket Header: Icon + Name/Status (Left) | Balance (Right) */}
                  <View style={styles.pocketHeaderRow}>
                    <View style={styles.pocketIdentityLeft}>
                      <View
                        style={[
                          styles.pocketIconBox,
                          { backgroundColor: p.color || Palette.primary },
                        ]}
                      >
                        <CategoryIcon
                          name={isEditingThisPocket ? pocketEditIcon : p.icon}
                          size={18}
                          color={Palette.white}
                        />
                      </View>
                      <View style={styles.pocketNameCol}>
                        <Text style={styles.pocketTitle} numberOfLines={1}>
                          {isEditingThisPocket ? pocketEditName || p.name : p.name}
                        </Text>
                        <Text style={styles.pocketSubMeta} numberOfLines={1}>
                          {hasGoal
                            ? privacyMode
                              ? 'Target goal set'
                              : goalReached
                                ? 'Goal reached'
                                : `${goalPct}% of target`
                            : 'Allocated pocket'}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.pocketBalanceRight}>
                      <Text
                        style={styles.pocketBalanceText}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                      >
                        {formatCurrency(p.balance, wallet.currency, privacyMode)}
                      </Text>
                    </View>
                  </View>

                  {/* Animated Target Progress Bar (when goal is set) */}
                  {hasGoal && p.targetAmount ? (
                    <View style={styles.pocketGoalWrap}>
                      <AnimatedProgressBar
                        percentage={privacyMode ? 0 : goalWidth}
                        fillColor={goalReached ? Palette.success : p.color || Palette.primary}
                        trackColor={Palette.surfaceSoft}
                        height={6}
                        borderRadius={3}
                        style={styles.pocketGoalTrack}
                      />
                      <View style={styles.pocketGoalFooter}>
                        <Text style={styles.pocketGoalTargetVal}>
                          Target {formatCurrency(p.targetAmount, wallet.currency, privacyMode)}
                        </Text>
                        <Text
                          style={[
                            styles.pocketGoalRemaining,
                            goalReached && { color: '#1F7A54' },
                          ]}
                        >
                          {goalReached
                            ? 'Completed'
                            : `${formatCurrency(Math.max(p.targetAmount - p.balance, 0), wallet.currency, privacyMode)} left`}
                        </Text>
                      </View>
                    </View>
                  ) : null}

                  {/* Inline Pocket Editor OR Clean Action Footer */}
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
                        <View style={styles.pocketTargetPrefixTag}>
                          <Text style={styles.pocketTargetPrefixText}>
                            {wallet.currency === 'IDR' ? 'Rp' : '$'}
                          </Text>
                        </View>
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
                              Array.from({ length: 6 - row.length }).map((_, idx) => (
                                <View
                                  key={`p-icon-placeholder-${idx}`}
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
                    <View style={styles.pocketFooterBar}>
                      <ScalePressable
                        style={styles.pocketActionWrap}
                        contentStyle={[styles.pocketActionBtn, styles.pocketMoveBtn]}
                        scaleTo={0.95}
                        onPress={() => onAdjustPocket(p, wallet)}
                        accessibilityRole="button"
                        accessibilityLabel="Move funds between pocket and account"
                      >
                        <ArrowUpDown size={13} color={Palette.primary} style={{ marginRight: 5 }} />
                        <Text style={styles.pocketMoveBtnText} numberOfLines={1}>
                          Move Funds
                        </Text>
                      </ScalePressable>

                      <ScalePressable
                        style={styles.pocketActionWrap}
                        contentStyle={styles.pocketActionBtn}
                        scaleTo={0.95}
                        onPress={() => {
                          AppHaptics.light();
                          setAdjustingPocket(p);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel="Directly adjust pocket balance"
                      >
                        <SlidersHorizontal size={13} color={Palette.ink} style={{ marginRight: 5 }} />
                        <Text style={styles.pocketActionBtnText} numberOfLines={1}>
                          Adjust
                        </Text>
                      </ScalePressable>

                      <ScalePressable
                        contentStyle={styles.pocketIconActionBtn}
                        scaleTo={0.9}
                        onPress={() => {
                          AppHaptics.light();
                          triggerSmoothLayout();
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
                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                      >
                        <Edit3 size={14} color={Palette.muted} />
                      </ScalePressable>

                      <ScalePressable
                        contentStyle={[styles.pocketIconActionBtn, styles.pocketDeleteIconBtn]}
                        scaleTo={0.9}
                        onPress={() => onDeletePocket(p)}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete pocket ${p.name}`}
                        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                      >
                        <Trash2 size={14} color={Palette.error} />
                      </ScalePressable>
                    </View>
                  )}
                </View>
              );
            })
          )}
        </StaggeredReveal>

        {/* 5. Account Activity / Transactions (memoized + progressively paginated) */}
        <StaggeredReveal visible={isModalOpen} index={3}>
          <AccountActivityList
            transactions={currentTransactions}
            visibleCount={visibleActivityCount}
            walletDisplayName={walletDisplayName}
            privacyMode={privacyMode}
            getCategoryIconName={getCategoryIconName}
            getPocketName={getPocketName}
            onSelectTransaction={onSelectTransaction}
            onLoadMore={handleLoadMoreActivity}
            onCollapse={handleCollapseActivity}
          />
        </StaggeredReveal>

        {/* 6. Refined Danger Zone (consistent with SettingsModal) */}
        <StaggeredReveal visible={isModalOpen} index={4}>
          <Text style={styles.dangerGroupLabel}>Danger Zone</Text>
          <View style={styles.dangerCard}>
            <ScalePressable
              contentStyle={styles.dangerRow}
              scaleTo={0.985}
              onPress={() => onDeleteWallet(wallet)}
              accessibilityRole="button"
              accessibilityLabel={`Delete account ${walletDisplayName}`}
            >
              <View style={styles.dangerIconTile}>
                <Trash2 size={16} color={Palette.error} />
              </View>
              <View style={styles.dangerTextCol}>
                <Text style={styles.dangerRowTitle}>Delete Account</Text>
                <Text style={styles.dangerRowSubtitle}>
                  Remove account & preserve archived history
                </Text>
              </View>
              <ChevronRight size={16} color={Palette.error} />
            </ScalePressable>
          </View>
        </StaggeredReveal>
      </KeyboardSafeContainer>

      <AmountInputModal
        visible={showAdjustAmountModal}
        title={
          allocatedSum > 0.005
            ? adjustMode === 'main'
              ? 'Adjust Main Balance'
              : 'Adjust Total Balance'
            : 'Adjust Account Balance'
        }
        subtitle={
          allocatedSum > 0.005
            ? adjustMode === 'main'
              ? `Unallocated free balance for ${walletDisplayName}`
              : `Total balance including pockets for ${walletDisplayName}`
            : `Reconcile actual balance for ${walletDisplayName}`
        }
        resetKey={allocatedSum > 0.005 ? adjustMode : 'total'}
        initialAmount={
          allocatedSum > 0.005 && adjustMode === 'main'
            ? formatCurrencyNumberForInput(Math.max(0, rawMainBal), wallet.currency)
            : formatCurrencyNumberForInput(wallet.balance, wallet.currency)
        }
        headerAccessory={
          allocatedSum > 0.005 ? (
            <View style={styles.adjustModeWrap}>
              <View style={styles.adjustModeRow}>
                {(
                  [
                    { key: 'main' as const, label: 'Main (Unallocated)' },
                    { key: 'total' as const, label: 'Total Account' },
                  ] as const
                ).map((opt) => {
                  const active = adjustMode === opt.key;
                  return (
                    <TouchableOpacity
                      key={opt.key}
                      style={[styles.adjustModeBtn, active && styles.adjustModeBtnActive]}
                      onPress={() => {
                        if (adjustMode === opt.key) return;
                        AppHaptics.selection();
                        setAdjustMode(opt.key);
                      }}
                      activeOpacity={0.78}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[styles.adjustModeText, active && styles.adjustModeTextActive]}
                        numberOfLines={1}
                      >
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <Text style={styles.adjustModeHint} numberOfLines={2}>
                {adjustMode === 'main'
                  ? `Pockets stay ${formatCurrency(allocatedSum, wallet.currency, privacyMode)}. Enter actual bank main balance.`
                  : `Includes ${formatCurrency(allocatedSum, wallet.currency, privacyMode)} allocated in pockets.`}
              </Text>
            </View>
          ) : undefined
        }
        currency={wallet.currency}
        allowZero
        onConfirm={async (_str, num) => {
          const effectiveMode: 'main' | 'total' = allocatedSum > 0.005 ? adjustMode : 'total';
          setShowAdjustAmountModal(false);
          const eps = wallet.currency === 'USD' ? 0.0001 : 0;
          if (
            effectiveMode === 'total' &&
            allocatedSum > 0.005 &&
            num < allocatedSum - eps
          ) {
            showAlert(
              'Balance Below Allocated Pockets',
              `${formatCurrency(allocatedSum, wallet.currency, privacyMode)} is allocated inside pockets in "${walletDisplayName}". Release funds from pockets first before setting the account balance below ${formatCurrency(allocatedSum, wallet.currency, privacyMode)}.`,
              undefined,
              'warning'
            );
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
            showAlert(
              'No Change',
              `${walletDisplayName} ${effectiveMode === 'main' && allocatedSum > 0.005 ? 'main balance' : 'balance'} is already ${formatCurrency(effectiveMode === 'main' && allocatedSum > 0.005 ? nextMain : nextTotal, wallet.currency, privacyMode)}.`,
              undefined,
              'info'
            );
            return;
          }

          const deltaStr = privacyMode
            ? '••••••'
            : delta > 0
              ? `+${formatCurrency(delta, wallet.currency)}`
              : `-${formatCurrency(Math.abs(delta), wallet.currency)}`;

          const message =
            allocatedSum > 0.005
              ? effectiveMode === 'main'
                ? `Main Balance: ${formatCurrency(rawMainBal, wallet.currency, privacyMode)} → ${formatCurrency(nextMain, wallet.currency, privacyMode)} (${deltaStr})\nTotal Account: ${formatCurrency(wallet.balance, wallet.currency, privacyMode)} → ${formatCurrency(nextTotal, wallet.currency, privacyMode)}\n\nPockets stay ${formatCurrency(allocatedSum, wallet.currency, privacyMode)}.`
                : `Total Account: ${formatCurrency(wallet.balance, wallet.currency, privacyMode)} → ${formatCurrency(nextTotal, wallet.currency, privacyMode)} (${deltaStr})\nMain Balance: ${formatCurrency(rawMainBal, wallet.currency, privacyMode)} → ${formatCurrency(nextMain, wallet.currency, privacyMode)}\n\nPockets stay ${formatCurrency(allocatedSum, wallet.currency, privacyMode)}.`
              : `${walletDisplayName}: ${formatCurrency(wallet.balance, wallet.currency, privacyMode)} → ${formatCurrency(nextTotal, wallet.currency, privacyMode)} (${deltaStr})`;

          const runAdjust = async (logTransaction: boolean) => {
            if (onReconcileWalletBalance) {
              await onReconcileWalletBalance(wallet.id, num, effectiveMode, {
                logTransaction,
              });
            } else {
              await onAdjustWalletBalance(wallet.id, nextTotal);
            }
          };

          if (onReconcileWalletBalance) {
            showAlert(
              effectiveMode === 'main' && allocatedSum > 0.005
                ? 'Update Main Balance'
                : 'Update Balance',
              `${message}\n\nLog the difference as a${delta > 0 ? 'n income' : 'n expense'} transaction in History & Analytics?`,
              [
                {
                  text: delta > 0 ? 'Adjust & Log Income' : 'Adjust & Log Expense',
                  style: 'default',
                  onPress: async () => {
                    await runAdjust(true);
                  },
                },
                {
                  text: 'Adjust Only',
                  style: 'secondary',
                  onPress: async () => {
                    await runAdjust(false);
                  },
                },
                { text: 'Cancel', style: 'cancel' },
              ],
              'confirm'
            );
          } else {
            showAlert(
              'Update Balance',
              message,
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Update',
                  onPress: async () => {
                    await runAdjust(false);
                  },
                },
              ],
              'confirm'
            );
          }
        }}
        onClose={() => setShowAdjustAmountModal(false)}
      />

      {/* Pocket Direct Balance Adjustment Modal (stays mounted so close animation completes smoothly) */}
      <AmountInputModal
        visible={!!adjustingPocket}
        title={lastAdjustingPocket ? `Adjust ${lastAdjustingPocket.name}` : 'Adjust Pocket'}
        subtitle="Set real pocket balance (yield / fluctuation)"
        initialAmount={
          lastAdjustingPocket
            ? formatCurrencyNumberForInput(lastAdjustingPocket.balance, wallet.currency)
            : ''
        }
        currency={wallet.currency}
        allowZero
        onConfirm={async (_str, num) => {
          const targetPocket = adjustingPocket;
          setAdjustingPocket(null);
          if (!targetPocket || !onDirectAdjustPocketBalance) return;
          const delta = num - targetPocket.balance;
          const deltaStr = privacyMode
            ? '••••••'
            : delta > 0
            ? `+${formatCurrency(delta, wallet.currency)}`
            : delta < 0
            ? `-${formatCurrency(Math.abs(delta), wallet.currency)}`
            : '0';

          showAlert(
            'Adjust Pocket Balance',
            `Set "${targetPocket.name}" balance to ${formatCurrency(num, wallet.currency, privacyMode)}? (${deltaStr})\n\nTotal ${walletDisplayName} balance will automatically adjust by ${deltaStr} while keeping unallocated free balance intact.`,
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Update',
                onPress: async () => {
                  await onDirectAdjustPocketBalance(targetPocket.id, num);
                },
              },
            ],
            'confirm'
          );
        }}
        onClose={() => setAdjustingPocket(null)}
      />

      {/* Pocket Target Goal Input Modal */}
      <AmountInputModal
        visible={showPocketTargetModal}
        title="Target Goal"
        subtitle="Set savings goal (enter 0 to remove target)"
        initialAmount={pocketEditTarget}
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
  topWashWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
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
    shadowColor: '#141413',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  navCircleBtnActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  currencyBadgePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  currencyBadgeText: {
    ...Typography.code,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.muted,
    letterSpacing: 0.4,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },

  // 1. Hybrid Hero Card + Neutral Summary Strip
  heroDeckWrap: {
    marginBottom: 14,
  },
  heroCardFrame: {
    borderRadius: 16,
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.16,
        shadowRadius: 14,
      },
      android: {
        elevation: 6,
      },
    }),
  },
  allocationSummaryCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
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
  },
  splitDivider: {
    width: 1,
    height: 30,
    backgroundColor: Palette.hairlineSoft,
    marginHorizontal: 12,
  },
  splitLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 3,
  },
  splitDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  splitLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
  },
  splitValue: {
    ...Typography.mono,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.ink,
  },

  // 2. Quick Actions Dock
  quickActionDock: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 20,
  },
  quickActionWrap: {
    flex: 1,
  },
  quickActionTile: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.white,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: Palette.hairline,
    gap: 7,
  },
  quickActionIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickActionLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },

  // 3. Section Headers
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  sectionTitleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  countBadge: {
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 999,
  },
  countBadgeText: {
    ...Typography.code,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
  },
  activityCountHint: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
  },
  showAllActivityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 14,
    paddingVertical: 12,
    marginTop: 6,
    marginBottom: 4,
  },
  showAllActivityBtnText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
  },

  // Empty States
  emptyCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
    marginBottom: 10,
  },
  emptyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  emptyTitle: {
    ...Typography.subheading,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
  },
  emptyDesc: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 17,
  },

  // 4. Redesigned Pocket Cards
  pocketCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  pocketCardEditing: {
    borderColor: Palette.tintExpenseBorder,
  },
  pocketHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  pocketIdentityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  pocketIconBox: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 11,
    flexShrink: 0,
  },
  pocketNameCol: {
    flex: 1,
    minWidth: 0,
  },
  pocketTitle: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  pocketSubMeta: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 1,
  },
  pocketBalanceRight: {
    alignItems: 'flex-end',
    flexShrink: 0,
    maxWidth: '46%',
  },
  pocketBalanceText: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.ink,
  },
  pocketGoalWrap: {
    marginTop: 12,
  },
  pocketGoalTrack: {
    marginBottom: 6,
  },
  pocketGoalFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  pocketGoalTargetVal: {
    ...Typography.caption,
    fontSize: 11,
    color: Palette.muted,
  },
  pocketGoalRemaining: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.ink,
  },
  pocketFooterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairlineSoft,
  },
  pocketActionWrap: {
    flex: 1,
  },
  pocketActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  pocketMoveBtn: {
    backgroundColor: Palette.tintExpense,
    borderColor: Palette.tintExpenseBorder,
  },
  pocketMoveBtnText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.primary,
  },
  pocketActionBtnText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },
  pocketIconActionBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  pocketDeleteIconBtn: {
    backgroundColor: '#FDF2F2',
    borderColor: '#FADBD8',
  },

  // 5. Danger Zone (SettingsModal style)
  dangerGroupLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.error,
    marginTop: 22,
    marginBottom: 7,
    marginLeft: 4,
  },
  dangerCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#FADBD8',
    overflow: 'hidden',
    marginBottom: 8,
  },
  dangerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  dangerIconTile: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FDF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dangerTextCol: {
    flex: 1,
  },
  dangerRowTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.error,
  },
  dangerRowSubtitle: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 1,
  },

  // 6. Inline Forms (Edit Account & Edit Pocket)
  editCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Palette.tintExpenseBorder,
  },
  editCardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  editCardTitleCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  editCardIconTile: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editCardTitle: {
    ...Typography.subheading,
    fontSize: 14.5,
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
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  pocketTargetPrefixTag: {
    width: 42,
    backgroundColor: Palette.surfaceSoft,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Palette.hairline,
    marginRight: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pocketTargetPrefixText: {
    ...Typography.caption,
    fontSize: 12,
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
  typeGrid2Col: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  typeOptionCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    backgroundColor: Palette.canvas,
    marginBottom: 8,
  },
  typeOptionCardSelected: {
    borderColor: Palette.primary,
    backgroundColor: Palette.tintExpense,
  },
  typeOptionIconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  typeOptionLabel: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.ink,
    flex: 1,
  },
  typeOptionLabelSelected: {
    color: Palette.ink,
    fontWeight: '700',
  },
  pocketEditPanel: {
    backgroundColor: Palette.canvas,
    borderRadius: 14,
    padding: 12,
    marginTop: 12,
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
    marginBottom: 12,
  },
  adjustModeRow: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: Palette.hairline,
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
    shadowColor: Palette.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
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
});
