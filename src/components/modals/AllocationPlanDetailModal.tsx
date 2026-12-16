import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Layers, Pencil, Copy, X } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { AllocationPlan, CurrencyType } from '../../types';
import { formatCurrency } from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useLastDefined } from '../../hooks/useLastDefined';
import { BottomSheetModal } from '../BottomSheetModal';

interface AllocationPlanDetailModalProps {
  visible: boolean;
  plan: AllocationPlan | null;
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  onEdit: (plan: AllocationPlan) => void;
  onDuplicate?: (plan: AllocationPlan) => void | Promise<unknown>;
  onApply?: (plan: AllocationPlan) => void;
  onClose: () => void;
}

export const AllocationPlanDetailModal: React.FC<AllocationPlanDetailModalProps> = ({
  visible,
  plan,
  activeCurrency,
  privacyMode,
  onEdit,
  onDuplicate,
  onApply,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const currentPlan = useLastDefined(plan);
  const [duplicating, setDuplicating] = useState(false);

  const items = useMemo(() => currentPlan?.items || [], [currentPlan]);
  const totalAmount = useMemo(
    () => items.reduce((sum, it) => sum + (it.amount || 0), 0),
    [items]
  );

  if (!currentPlan) return null;

  const planCurrency = currentPlan.currency || activeCurrency;
  const itemCountLabel = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;
  const canApply = Boolean(onApply) && totalAmount > 0 && items.length > 0;

  const handleDuplicate = async () => {
    if (!onDuplicate || duplicating) return;
    AppHaptics.light();
    setDuplicating(true);
    try {
      await onDuplicate(currentPlan);
    } finally {
      setDuplicating(false);
    }
  };

  return (
    <BottomSheetModal visible={visible} onClose={onClose}>
      {/* Sheet Header: Drag handle + Action icons + Plan identity */}
      <View style={styles.sheetHeader}>
        <View style={styles.headerTopBar}>
          <View
            style={styles.dragHandle}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
          <View style={styles.headerActions}>
            {onDuplicate ? (
              <TouchableOpacity
                style={styles.headerIconBtn}
                onPress={handleDuplicate}
                disabled={duplicating}
                activeOpacity={0.75}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Duplicate ${currentPlan.title}`}
                accessibilityState={{ disabled: duplicating, busy: duplicating }}
              >
                {duplicating ? (
                  <ActivityIndicator size="small" color={Palette.ink} />
                ) : (
                  <Copy size={15} color={Palette.ink} />
                )}
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onEdit(currentPlan);
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${currentPlan.title}`}
            >
              <Pencil size={15} color={Palette.ink} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onClose();
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={16} color={Palette.muted} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.planIdentityRow}>
          <View style={styles.planHeroIcon}>
            <Layers size={20} color={Palette.primary} />
          </View>
          <View style={styles.planIdentityText}>
            <Text style={styles.planTitle} numberOfLines={2}>
              {currentPlan.title}
            </Text>
            <Text style={styles.planSubtitle} numberOfLines={1}>
              {planCurrency} · {itemCountLabel}
            </Text>
          </View>
        </View>
      </View>

      {/* Scrollable Breakdown */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionLabel}>Breakdown</Text>

        {items.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>No allocation items yet.</Text>
          </View>
        ) : (
          <View style={styles.listCard}>
            {items.map((item, index) => {
              const isLast = index === items.length - 1;
              const rawPct = totalAmount > 0 ? ((item.amount || 0) / totalAmount) * 100 : 0;
              const clampedPct = Math.max(0, Math.min(100, rawPct));
              const pctLabel = privacyMode
                ? '••%'
                : rawPct > 0 && rawPct < 1
                  ? '<1%'
                  : `${Math.round(clampedPct)}%`;

              return (
                <View
                  key={item.id || `${index}`}
                  style={[styles.itemRow, !isLast && styles.itemRowBorder]}
                >
                  <View style={styles.itemTopLine}>
                    <Text style={styles.itemLabel}>{item.label}</Text>
                    <Text
                      style={styles.itemAmount}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {formatCurrency(item.amount, planCurrency, privacyMode)}
                    </Text>
                  </View>

                  <View style={styles.itemShareRow}>
                    <View style={styles.shareBarTrack}>
                      {!privacyMode ? (
                        <View
                          style={[
                            styles.shareBarFill,
                            { width: `${clampedPct}%` },
                          ]}
                        />
                      ) : null}
                    </View>
                    <Text style={styles.sharePctText}>{pctLabel}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Footer: Total + Apply CTA */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 18) }]}>
        <View style={styles.footerTotalRow}>
          <Text style={styles.footerTotalLabel}>Total</Text>
          <Text
            style={styles.footerTotalValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.72}
          >
            {formatCurrency(totalAmount, planCurrency, privacyMode)}
          </Text>
        </View>

        {onApply ? (
          <TouchableOpacity
            style={[styles.applyBtn, !canApply && styles.applyBtnDisabled]}
            onPress={() => {
              if (!canApply) return;
              AppHaptics.medium();
              onApply(currentPlan);
            }}
            disabled={!canApply}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`Apply ${currentPlan.title} to pockets`}
            accessibilityState={{ disabled: !canApply }}
          >
            <Layers size={16} color={Palette.white} style={{ marginRight: 8 }} />
            <Text style={styles.applyBtnText}>Apply to Pockets</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheetHeader: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 18,
  },
  headerTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
    marginBottom: 14,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
  },
  headerActions: {
    position: 'absolute',
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  planIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  planHeroIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: `${Palette.primary}1F`,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  planIdentityText: {
    flex: 1,
    minWidth: 0,
  },
  planTitle: {
    ...Typography.heading,
    fontSize: 19,
    lineHeight: 25,
    color: Palette.ink,
  },
  planSubtitle: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
    marginTop: 4,
  },
  scroll: {
    maxHeight: 420,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 20,
  },
  sectionLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 12,
  },
  emptyCard: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
  },
  emptyText: {
    ...Typography.caption,
    fontSize: 13,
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
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  itemRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  itemTopLine: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 16,
  },
  itemLabel: {
    ...Typography.body,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
    minWidth: 0,
  },
  itemAmount: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    letterSpacing: -0.2,
    maxWidth: '46%',
    textAlign: 'right',
    flexShrink: 0,
  },
  itemShareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  shareBarTrack: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: Palette.surfaceSoft,
    overflow: 'hidden',
  },
  shareBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: Palette.primary,
  },
  sharePctText: {
    ...Typography.code,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.muted,
    minWidth: 34,
    textAlign: 'right',
  },
  footer: {
    backgroundColor: Palette.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  footerTotalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 12,
  },
  footerTotalLabel: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  footerTotalValue: {
    ...Typography.mono,
    fontSize: 16.5,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  applyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingVertical: 15,
  },
  applyBtnDisabled: {
    backgroundColor: Palette.mutedSoft,
  },
  applyBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
