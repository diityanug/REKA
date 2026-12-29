import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Layers, ChevronRight } from 'lucide-react-native';
import { Palette, Typography } from '../theme/tokens';
import { AllocationPlan, CurrencyType } from '../types';
import { formatCurrency } from '../utils/formatters';
import { AppHaptics } from '../utils/haptics';

interface AllocationPlanCardProps {
  plan: AllocationPlan;
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  isLast?: boolean;
  onPress: (plan: AllocationPlan) => void;
  onEdit?: (plan: AllocationPlan) => void;
}

export const AllocationPlanCard = React.memo<AllocationPlanCardProps>(({
  plan,
  activeCurrency,
  privacyMode,
  isLast = false,
  onPress,
  onEdit,
}) => {
  const planCurrency = plan.currency || activeCurrency;
  const items = plan.items || [];
  const totalAmount = items.reduce((sum, it) => sum + (it.amount || 0), 0);
  const bucketCountLabel = `${items.length} ${items.length === 1 ? 'bucket' : 'buckets'}`;
  const subLabel = planCurrency === 'USD' ? `${bucketCountLabel} · USD` : bucketCountLabel;

  return (
    <View>
      <TouchableOpacity
        style={styles.row}
        activeOpacity={0.62}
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
        accessibilityLabel={`${plan.title}, ${bucketCountLabel}`}
        accessibilityHint={onEdit ? 'Tap to view breakdown, long press to edit' : 'Tap to view breakdown'}
      >
        <View style={styles.iconCircle}>
          <Layers size={18} color={Palette.primary} />
        </View>

        <View style={styles.textCol}>
          <Text style={styles.title} numberOfLines={1}>
            {plan.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {subLabel}
          </Text>
        </View>

        <View style={styles.rightCol}>
          <Text
            style={styles.amount}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.78}
          >
            {formatCurrency(totalAmount, planCurrency, privacyMode)}
          </Text>
          <ChevronRight size={15} color={Palette.mutedSoft} style={styles.chevron} />
        </View>
      </TouchableOpacity>
      {!isLast ? <View style={styles.insetDivider} /> : null}
    </View>
  );
});

AllocationPlanCard.displayName = 'AllocationPlanCard';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    minHeight: 68,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Palette.tintExpense,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
    flexShrink: 0,
  },
  textCol: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
    justifyContent: 'center',
  },
  title: {
    ...Typography.subheading,
    fontSize: 14.5,
    lineHeight: 20,
    fontWeight: '600',
    color: Palette.ink,
  },
  subtitle: {
    ...Typography.caption,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: Palette.muted,
    marginTop: 3,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    flexShrink: 0,
    maxWidth: '45%',
  },
  amount: {
    ...Typography.mono,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: Palette.ink,
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  chevron: {
    marginLeft: 6,
    flexShrink: 0,
  },
  insetDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
    marginLeft: 54,
  },
});
