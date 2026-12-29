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
        {/* Step 1: Source Account via AnchoredDropdown */}
        <Text style={styles.sectionTitle}>From Account</Text>

        {eligibleWallets.length === 0 ? (
          <View style={styles.noticeBox}>
            <AlertCircle size={16} color={Palette.error} />
            <Text style={styles.noticeText}>
              No eligible accounts found. Create one first to apply this plan.
            </Text>
          </View>
        ) : (
          <View style={styles.sourceCard}>
            <AnchoredDropdown
              value={currentWallet?.id || ''}
              options={accountDropdownOptions}
              placeholder="Select source account"
              accessibilityLabel="Select source account"
              showSelectedRightText
              onSelect={(nextId) => {
                setSelectedWalletId(nextId);
              }}
            />

            {/* Live Available -> Remaining Summary Strip */}
            <View style={styles.balanceImpactRow}>
              <View style={styles.impactCol}>
                <Text style={styles.impactLabel}>Available</Text>
                <Text
                  style={styles.impactValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {formatCurrency(unallocatedAmount, planCurrency, privacyMode)}
                </Text>
              </View>

              <View style={styles.impactDivider} />

              <View style={styles.impactCol}>
                <Text style={styles.impactLabel}>Remaining</Text>
                <Text
                  style={[
                    styles.impactValue,
                    hasInsufficientFunds && { color: Palette.error },
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {formatCurrency(remainingAfterApply, planCurrency, privacyMode)}
                </Text>
              </View>
            </View>

            {hasInsufficientFunds ? (
              <View style={styles.insufficientInline}>
                <AlertCircle size={13} color={Palette.error} />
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

        {/* Step 2: Pocket Destinations (Open Editorial Rows + Inline AnchoredDropdown) */}
        <View style={styles.destHeaderRow}>
          <Text style={styles.sectionTitle}>Destinations</Text>
          <Text style={styles.destCount}>
            {mappedCount} of {planItems.length} assigned
          </Text>
        </View>

        {currentWallet && walletPockets.length === 0 ? (
          <View style={styles.noticeBox}>
            <AlertCircle size={16} color={Palette.muted} />
            <Text style={[styles.noticeText, { color: Palette.muted }]}>
              {currentWallet.name} has no pockets yet. Add pockets inside Account Detail first.
            </Text>
          </View>
        ) : (
          <View>
            {planItems.map((item, idx) => {
              const isLast = idx === planItems.length - 1;
              const assignedPocketId = pocketMappings[item.id] || '';
              const isAssigned = Boolean(assignedPocketId && pocketById.has(assignedPocketId));

              return (
                <View key={item.id}>
                  <View style={styles.destRow}>
                    <View style={styles.destTopLine}>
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
                        adjustsFontSizeToFit
                        minimumFontScale={0.75}
                      >
                        {formatCurrency(item.amount, planCurrency, privacyMode)}
                      </Text>
                    </View>

                    <AnchoredDropdown
                      value={isAssigned ? assignedPocketId : ''}
                      options={pocketDropdownOptions}
                      placeholder="Skip this item"
                      accessibilityLabel={`Choose pocket for ${item.label}`}
                      compact
                      showSelectedRightText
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
                  {!isLast ? <View style={styles.destDivider} /> : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Sticky Footer CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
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
            <Check size={17} color={Palette.white} style={{ marginRight: 8 }} />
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
    paddingTop: 14,
    paddingBottom: 28,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
    marginBottom: 10,
  },
  sourceCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 14,
    marginBottom: 22,
  },
  balanceImpactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  impactCol: {
    flex: 1,
    minWidth: 0,
  },
  impactDivider: {
    width: StyleSheet.hairlineWidth,
    height: 26,
    backgroundColor: Palette.hairline,
    marginHorizontal: 14,
  },
  impactLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginBottom: 3,
  },
  impactValue: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
  },
  insufficientInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  insufficientText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.error,
    flex: 1,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 14,
    padding: 14,
    marginBottom: 18,
  },
  noticeText: {
    ...Typography.caption,
    fontSize: 13,
    lineHeight: 18,
    color: Palette.error,
    flex: 1,
  },
  destHeaderRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  destCount: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
  },
  destRow: {
    paddingVertical: 14,
    gap: 10,
  },
  destTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  destItemLabel: {
    ...Typography.subheading,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
    minWidth: 0,
  },
  destItemLabelMuted: {
    color: Palette.muted,
  },
  destItemAmount: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
  },
  destItemAmountMuted: {
    color: Palette.mutedSoft,
  },
  destDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
  },
  footer: {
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
