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
import { Layers, Edit3, Copy, X } from 'lucide-react-native';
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
  const itemCountLabel = `${items.length} ${items.length === 1 ? 'allocation' : 'allocations'}`;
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
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      sheetStyle={styles.sheetSurface}
    >
      {/* Slim Editorial Header */}
      <View style={styles.sheetHeader}>
        <View style={styles.dragHandleWrap}>
          <View
            style={styles.dragHandle}
            accessibilityElementsHidden
            importantForAccessibility="no"
          />
        </View>

        <View style={styles.identityBar}>
          <View style={styles.planIconCircle}>
            <Layers size={17} color={Palette.primary} strokeWidth={1.9} />
          </View>
          <View style={styles.planIdentityText}>
            <Text style={styles.planTitle} numberOfLines={1}>
              {currentPlan.title}
            </Text>
            <Text style={styles.planSubtitle} numberOfLines={1}>
              {itemCountLabel}
            </Text>
          </View>
          <View style={styles.headerActions}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onEdit(currentPlan);
              }}
              activeOpacity={0.72}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${currentPlan.title}`}
            >
              <Edit3 size={15} color={Palette.ink} strokeWidth={1.9} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                AppHaptics.light();
                onClose();
              }}
              activeOpacity={0.72}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={16} color={Palette.muted} strokeWidth={2} />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Clean Airy Breakdown Rows */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {items.length === 0 ? (
          <Text style={styles.emptyText}>No allocation items yet.</Text>
        ) : (
          <View>
            {items.map((item, index) => {
              const isLast = index === items.length - 1;
              return (
                <View key={item.id || `${index}`}>
                  <View style={styles.editorialRow}>
                    <Text style={styles.itemLabel} numberOfLines={2}>
                      {item.label}
                    </Text>
                    <Text
                      style={styles.itemAmount}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.75}
                    >
                      {formatCurrency(item.amount, planCurrency, privacyMode)}
                    </Text>
                  </View>
                  {!isLast ? <View style={styles.rowDivider} /> : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Compact Footer: Ledger Total + Balanced Actions */}
      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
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

        {onDuplicate || onApply ? (
          <View style={styles.footerActionRow}>
            {onDuplicate ? (
              <TouchableOpacity
                style={[styles.duplicateBtn, !onApply && styles.duplicateBtnFull]}
                onPress={handleDuplicate}
                disabled={duplicating}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel={`Duplicate ${currentPlan.title}`}
                accessibilityState={{ disabled: duplicating, busy: duplicating }}
              >
                {duplicating ? (
                  <ActivityIndicator size="small" color={Palette.ink} />
                ) : (
                  <>
                    <Copy size={14} color={Palette.ink} strokeWidth={1.9} />
                    <Text style={styles.duplicateBtnText}>Duplicate</Text>
                  </>
                )}
              </TouchableOpacity>
            ) : null}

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
                <Layers size={15} color={Palette.white} strokeWidth={2} />
                <Text style={styles.applyBtnText} numberOfLines={1}>
                  Apply to Pockets
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </View>
    </BottomSheetModal>
  );
};

const styles = StyleSheet.create({
  sheetSurface: {
    backgroundColor: Palette.canvas,
  },
  sheetHeader: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  dragHandleWrap: {
    alignItems: 'center',
    marginBottom: 10,
  },
  dragHandle: {
    width: 34,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
  },
  identityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  planIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  planIdentityText: {
    flex: 1,
    minWidth: 0,
  },
  planTitle: {
    ...Typography.editorialTitle,
    fontSize: 17.5,
    lineHeight: 22,
    fontWeight: '500',
    color: Palette.ink,
  },
  planSubtitle: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.muted,
    marginTop: 1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  headerIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    maxHeight: 420,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 4,
  },
  emptyText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '400',
    color: Palette.muted,
    paddingVertical: 18,
    textAlign: 'center',
  },
  editorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingVertical: 11,
    gap: 16,
  },
  itemLabel: {
    ...Typography.body,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '400',
    color: Palette.bodyStrong,
    flex: 1,
    minWidth: 0,
  },
  itemAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    maxWidth: '46%',
    flexShrink: 0,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
  },
  footer: {
    backgroundColor: Palette.canvas,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  footerTotalRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 12,
  },
  footerTotalLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
  },
  footerTotalValue: {
    ...Typography.mono,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    flexShrink: 1,
  },
  footerActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  duplicateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 13,
    minHeight: 46,
    paddingHorizontal: 15,
  },
  duplicateBtnFull: {
    flex: 1,
  },
  duplicateBtnText: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '500',
    color: Palette.ink,
  },
  applyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    backgroundColor: Palette.primary,
    borderRadius: 13,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  applyBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  applyBtnText: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.white,
  },
});
