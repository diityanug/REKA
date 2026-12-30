import React, { useState, useMemo } from 'react';
import {
  Animated,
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
  ChevronDown,
  AlertCircle,
  MinusCircle,
  Building2,
  Banknote,
  Smartphone,
  CreditCard,
  TrendingUp,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { AllocationPlan, Wallet, Pocket } from '../../types';
import { resolveCardSkin } from '../../constants/cardSkins';
import { formatCurrency, roundCurrencyAmount } from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { ModalHeader } from '../ModalHeader';
import { BottomSheetModal } from '../BottomSheetModal';
import { CategoryIcon } from '../CategoryIcon';
import { ContactlessCardIcon } from '../icons/ContactlessCardIcon';
import { AnchoredDropdown, AnchoredDropdownOption } from '../AnchoredDropdown';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';

function renderAccountTypeIcon(rawType: string | undefined, size: number, color: string) {
  const t = (rawType || '').toLowerCase();
  if (t === 'cash') return <Banknote size={size} color={color} />;
  if (t === 'e-wallet' || t === 'ewallet') return <Smartphone size={size} color={color} />;
  if (t === 'credit card') return <CreditCard size={size} color={color} />;
  if (t === 'investment') return <TrendingUp size={size} color={color} />;
  if (t === 'e-money' || t === 'emoney') return <ContactlessCardIcon size={size} color={color} />;
  return <Building2 size={size} color={color} />;
}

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

  const planCurrency = currentPlan?.currency || 'IDR';

  const eligibleWallets = useMemo(() => {
    return wallets.filter((w) => w.currency === planCurrency);
  }, [wallets, planCurrency]);

  const pocketCountByWalletId = useMemo(() => {
    const counts = new Map<string, number>();
    pockets.forEach((p) => {
      counts.set(p.walletId, (counts.get(p.walletId) || 0) + 1);
    });
    return counts;
  }, [pockets]);

  const currentWallet = useMemo(() => {
    return eligibleWallets.find((w) => w.id === selectedWalletId) || eligibleWallets[0] || null;
  }, [eligibleWallets, selectedWalletId]);

  const unallocatedAmount = useMemo(() => {
    if (!currentWallet) return 0;
    return getUnallocated(currentWallet.id);
  }, [currentWallet, getUnallocated]);

  const walletPockets = useMemo(() => {
    if (!currentWallet) return [];
    return pockets.filter((p) => p.walletId === currentWallet.id);
  }, [pockets, currentWallet]);

  const pocketById = useMemo(() => {
    const map = new Map<string, Pocket>();
    walletPockets.forEach((p) => map.set(p.id, p));
    return map;
  }, [walletPockets]);

  useSyncOnChange([visible, plan?.id], () => {
    if (!visible) {
      setApplying(false);
      return;
    }
    if (plan) {
      const currEligible = wallets.filter((w) => w.currency === (plan.currency || 'IDR'));
      const stillValid = currEligible.some((w) => w.id === selectedWalletId);
      if (!stillValid || !selectedWalletId) {
        const withPockets = currEligible.find((w) => (pocketCountByWalletId.get(w.id) || 0) > 0);
        setSelectedWalletId((withPockets || currEligible[0])?.id || '');
      }
    }
  });

  // Auto-match plan items to pockets by name whenever modal opens or account changes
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

  const accountDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    return eligibleWallets.map((w) => {
      const skin = resolveCardSkin(w);
      const bg = skin.gradient[0] || w.color || Palette.primary;
      const fg = skin.isDarkBackground ? Palette.white : skin.primaryText;
      const pCount = pocketCountByWalletId.get(w.id) || 0;
      const unalloc = getUnallocated(w.id);
      return {
        value: w.id,
        label: w.name,
        subtitle: pCount > 0 ? `${pCount} ${pCount === 1 ? 'pocket' : 'pockets'}` : 'No pockets',
        rightText: formatCurrency(unalloc, w.currency, privacyMode),
        icon: renderAccountTypeIcon(w.type, 14, fg),
        iconBg: bg,
      };
    });
  }, [eligibleWallets, pocketCountByWalletId, getUnallocated, privacyMode]);

  const pocketDropdownOptions = useMemo<AnchoredDropdownOption[]>(() => {
    return [
      {
        value: '',
        label: 'Skip this item',
        subtitle: 'Do not allocate',
        icon: <MinusCircle size={14} color={Palette.muted} />,
        iconBg: Palette.surfaceSoft,
      },
      ...walletPockets.map((p) => ({
        value: p.id,
        label: p.name,
        rightText: formatCurrency(p.balance, planCurrency, privacyMode),
        icon: (
          <CategoryIcon
            name={p.icon || 'Briefcase'}
            size={14}
            color={p.color || Palette.primary}
          />
        ),
        iconBg: `${p.color || Palette.primary}18`,
      })),
    ];
  }, [walletPockets, planCurrency, privacyMode]);

  const hasInsufficientFunds =
    Boolean(currentWallet) && totalToAllocate > unallocatedAmount + 0.005;
  const remainingAfterApply = roundCurrencyAmount(
    unallocatedAmount - totalToAllocate,
    planCurrency
  );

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

    AppHaptics.medium();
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

  const canConfirm =
    Boolean(currentWallet) &&
    walletPockets.length > 0 &&
    mappedCount > 0 &&
    totalToAllocate > 0 &&
    !hasInsufficientFunds &&
    !applying;

  const ctaLabel = applying
    ? 'Applying...'
    : mappedCount === 0
      ? 'Select pocket destinations'
      : privacyMode
        ? `Apply to ${mappedCount} ${mappedCount === 1 ? 'Pocket' : 'Pockets'}`
        : `Apply ${formatCurrency(totalToAllocate, planCurrency, privacyMode)}`;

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
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Step 1: Compact Frameless Source Account + 1-Line Balance Strip */}
        <Text style={styles.sectionTitle}>From Account</Text>

        {eligibleWallets.length === 0 ? (
          <View style={styles.noticeBox}>
            <AlertCircle size={15} color={Palette.error} />
            <Text style={styles.noticeText}>
              No eligible accounts found. Create one first to apply this plan.
            </Text>
          </View>
        ) : (
          <View style={styles.sourceSection}>
            <AnchoredDropdown
              value={currentWallet?.id || ''}
              options={accountDropdownOptions}
              placeholder="Select source account"
              accessibilityLabel="Select source account"
              compact
              showSelectedRightText
              onSelect={(nextId) => {
                setSelectedWalletId(nextId);
              }}
            />

            {/* Calm 1-Line Available · After Strip */}
            <View style={styles.balanceStrip}>
              <Text style={styles.balanceMetaText} numberOfLines={1}>
                Available{' '}
                <Text style={styles.balanceMetaNum}>
                  {formatCurrency(unallocatedAmount, planCurrency, privacyMode)}
                </Text>
              </Text>
              <Text style={styles.balanceMetaText} numberOfLines={1}>
                After{' '}
                <Text
                  style={[
                    styles.balanceMetaNum,
                    hasInsufficientFunds && { color: Palette.error },
                  ]}
                >
                  {formatCurrency(remainingAfterApply, planCurrency, privacyMode)}
                </Text>
              </Text>
            </View>

            {hasInsufficientFunds ? (
              <View style={styles.insufficientInline}>
                <AlertCircle size={12.5} color={Palette.error} />
                <Text style={styles.insufficientText}>
                  Exceeds available main balance by{' '}
                  {formatCurrency(
                    Math.abs(remainingAfterApply),
                    planCurrency,
                    privacyMode
                  )}
                </Text>
              </View>
            ) : null}
          </View>
        )}

        {/* Step 2: Single-Row Inline Pocket Mapping */}
        <View style={styles.destHeaderRow}>
          <Text style={styles.sectionTitle}>Destinations</Text>
          <Text style={styles.destCount}>
            {mappedCount} of {planItems.length} assigned
          </Text>
        </View>

        {currentWallet && walletPockets.length === 0 ? (
          <View style={styles.noticeBox}>
            <AlertCircle size={15} color={Palette.muted} />
            <Text style={[styles.noticeText, { color: Palette.muted }]}>
              {currentWallet.name} has no pockets yet. Add pockets inside Account Detail first.
            </Text>
          </View>
        ) : (
          <View>
            {planItems.map((item, idx) => {
              const isLast = idx === planItems.length - 1;
              const assignedPocketId = pocketMappings[item.id] || '';
              const assignedPocket = assignedPocketId ? pocketById.get(assignedPocketId) : undefined;
              const isAssigned = Boolean(assignedPocket);

              return (
                <View key={item.id}>
                  <View style={styles.destRow}>
                    <View style={styles.destInfoCol}>
                      <Text
                        style={[
                          styles.destItemLabel,
                          !isAssigned && styles.destItemLabelMuted,
                        ]}
                        numberOfLines={1}
                      >
                        {item.label}
                      </Text>
                      <Text
                        style={[
                          styles.destItemAmount,
                          !isAssigned && styles.destItemAmountMuted,
                        ]}
                        numberOfLines={1}
                      >
                        {formatCurrency(item.amount, planCurrency, privacyMode)}
                      </Text>
                    </View>

                    <View style={styles.destPickerCol}>
                      <AnchoredDropdown
                        value={isAssigned ? assignedPocketId : ''}
                        options={pocketDropdownOptions}
                        placeholder="Skip"
                        accessibilityLabel={`Choose pocket for ${item.label}`}
                        compact
                        detached
                        minMenuWidth={220}
                        triggerStyle={[
                          styles.pocketPillTrigger,
                          isAssigned && styles.pocketPillTriggerActive,
                        ]}
                        renderTriggerContent={(_selected, isOpen, chevronRotate) => (
                          <>
                            {assignedPocket ? (
                              <View
                                style={[
                                  styles.pocketDot,
                                  { backgroundColor: assignedPocket.color || Palette.primary },
                                ]}
                              />
                            ) : null}
                            <Text
                              style={[
                                styles.pocketPillText,
                                isAssigned && styles.pocketPillTextActive,
                              ]}
                              numberOfLines={1}
                            >
                              {assignedPocket ? assignedPocket.name : 'Skip'}
                            </Text>
                            <Animated.View style={{ transform: [{ rotate: chevronRotate }] }}>
                              <ChevronDown
                                size={13}
                                color={isOpen ? Palette.primary : Palette.muted}
                              />
                            </Animated.View>
                          </>
                        )}
                        onSelect={(nextPocketId) => {
                          setPocketMappings((prev) => {
                            const next = { ...prev };
                            if (!nextPocketId) {
                              delete next[item.id];
                            } else {
                              next[item.id] = nextPocketId;
                            }
                            return next;
                          });
                        }}
                      />
                    </View>
                  </View>
                  {!isLast ? <View style={styles.destDivider} /> : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Sticky Footer CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
        <TouchableOpacity
          style={[styles.confirmBtn, !canConfirm && styles.confirmBtnDisabled]}
          onPress={handleConfirm}
          disabled={!canConfirm}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={`Apply allocation to ${mappedCount} pockets`}
          accessibilityState={{ disabled: !canConfirm, busy: applying }}
        >
          {applying ? (
            <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
          ) : (
            <Check size={16} color={Palette.white} style={{ marginRight: 7 }} />
          )}
          <Text style={styles.confirmBtnText} numberOfLines={1}>
            {ctaLabel}
          </Text>
        </TouchableOpacity>
      </View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },
  sectionTitle: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.muted,
    marginBottom: 8,
  },
  sourceSection: {
    marginBottom: 20,
  },
  balanceStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 9,
    paddingHorizontal: 2,
  },
  balanceMetaText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.muted,
    flexShrink: 1,
  },
  balanceMetaNum: {
    ...Typography.mono,
    fontSize: 12,
    fontWeight: '500',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  insufficientInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  insufficientText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.error,
    flex: 1,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
  },
  noticeText: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '400',
    color: Palette.error,
    flex: 1,
  },
  destHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  destCount: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.muted,
  },
  destRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingVertical: 10,
    gap: 12,
  },
  destInfoCol: {
    flex: 1,
    minWidth: 0,
  },
  destItemLabel: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    color: Palette.ink,
  },
  destItemLabelMuted: {
    color: Palette.muted,
  },
  destItemAmount: {
    ...Typography.mono,
    fontSize: 12.5,
    lineHeight: 17,
    fontWeight: '400',
    color: Palette.muted,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  destItemAmountMuted: {
    color: Palette.mutedSoft,
  },
  destPickerCol: {
    flexShrink: 0,
    maxWidth: '48%',
  },
  pocketPillTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  pocketPillTriggerActive: {
    backgroundColor: Palette.white,
    borderColor: Palette.hairline,
  },
  pocketDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    flexShrink: 0,
  },
  pocketPillText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
    flexShrink: 1,
  },
  pocketPillTextActive: {
    color: Palette.ink,
    fontWeight: '500',
  },
  destDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  confirmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 13,
    minHeight: 46,
    paddingVertical: 12,
  },
  confirmBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  confirmBtnText: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.white,
  },
});
