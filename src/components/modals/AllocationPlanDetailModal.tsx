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
      {/* Calm Total-First Editorial Header (max 2 trailing actions: Edit & Close) */}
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
            <Layers size={19} color={Palette.primary} strokeWidth={2.1} />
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
              style={styles.headerCircleBtn}
              onPress={() => {
                AppHaptics.light();
                onEdit(currentPlan);
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`Edit ${currentPlan.title}`}
            >
              <Edit3 size={15} color={Palette.ink} strokeWidth={2} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerCircleBtn}
              onPress={() => {
                AppHaptics.light();
                onClose();
              }}
              activeOpacity={0.75}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            >
              <X size={16} color={Palette.muted} strokeWidth={2.1} />
            </TouchableOpacity>
          </View>
        </View>

        <Text
          style={styles.heroTotalAmount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.68}
        >
          {formatCurrency(totalAmount, planCurrency, privacyMode)}
        </Text>
      </View>

      {/* Clean Monochrome Editorial Breakdown Rows */}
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

      {/* Balanced Action Footer: Secondary Duplicate + Primary Apply to Pockets */}
      {onDuplicate || onApply ? (
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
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
                    <Copy size={15} color={Palette.ink} strokeWidth={2} />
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
                <Layers size={16} color={Palette.white} strokeWidth={2.1} />
                <Text style={styles.applyBtnText} numberOfLines={1}>
                  Apply to Pockets
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      ) : null}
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
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  dragHandleWrap: {
    alignItems: 'center',
    marginBottom: 12,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Palette.hairline,
  },
  identityBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  planIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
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
    fontSize: 18.5,
    lineHeight: 24,
    color: Palette.ink,
  },
  planSubtitle: {
    ...Typography.caption,
    fontSize: 12.5,
    color: Palette.muted,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  headerCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTotalAmount: {
    ...Typography.display,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: Palette.ink,
    marginTop: 16,
    includeFontPadding: false,
  },
  scroll: {
    maxHeight: 380,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingVertical: 8,
  },
  emptyText: {
    ...Typography.caption,
    fontSize: 13,
    color: Palette.muted,
    paddingVertical: 18,
    textAlign: 'center',
  },
  editorialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 54,
    paddingVertical: 13,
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
    lineHeight: 19,
    fontWeight: '700',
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
    paddingTop: 14,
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
    gap: 7,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 16,
  },
  duplicateBtnFull: {
    flex: 1,
  },
  duplicateBtnText: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  applyBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Palette.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingHorizontal: 16,
  },
  applyBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  applyBtnText: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.white,
  },
});
