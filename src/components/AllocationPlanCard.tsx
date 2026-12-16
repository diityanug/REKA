import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Layers, ChevronRight } from 'lucide-react-native';
import { Palette, Typography } from '../theme/tokens';
import { AllocationPlan, CurrencyType } from '../types';
import { formatCurrency } from '../utils/formatters';
import { AppHaptics } from '../utils/haptics';
import { ScalePressable } from './MotionPrimitives';

interface AllocationPlanCardProps {
  plan: AllocationPlan;
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  onPress: (plan: AllocationPlan) => void;
  onEdit?: (plan: AllocationPlan) => void;
}

export const AllocationPlanCard = React.memo<AllocationPlanCardProps>(({
  plan,
  activeCurrency,
  privacyMode,
  onPress,
  onEdit,
}) => {
  const planCurrency = plan.currency || activeCurrency;
  const items = plan.items || [];
  const totalAmount = items.reduce((sum, it) => sum + (it.amount || 0), 0);
  const itemCountLabel = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;

  return (
    <ScalePressable
      style={styles.cardOuter}
      contentStyle={styles.card}
      scaleTo={0.975}
      activeOpacity={0.94}
      onPress={() => {
        AppHaptics.light();
        onPress(plan);
      }}
      onLongPress={
        onEdit
          ? () => {
              AppHaptics.medium();
              onEdit(plan);
            }
          : undefined
      }
      accessibilityRole="button"
      accessibilityLabel={`${plan.title}, ${planCurrency}, ${itemCountLabel}`}
      accessibilityHint={onEdit ? 'Tap to view breakdown, long press to edit' : 'Tap to view breakdown'}
    >
      {/* Tier 1: Icon + Title/Count (left) | Currency Pill + Chevron (right) */}
      <View style={styles.topRow}>
        <View style={styles.leftCol}>
          <View style={styles.iconBox}>
            <Layers size={19} color={Palette.white} />
          </View>
          <View style={styles.textCol}>
            <Text style={styles.planTitle} numberOfLines={2}>
              {plan.title}
            </Text>
            <Text style={styles.planSubtitle} numberOfLines={1}>
              {itemCountLabel}
            </Text>
          </View>
        </View>

        <View style={styles.rightCol}>
          <View style={styles.currencyPill}>
            <Text style={styles.currencyPillText}>{planCurrency}</Text>
          </View>
          <ChevronRight size={16} color={Palette.mutedSoft} />
        </View>
      </View>

      {/* Tier 2: Total Allocated */}
      <View style={styles.bottomRow}>
        <Text style={styles.totalCaption}>Total</Text>
        <Text
          style={styles.totalAmount}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {formatCurrency(totalAmount, planCurrency, privacyMode)}
        </Text>
      </View>
    </ScalePressable>
  );
});

AllocationPlanCard.displayName = 'AllocationPlanCard';

const styles = StyleSheet.create({
  cardOuter: {
    marginBottom: 12,
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  leftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Palette.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  planTitle: {
    ...Typography.subheading,
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '600',
    color: Palette.ink,
  },
  planSubtitle: {
    ...Typography.caption,
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 3,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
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
    lineHeight: 12,
    fontWeight: '600',
    color: Palette.bodyStrong,
    includeFontPadding: false,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  totalCaption: {
    ...Typography.label,
    fontSize: 10.5,
    color: Palette.muted,
    flexShrink: 0,
  },
  totalAmount: {
    ...Typography.mono,
    fontSize: 17,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
});
