import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Check,
  AlertCircle,
  ChevronRight,
  ChevronDown,
  Wallet as WalletIcon,
  MinusCircle,
  X,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { AllocationPlan, Wallet, Pocket } from '../../types';
import { formatCurrency, roundCurrencyAmount } from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { ModalHeader } from '../ModalHeader';
import { BottomSheetModal } from '../BottomSheetModal';
import { CategoryIcon } from '../CategoryIcon';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';

interface ApplyAllocationPlanModalProps {
  visible: boolean;
  plan: AllocationPlan | null;
  wallets: Wallet[];
  pockets: Pocket[];
  getUnallocated: (walletId: string) => number;
  privacyMode: boolean;
  onApply: (
    walletId: string,
    distributions: { pocketId: string; amount: number }[]
  ) => Promise<boolean>;
  onClose: () => void;
}

export const ApplyAllocationPlanModal: React.FC<ApplyAllocationPlanModalProps> = ({
  visible,
  plan,
  wallets,
  pockets,
  getUnallocated,
  privacyMode,
  onApply,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const currentPlan = useLastDefined(plan);
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [pocketMappings, setPocketMappings] = useState<Record<string, string>>({});
  const [applying, setApplying] = useState<boolean>(false);
  const [accountPickerOpen, setAccountPickerOpen] = useState<boolean>(false);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);

  const planCurrency = currentPlan?.currency || 'IDR';

  // Wallets matching the plan currency
  const eligibleWallets = useMemo(() => {
    return wallets.filter((w) => w.currency === planCurrency);
  }, [wallets, planCurrency]);

  // Precompute pocket counts per wallet in O(P)
  const pocketCountByWalletId = useMemo(() => {
    const counts = new Map<string, number>();
    pockets.forEach((p) => {
      counts.set(p.walletId, (counts.get(p.walletId) || 0) + 1);
    });
    return counts;
  }, [pockets]);

  // Selected wallet object and its available unallocated funds
  const currentWallet = useMemo(() => {
    return eligibleWallets.find((w) => w.id === selectedWalletId) || eligibleWallets[0] || null;
  }, [eligibleWallets, selectedWalletId]);

  const unallocatedAmount = useMemo(() => {
    if (!currentWallet) return 0;
    return getUnallocated(currentWallet.id);
  }, [currentWallet, getUnallocated]);

  // Pockets under the selected wallet
  const walletPockets = useMemo(() => {
    if (!currentWallet) return [];
    return pockets.filter((p) => p.walletId === currentWallet.id);
  }, [pockets, currentWallet]);

  const pocketById = useMemo(() => {
    const map = new Map<string, Pocket>();
    walletPockets.forEach((p) => map.set(p.id, p));
    return map;
  }, [walletPockets]);

  // Pick a smart default wallet when modal opens (prefer one that already has pockets)
  useSyncOnChange([visible, plan?.id], () => {
    if (!visible) {
      setAccountPickerOpen(false);
      setActiveItemId(null);
      setApplying(false);
      return;
    }
    if (plan) {
      setAccountPickerOpen(false);
      setActiveItemId(null);
      const currEligible = wallets.filter((w) => w.currency === (plan.currency || 'IDR'));
      const stillValid = currEligible.some((w) => w.id === selectedWalletId);
      if (!stillValid || !selectedWalletId) {
        const withPockets = currEligible.find((w) => (pocketCountByWalletId.get(w.id) || 0) > 0);
        setSelectedWalletId((withPockets || currEligible[0])?.id || '');
      }
    }
  });

  // Auto-match plan items whenever modal opens or selected wallet changes
  useSyncOnChange([visible, plan?.id, currentWallet?.id], () => {
    if (visible && plan) {
      const initialMap: Record<string, string> = {};
      const currentPockets = currentWallet
        ? pockets.filter((p) => p.walletId === currentWallet.id)
        : [];

      (plan.items || []).forEach((item) => {
        const itemLabelClean = item.label.trim().toLowerCase();
        const matched = currentPockets.find((p) => {
          const pocketNameClean = p.name.trim().toLowerCase();
          return (
            pocketNameClean === itemLabelClean ||
            itemLabelClean.includes(pocketNameClean) ||
            pocketNameClean.includes(itemLabelClean)
          );
        });
        if (matched) {
          initialMap[item.id] = matched.id;
        }
      });
      setPocketMappings(initialMap);
    }
  });

  const planItems = useMemo(() => currentPlan?.items || [], [currentPlan]);

  const totalToAllocate = useMemo(() => {
    const raw = planItems.reduce((sum, it) => {
      const assignedId = pocketMappings[it.id];
      if (assignedId && pocketById.has(assignedId)) {
        return sum + (it.amount || 0);
      }
      return sum;
    }, 0);
    return roundCurrencyAmount(raw, planCurrency);
  }, [planItems, pocketMappings, pocketById, planCurrency]);

  const mappedCount = useMemo(() => {
    return planItems.filter((it) => {
      const assignedId = pocketMappings[it.id];
      return Boolean(assignedId && pocketById.has(assignedId)) && (it.amount || 0) > 0;
    }).length;
  }, [planItems, pocketMappings, pocketById]);

  const activeItem = useMemo(() => {
    if (!activeItemId) return null;
    return planItems.find((it) => it.id === activeItemId) || null;
  }, [planItems, activeItemId]);
  const lastActiveItem = useLastDefined(activeItem);

  const hasInsufficientFunds =
    Boolean(currentWallet) && totalToAllocate > unallocatedAmount + 0.005;
  const remainingAfterApply = unallocatedAmount - totalToAllocate;

  const handleConfirm = async () => {
    if (!currentWallet || !currentPlan || applying) return;
    if (hasInsufficientFunds || mappedCount === 0 || totalToAllocate <= 0) return;

    const distributions = planItems
      .map((it) => ({
        pocketId: pocketMappings[it.id] || '',
        amount: it.amount || 0,
      }))
      .filter((d) => d.pocketId && pocketById.has(d.pocketId) && d.amount > 0);
    if (distributions.length === 0) return;

    setApplying(true);
    try {
      const success = await onApply(currentWallet.id, distributions);
      if (success) {
        onClose();
      }
    } finally {
      setApplying(false);
    }
  };

  if (!currentPlan) return null;

  const currentWalletName =
    currentWallet?.name?.trim() || (currentWallet?.type ? `${currentWallet.type} Account` : 'Account');

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullPage={true}
      presentation="push"
    >
      <ModalHeader
        title="Apply to Pockets"
        subtitle={currentPlan.title}
        onClose={onClose}
        leadingIcon="back"
      />

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 20 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Step 1: Source Account (Progressive Disclosure — 1 compact selector row) */}
        <Text style={styles.sectionLabel}>From Account</Text>

        {eligibleWallets.length === 0 ? (
          <View style={styles.noticeBox}>
            <AlertCircle size={16} color={Palette.error} />
            <Text style={styles.noticeText}>
              No {planCurrency} accounts found. Create one first to apply this plan.
            </Text>
          </View>
        ) : currentWallet ? (
          <TouchableOpacity
            style={styles.accountSelectorCard}
            onPress={() => {
              if (eligibleWallets.length <= 1) return;
              AppHaptics.light();
              setAccountPickerOpen(true);
            }}
            activeOpacity={eligibleWallets.length > 1 ? 0.78 : 1}
            disabled={eligibleWallets.length <= 1}
            accessibilityRole="button"
            accessibilityLabel={`Source account ${currentWalletName}`}
            accessibilityHint={
              eligibleWallets.length > 1 ? 'Tap to switch source account' : undefined
            }
          >
            <View
              style={[
                styles.accountIconBox,
                { backgroundColor: currentWallet.color || Palette.primary },
              ]}
            >
              <WalletIcon size={18} color={Palette.white} />
            </View>
            <View style={styles.accountSelectorCenter}>
              <Text style={styles.accountSelectorName} numberOfLines={1}>
                {currentWalletName}
              </Text>
              <Text style={styles.accountSelectorMeta} numberOfLines={1}>
                Available:{' '}
                <Text
                  style={[
                    styles.accountSelectorBalance,
                    hasInsufficientFunds && { color: Palette.error },
                  ]}
                >
                  {formatCurrency(unallocatedAmount, currentWallet.currency, privacyMode)}
                </Text>
              </Text>
            </View>

            {eligibleWallets.length > 1 ? (
              <View style={styles.changePill}>
                <Text style={styles.changePillText}>Change</Text>
                <ChevronRight size={14} color={Palette.primary} />
              </View>
            ) : (
              <View style={styles.currencyPill}>
                <Text style={styles.currencyPillText}>{currentWallet.currency}</Text>
              </View>
            )}
          </TouchableOpacity>
        ) : null}

        {/* Step 2: Destinations (Single grouped list with clean trailing pocket picker) */}
        {!currentWallet ? null : (
          <>
            <View style={styles.sectionHeaderRow}>
              <Text style={styles.sectionLabel}>Destinations</Text>
              {walletPockets.length > 0 && planItems.length > 0 ? (
                <Text style={styles.assignedCountText}>
                  {mappedCount} of {planItems.length} assigned
                </Text>
              ) : null}
            </View>

            {walletPockets.length === 0 ? (
              <View style={styles.emptyPocketsCard}>
                <Text style={styles.emptyPocketsTitle}>No pockets in {currentWalletName}</Text>
                <Text style={styles.emptyPocketsDesc}>
                  Create pockets inside this account first, or switch to another {planCurrency} account
                  above.
                </Text>
              </View>
            ) : planItems.length === 0 ? (
              <View style={styles.emptyPocketsCard}>
                <Text style={styles.emptyPocketsTitle}>No allocation items yet</Text>
                <Text style={styles.emptyPocketsDesc}>
                  Add at least one destination item to this plan before applying it.
                </Text>
              </View>
            ) : (
              <>
            <Text style={styles.helperCaption}>
              Tap any item to pick its destination pocket or skip it.
            </Text>

            <View style={styles.listCard}>
              {planItems.map((item, index) => {
                const isLast = index === planItems.length - 1;
                const mappedPocketId = pocketMappings[item.id] || '';
                const matchedPocket = mappedPocketId ? pocketById.get(mappedPocketId) : undefined;
                const isAssigned = Boolean(matchedPocket);

                return (
                  <TouchableOpacity
                    key={item.id || `${index}`}
                    style={[
                      styles.itemRow,
                      !isLast && styles.itemRowBorder,
                      !isAssigned && styles.itemRowSkipped,
                    ]}
                    onPress={() => {
                      AppHaptics.selection();
                      setActiveItemId(item.id);
                    }}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.label}, ${
                      matchedPocket ? `assigned to ${matchedPocket.name}` : 'skipped'
                    }`}
                    accessibilityHint="Tap to choose destination pocket"
                  >
                    <View style={styles.itemLeft}>
                      <Text style={styles.itemLabel} numberOfLines={2}>
                        {item.label}
                      </Text>
                      <Text
                        style={[
                          styles.itemAmount,
                          !isAssigned && styles.itemAmountSkipped,
                        ]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {formatCurrency(item.amount, planCurrency, privacyMode)}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.destinationPill,
                        isAssigned
                          ? styles.destinationPillAssigned
                          : styles.destinationPillSkipped,
                      ]}
                    >
                      {matchedPocket ? (
                        <View
                          style={[
                            styles.pocketDot,
                            { backgroundColor: matchedPocket.color || Palette.primary },
                          ]}
                        />
                      ) : null}
                      <Text
                        style={[
                          styles.destinationPillText,
                          isAssigned
                            ? styles.destinationPillTextAssigned
                            : styles.destinationPillTextSkipped,
                        ]}
                        numberOfLines={1}
                      >
                        {matchedPocket ? matchedPocket.name : 'Skip'}
                      </Text>
                      <ChevronDown
                        size={14}
                        color={isAssigned ? Palette.ink : Palette.mutedSoft}
                      />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
              </>
            )}
          </>
        )}
      </ScrollView>

      {/* Sticky Footer: Live Balance Summary + Inline Error Prevention + Primary CTA */}
      <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {hasInsufficientFunds ? (
          <View style={styles.insufficientWarningBox}>
            <AlertCircle size={15} color={Palette.error} style={{ flexShrink: 0 }} />
            <Text style={styles.insufficientWarningText}>
              Short by{' '}
              {formatCurrency(totalToAllocate - unallocatedAmount, planCurrency, privacyMode)}.
              Skip an item or switch accounts.
            </Text>
          </View>
        ) : null}

        {currentWallet ? (
          <View style={styles.footerSummaryBlock}>
            <View style={styles.footerSummaryRow}>
              <Text style={styles.footerSummaryLabel}>Total to apply</Text>
              <Text
                style={styles.footerSummaryValue}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(totalToAllocate, planCurrency, privacyMode)}
              </Text>
            </View>
            <View style={styles.footerSummaryRow}>
              <Text style={styles.footerSubLabel}>Remaining available</Text>
              <Text
                style={[
                  styles.footerSubValue,
                  { color: hasInsufficientFunds ? Palette.error : Palette.success },
                ]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.72}
              >
                {formatCurrency(remainingAfterApply, planCurrency, privacyMode)}
              </Text>
            </View>
          </View>
        ) : null}

        <TouchableOpacity
          style={[
            styles.confirmBtn,
            (hasInsufficientFunds || mappedCount === 0 || applying) && styles.confirmBtnDisabled,
          ]}
          onPress={handleConfirm}
          disabled={hasInsufficientFunds || mappedCount === 0 || applying}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Apply allocation plan to pockets"
          accessibilityState={{
            disabled: hasInsufficientFunds || mappedCount === 0 || applying,
            busy: applying,
          }}
        >
          {applying ? (
            <ActivityIndicator size="small" color={Palette.white} />
          ) : (
            <>
              <Check size={18} color={Palette.white} style={{ marginRight: 8 }} />
              <Text style={styles.confirmBtnText}>
                {hasInsufficientFunds
                  ? 'Insufficient Balance'
                  : mappedCount === 0
                    ? 'Select a Pocket'
                    : `Apply ${mappedCount} ${mappedCount === 1 ? 'Item' : 'Items'}`}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Nested Picker Sheet 1: Source Account Selector */}
      <BottomSheetModal
        visible={accountPickerOpen}
        onClose={() => setAccountPickerOpen(false)}
      >
        <View style={styles.pickerHeader}>
          <View style={styles.pickerTopBar}>
            <View
              style={styles.dragHandle}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <TouchableOpacity
              style={styles.pickerCloseBtn}
              onPress={() => {
                AppHaptics.light();
                setAccountPickerOpen(false);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close account picker"
            >
              <X size={16} color={Palette.muted} />
            </TouchableOpacity>
          </View>
          <Text style={styles.pickerTitle}>Select Account</Text>
          <Text style={styles.pickerSubtitle}>Showing {planCurrency} accounts</Text>
        </View>

        <ScrollView
          style={styles.pickerScroll}
          contentContainerStyle={[
            styles.pickerScrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.listCard}>
            {eligibleWallets.map((w, idx) => {
              const selected = w.id === currentWallet?.id;
              const isLast = idx === eligibleWallets.length - 1;
              const wName = w.name?.trim() || (w.type ? `${w.type} Account` : 'Account');
              const pCount = pocketCountByWalletId.get(w.id) || 0;
              const unalloc = getUnallocated(w.id);

              return (
                <TouchableOpacity
                  key={w.id}
                  style={[
                    styles.pickerRow,
                    !isLast && styles.itemRowBorder,
                    selected && styles.pickerRowSelected,
                  ]}
                  onPress={() => {
                    AppHaptics.selection();
                    setSelectedWalletId(w.id);
                    setAccountPickerOpen(false);
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View
                    style={[
                      styles.pickerIconBox,
                      { backgroundColor: w.color || Palette.primary },
                    ]}
                  >
                    <WalletIcon size={16} color={Palette.white} />
                  </View>
                  <View style={styles.pickerRowCenter}>
                    <Text style={styles.pickerRowTitle} numberOfLines={1}>
                      {wName}
                    </Text>
                    <Text style={styles.pickerRowMeta} numberOfLines={1}>
                      {pCount === 0
                        ? 'No pockets'
                        : `${pCount} ${pCount === 1 ? 'pocket' : 'pockets'}`}
                    </Text>
                  </View>
                  <View style={styles.pickerRowRight}>
                    <Text
                      style={styles.pickerRowAmount}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {formatCurrency(unalloc, w.currency, privacyMode)}
                    </Text>
                    <Text style={styles.pickerRowAmountCaption}>available</Text>
                  </View>
                  {selected ? (
                    <Check size={17} color={Palette.primary} strokeWidth={2.5} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </BottomSheetModal>

      {/* Nested Picker Sheet 2: Destination Pocket Selector */}
      <BottomSheetModal
        visible={Boolean(activeItem)}
        onClose={() => setActiveItemId(null)}
      >
        <View style={styles.pickerHeader}>
          <View style={styles.pickerTopBar}>
            <View
              style={styles.dragHandle}
              accessibilityElementsHidden
              importantForAccessibility="no"
            />
            <TouchableOpacity
              style={styles.pickerCloseBtn}
              onPress={() => {
                AppHaptics.light();
                setActiveItemId(null);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close pocket picker"
            >
              <X size={16} color={Palette.muted} />
            </TouchableOpacity>
          </View>
          <Text style={styles.pickerTitle} numberOfLines={2}>
            {lastActiveItem?.label || 'Choose Pocket'}
          </Text>
          {lastActiveItem ? (
            <Text style={styles.pickerSubtitle}>
              {formatCurrency(lastActiveItem.amount, planCurrency, privacyMode)} ·{' '}
              {currentWalletName}
            </Text>
          ) : null}
        </View>

        <ScrollView
          style={styles.pickerScroll}
          contentContainerStyle={[
            styles.pickerScrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.listCard}>
            {/* Explicit Skip Option */}
            {lastActiveItem ? (() => {
              const isSkipped = !pocketMappings[lastActiveItem.id];
              return (
                <TouchableOpacity
                  style={[
                    styles.pickerRow,
                    walletPockets.length > 0 && styles.itemRowBorder,
                    isSkipped && styles.pickerRowSelected,
                  ]}
                  onPress={() => {
                    AppHaptics.selection();
                    setPocketMappings((prev) => ({
                      ...prev,
                      [lastActiveItem.id]: '',
                    }));
                    setActiveItemId(null);
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSkipped }}
                >
                  <View style={[styles.pickerIconBox, { backgroundColor: Palette.surfaceSoft }]}>
                    <MinusCircle size={17} color={Palette.muted} />
                  </View>
                  <View style={styles.pickerRowCenter}>
                    <Text style={styles.pickerRowTitle}>Skip this item</Text>
                    <Text style={styles.pickerRowMeta}>Leave funds in main balance</Text>
                  </View>
                  {isSkipped ? (
                    <Check size={17} color={Palette.primary} strokeWidth={2.5} />
                  ) : null}
                </TouchableOpacity>
              );
            })() : null}

            {/* Pockets in current wallet */}
            {walletPockets.map((p, idx) => {
              const isLast = idx === walletPockets.length - 1;
              const selected = Boolean(
                lastActiveItem && pocketMappings[lastActiveItem.id] === p.id
              );
              const pocketColor = p.color || Palette.primary;

              return (
                <TouchableOpacity
                  key={p.id}
                  style={[
                    styles.pickerRow,
                    !isLast && styles.itemRowBorder,
                    selected && styles.pickerRowSelected,
                  ]}
                  onPress={() => {
                    if (!lastActiveItem) return;
                    AppHaptics.selection();
                    setPocketMappings((prev) => ({
                      ...prev,
                      [lastActiveItem.id]: p.id,
                    }));
                    setActiveItemId(null);
                  }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <View
                    style={[
                      styles.pickerIconBox,
                      { backgroundColor: selected ? pocketColor : `${pocketColor}1F` },
                    ]}
                  >
                    <CategoryIcon
                      name={p.icon || 'Briefcase'}
                      size={16}
                      color={selected ? Palette.white : pocketColor}
                    />
                  </View>
                  <View style={styles.pickerRowCenter}>
                    <Text style={styles.pickerRowTitle} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={styles.pickerRowMeta} numberOfLines={1}>
                      Current: {formatCurrency(p.balance, planCurrency, privacyMode)}
                    </Text>
                  </View>
                  {selected ? (
                    <Check size={17} color={Palette.primary} strokeWidth={2.5} />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>
      </BottomSheetModal>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 28,
    marginBottom: 8,
  },
  sectionLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  assignedCountText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
    marginBottom: 10,
  },
  helperCaption: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    marginBottom: 12,
    marginTop: -4,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEF2F2',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  noticeText: {
    ...Typography.caption,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.error,
    flex: 1,
  },
  accountSelectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Palette.white,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  accountIconBox: {
    width: 40,
    height: 40,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  accountSelectorCenter: {
    flex: 1,
    minWidth: 0,
  },
  accountSelectorName: {
    ...Typography.subheading,
    fontSize: 15.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
  },
  accountSelectorMeta: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    marginTop: 3,
  },
  accountSelectorBalance: {
    ...Typography.mono,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  changePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: `${Palette.primary}14`,
    flexShrink: 0,
  },
  changePillText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.primary,
  },
  currencyPill: {
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  currencyPillText: {
    ...Typography.code,
    fontSize: 10.5,
    fontWeight: '600',
    color: Palette.bodyStrong,
  },
  emptyPocketsCard: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderStyle: 'dashed',
  },
  emptyPocketsTitle: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.ink,
    marginBottom: 6,
  },
  emptyPocketsDesc: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 18,
    color: Palette.muted,
  },
  listCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    minHeight: 68,
    paddingHorizontal: 16,
    paddingVertical: 15,
  },
  itemRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  itemRowSkipped: {
    backgroundColor: '#FAFAFA',
  },
  itemLeft: {
    flex: 1,
    minWidth: 0,
  },
  itemLabel: {
    ...Typography.body,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
  },
  itemAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.primary,
    marginTop: 4,
  },
  itemAmountSkipped: {
    color: Palette.mutedSoft,
  },
  destinationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '46%',
    minHeight: 36,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    flexShrink: 0,
  },
  destinationPillAssigned: {
    backgroundColor: Palette.surfaceSoft,
    borderColor: Palette.hairline,
  },
  destinationPillSkipped: {
    backgroundColor: Palette.white,
    borderColor: Palette.hairline,
    borderStyle: 'dashed',
  },
  pocketDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
  },
  destinationPillText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    flexShrink: 1,
  },
  destinationPillTextAssigned: {
    color: Palette.ink,
  },
  destinationPillTextSkipped: {
    color: Palette.muted,
  },
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 16,
    backgroundColor: Palette.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  insufficientWarningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  insufficientWarningText: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 17,
    color: Palette.error,
    flex: 1,
  },
  footerSummaryBlock: {
    gap: 6,
    marginBottom: 14,
  },
  footerSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  footerSummaryLabel: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
  },
  footerSummaryValue: {
    ...Typography.mono,
    fontSize: 16,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  footerSubLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
  },
  footerSubValue: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingVertical: 15,
  },
  confirmBtnDisabled: {
    backgroundColor: Palette.mutedSoft,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },

  // Nested Picker Bottom Sheets
  pickerHeader: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 14,
  },
  pickerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    marginBottom: 10,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
  },
  pickerCloseBtn: {
    position: 'absolute',
    right: 0,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerTitle: {
    ...Typography.heading,
    fontSize: 18,
    lineHeight: 24,
    color: Palette.ink,
  },
  pickerSubtitle: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
    marginTop: 3,
  },
  pickerScroll: {
    maxHeight: 380,
  },
  pickerScrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 62,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  pickerRowSelected: {
    backgroundColor: '#F6FAF8',
  },
  pickerIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  pickerRowCenter: {
    flex: 1,
    minWidth: 0,
  },
  pickerRowTitle: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  pickerRowMeta: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 2,
  },
  pickerRowRight: {
    alignItems: 'flex-end',
    maxWidth: '38%',
    flexShrink: 0,
  },
  pickerRowAmount: {
    ...Typography.mono,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.ink,
  },
  pickerRowAmountCaption: {
    ...Typography.caption,
    fontSize: 10.5,
    color: Palette.mutedSoft,
    marginTop: 1,
  },
});
