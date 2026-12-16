import React, { useState, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Plus, Trash2, Check, Layers, Edit3, Copy } from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { CurrencyType, AllocationPlan, AllocationItem } from '../../types';
import {
  formatCurrency,
  parseAmount,
  formatCurrencyInput,
  formatCurrencyNumberForInput,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { AmountInputModal } from './AmountInputModal';
import { BottomSheetModal } from '../BottomSheetModal';
import { CustomAlertModal } from '../CustomAlertModal';

interface AllocationPlanModalProps {
  visible: boolean;
  activeCurrency: CurrencyType;
  plan: AllocationPlan | null;
  privacyMode?: boolean;
  onSave: (plan: AllocationPlan) => void | Promise<void>;
  onDuplicate?: (plan: AllocationPlan) => void | Promise<void>;
  onDelete?: (planId: string) => void | Promise<void>;
  onClose: () => void;
}

interface DraftRow {
  id: string;
  label: string;
  amountStr: string;
}

// Percentage templates: amounts are derived from the current total when one exists.
const TEMPLATE_50_30_20 = {
  defaultTitle: 'Monthly Salary',
  items: [
    { label: 'Needs (50%)', pct: 50 },
    { label: 'Wants (30%)', pct: 30 },
    { label: 'Savings (20%)', pct: 20 },
  ],
};

const TEMPLATE_4_BUCKETS = {
  defaultTitle: 'Side Income',
  items: [
    { label: 'Fixed Bills (40%)', pct: 40 },
    { label: 'Emergency Fund (30%)', pct: 30 },
    { label: 'Investments (20%)', pct: 20 },
    { label: 'Personal (10%)', pct: 10 },
  ],
};

export const AllocationPlanModal: React.FC<AllocationPlanModalProps> = ({
  visible,
  activeCurrency,
  plan,
  privacyMode = false,
  onSave,
  onDuplicate,
  onDelete,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const [title, setTitle] = useState<string>('');
  const [planCurrency, setPlanCurrency] = useState<CurrencyType>(activeCurrency);
  const [rows, setRows] = useState<DraftRow[]>([
    { id: '1', label: '', amountStr: '' },
  ]);
  const [activeAmountRowId, setActiveAmountRowId] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [duplicating, setDuplicating] = useState<boolean>(false);
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const activeRow = useMemo(() => {
    return rows.find((r) => r.id === activeAmountRowId) || null;
  }, [rows, activeAmountRowId]);
  const lastActiveRow = useLastDefined(activeRow);

  // Sync only when modal opens (never while saving or closing)
  useSyncOnChange([visible], () => {
    if (visible) {
      setActiveAmountRowId(null);
      if (plan) {
        const initCurr: CurrencyType = plan.currency || activeCurrency;
        const initMaxDigits = initCurr === 'IDR' ? 13 : 9;
        setTitle(plan.title);
        setPlanCurrency(initCurr);
        if (plan.items && plan.items.length > 0) {
          setRows(
            plan.items.map((it) => ({
              id: it.id,
              label: it.label,
              amountStr: it.amount > 0 ? formatCurrencyNumberForInput(it.amount, initCurr, initMaxDigits) : '',
            }))
          );
        } else {
          setRows([{ id: '1', label: '', amountStr: '' }]);
        }
      } else {
        setTitle('');
        setPlanCurrency(activeCurrency || 'IDR');
        setRows([
          { id: '1', label: '', amountStr: '' },
          { id: '2', label: '', amountStr: '' },
        ]);
      }
    }
  });

  const planMaxDigits = planCurrency === 'IDR' ? 13 : 9;

  const handleChangePlanCurrency = (nextCurrency: CurrencyType) => {
    if (nextCurrency === planCurrency) return;
    AppHaptics.selection();
    const nextMaxDigits = nextCurrency === 'IDR' ? 13 : 9;
    setRows((prev) =>
      prev.map((r) => {
        if (!r.amountStr.trim()) return r;
        const parsed = parseAmount(r.amountStr, planCurrency);
        if (isNaN(parsed) || parsed <= 0) return { ...r, amountStr: '' };
        const normalizedVal = nextCurrency === 'IDR' ? Math.round(parsed) : parsed;
        return {
          ...r,
          amountStr: formatCurrencyNumberForInput(normalizedVal, nextCurrency, nextMaxDigits),
        };
      })
    );
    setPlanCurrency(nextCurrency);
  };

  const handleAddRow = () => {
    AppHaptics.selection();
    setRows((prev) => [
      ...prev,
      { id: Date.now().toString() + Math.random().toString(36).slice(2, 6), label: '', amountStr: '' },
    ]);
  };

  const handleRemoveRow = (id: string) => {
    AppHaptics.light();
    setRows((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((r) => r.id !== id);
    });
  };

  const handleDuplicateRow = (id: string) => {
    AppHaptics.selection();
    setRows((prev) => {
      const targetIndex = prev.findIndex((r) => r.id === id);
      if (targetIndex === -1) return prev;
      const targetRow = prev[targetIndex];
      const newRow: DraftRow = {
        id: Date.now().toString() + Math.random().toString(36).slice(2, 6),
        label: targetRow.label,
        amountStr: targetRow.amountStr,
      };
      const next = [...prev];
      next.splice(targetIndex + 1, 0, newRow);
      return next;
    });
  };

  const handleUpdateRowLabel = (id: string, text: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, label: text } : r))
    );
  };

  const handleUpdateRowAmount = (id: string, text: string) => {
    const integerDigits =
      planCurrency === 'IDR'
        ? text.replace(/\D/g, '')
        : text.split('.')[0].replace(/\D/g, '');
    if (integerDigits.length > planMaxDigits) {
      return;
    }
    const formatted = formatCurrencyInput(text, planCurrency, planMaxDigits);
    setRows((prev) => {
      const current = prev.find((r) => r.id === id);
      if (current && current.amountStr === formatted) {
        return prev;
      }
      return prev.map((r) => (r.id === id ? { ...r, amountStr: formatted } : r));
    });
  };

  const applyTemplate = (
    defaultTitle: string,
    items: readonly { label: string; pct: number }[]
  ) => {
    AppHaptics.selection();
    if (!title.trim()) setTitle(defaultTitle);
    // Fill from the total that is on screen right now, if there is one.
    const base = totalAllocated;
    setRows(
      items.map((it, idx) => ({
        id: String(idx + 1),
        label: it.label,
        amountStr:
          base > 0
            ? formatCurrencyNumberForInput(
                planCurrency === 'USD'
                  ? Math.round(base * it.pct) / 100
                  : Math.round((base * it.pct) / 100),
                planCurrency,
                planMaxDigits
              )
            : '',
      }))
    );
  };

  const totalAllocated = rows.reduce((sum, r) => {
    const val = parseAmount(r.amountStr, planCurrency);
    return sum + (isNaN(val) ? 0 : val);
  }, 0);

  // Blank draft rows are not part of the plan.
  const filledRows = rows.filter(
    (r) => r.label.trim().length > 0 || r.amountStr.trim().length > 0
  );
  const validRows = filledRows.filter((r) => {
    const amt = parseAmount(r.amountStr, planCurrency);
    return r.label.trim().length > 0 && !isNaN(amt) && amt > 0;
  });
  const hasValidRow = validRows.length > 0;
  const canSave = !saving && !duplicating && !!title.trim() && !!planCurrency && hasValidRow;

  const handleSave = async () => {
    if (!canSave) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      showAlert('Missing Title', 'Please enter a name for this income allocation (e.g. Primary Salary, Freelance).', undefined, 'warning');
      return;
    }

    const hasIncompleteRow = filledRows.some((r) => {
      const amt = parseAmount(r.amountStr, planCurrency);
      return !r.label.trim() || isNaN(amt) || amt <= 0;
    });
    if (hasIncompleteRow || validRows.length === 0) {
      showAlert(
        'Incomplete Allocation Row',
        'Every filled row needs both a description and an amount greater than 0. Fill in missing fields or remove extra rows.',
        undefined,
        'warning'
      );
      return;
    }

    const validItems: AllocationItem[] = validRows.map((r) => ({
      id: r.id,
      label: r.label.trim(),
      amount: parseAmount(r.amountStr, planCurrency),
    }));

    if (validItems.length === 0) {
      showAlert('Missing Allocations', 'Please add at least one allocation row with a description.', undefined, 'warning');
      return;
    }

    AppHaptics.heavy();
    Keyboard.dismiss();

    const planToSave: AllocationPlan = {
      id: plan ? plan.id : `plan_${Date.now()}`,
      title: trimmedTitle,
      currency: planCurrency,
      items: validItems,
    };

    setSaving(true);
    try {
      await onSave(planToSave);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    if (!plan || !onDelete || deleting) return;
    showAlert(
      'Delete Allocation Plan',
      `Delete "${plan.title}"? This allocation breakdown will be removed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Plan',
          style: 'destructive',
          onPress: async () => {
            if (deleting) return;
            AppHaptics.light();
            setDeleting(true);
            try {
              await onDelete(plan.id);
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
      'confirm'
    );
  };

  const handleDuplicateCurrentPlan = async () => {
    if (!plan || !onDuplicate || duplicating || saving) return;
    const trimmedTitle = title.trim() || plan.title;
    const validItems: AllocationItem[] = validRows.map((r) => ({
      id: r.id,
      label: r.label.trim(),
      amount: parseAmount(r.amountStr, planCurrency),
    }));

    const currentPlanSnapshot: AllocationPlan = {
      id: plan.id,
      title: trimmedTitle,
      currency: planCurrency,
      items: validItems.length > 0 ? validItems : (plan.items || []),
    };

    AppHaptics.heavy();
    setDuplicating(true);
    try {
      await onDuplicate(currentPlanSnapshot);
    } finally {
      setDuplicating(false);
    }
  };

  return (
    <BottomSheetModal
      visible={visible}
      onClose={onClose}
      fullPage={true}
    >
      <ModalHeader
        title={plan ? 'Edit Allocation Plan' : 'New Allocation Plan'}
        subtitle={`(${planCurrency})`}
        onClose={onClose}
        leadingIcon="close"
      />

          <KeyboardSafeContainer extraBottomSpace={28}>
            {/* Plan Title */}
            <Text style={styles.sectionTitle}>
              Name <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.titleInputWrap}>
              <Layers size={17} color={Palette.primary} style={{ marginRight: 8 }} />
              <StableTextInput
                style={styles.titleInput}
                placeholder="e.g. Primary Salary, Freelance Projects"
                placeholderTextColor={Palette.muted}
                value={title}
                onChangeText={setTitle}
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                maxLength={40}
              />
            </View>

            {/* Currency Selector */}
            <Text style={styles.sectionTitle}>
              Currency <Text style={styles.requiredStar}>*</Text>
            </Text>
            <View style={styles.currencyToggleRow}>
              <TouchableOpacity
                style={[
                  styles.currencyOptionBtn,
                  planCurrency === 'IDR' && styles.currencyOptionBtnActive,
                ]}
                onPress={() => handleChangePlanCurrency('IDR')}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.currencyOptionText,
                    planCurrency === 'IDR' && styles.currencyOptionTextActive,
                  ]}
                >
                  IDR (Rp)
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.currencyOptionBtn,
                  planCurrency === 'USD' && styles.currencyOptionBtnActive,
                ]}
                onPress={() => handleChangePlanCurrency('USD')}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.currencyOptionText,
                    planCurrency === 'USD' && styles.currencyOptionTextActive,
                  ]}
                >
                  USD ($)
                </Text>
              </TouchableOpacity>
            </View>

            {/* Quick Templates */}
            <View style={styles.templateRow}>
              <TouchableOpacity
                style={styles.templateChip}
                onPress={() =>
                  applyTemplate(TEMPLATE_50_30_20.defaultTitle, TEMPLATE_50_30_20.items)
                }
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Apply 50 30 20 percentage template"
              >
                <Text style={styles.templateChipText}>+ 50/30/20 Rule</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.templateChip}
                onPress={() =>
                  applyTemplate(TEMPLATE_4_BUCKETS.defaultTitle, TEMPLATE_4_BUCKETS.items)
                }
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Apply 4 buckets percentage template"
              >
                <Text style={styles.templateChipText}>+ 4 Buckets Rule</Text>
              </TouchableOpacity>
            </View>

            {/* Column Headers */}
            <View style={styles.tableHeaderRow}>
              <Text style={[styles.colHeader, { flex: 1.1 }]}>
                DESCRIPTION <Text style={styles.requiredStar}>*</Text>
              </Text>
              <Text style={[styles.colHeader, { flex: 1.1, textAlign: 'right', paddingRight: 60 }]}>
                AMOUNT <Text style={styles.requiredStar}>*</Text>
              </Text>
            </View>

            {/* Dynamic Rows */}
            {rows.map((row) => (
              <View key={row.id} style={styles.allocationRow}>
                <View style={styles.leftColInputWrap}>
                  <StableTextInput
                    style={styles.leftInput}
                    placeholder="e.g. Rent"
                    maxLength={20}
                    placeholderTextColor={Palette.muted}
                    value={row.label}
                    onChangeText={(t) => handleUpdateRowLabel(row.id, t)}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />
                </View>

                <TouchableOpacity
                  style={styles.rightColInputWrap}
                  onPress={() => {
                    AppHaptics.light();
                    Keyboard.dismiss();
                    setActiveAmountRowId(row.id);
                  }}
                  activeOpacity={0.75}
                >
                  {!(privacyMode && row.amountStr) && (
                    <Text style={styles.currencyPrefixText}>
                      {planCurrency === 'IDR' ? 'Rp' : '$'}
                    </Text>
                  )}
                  <Text
                    style={[
                      styles.rightAmountText,
                      !row.amountStr && styles.rightAmountPlaceholder,
                    ]}
                    numberOfLines={1}
                  >
                    {privacyMode && row.amountStr ? '••••••' : (row.amountStr || '0')}
                  </Text>
                  <Edit3 size={13} color={Palette.muted} style={{ marginLeft: 6 }} />
                </TouchableOpacity>

                <View style={styles.rowActions}>
                  <TouchableOpacity
                    style={styles.actionRowBtn}
                    onPress={() => handleDuplicateRow(row.id)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Duplicate row"
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  >
                    <Copy size={15} color={Palette.muted} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.actionRowBtn,
                      rows.length <= 1 && { opacity: 0.3 },
                    ]}
                    onPress={() => handleRemoveRow(row.id)}
                    disabled={rows.length <= 1}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Delete row"
                    hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  >
                    <Trash2 size={15} color={rows.length > 1 ? Palette.error : Palette.muted} />
                  </TouchableOpacity>
                </View>
              </View>
            ))}

            {/* Add Row Button */}
            <TouchableOpacity
              style={styles.addRowBtn}
              onPress={handleAddRow}
              activeOpacity={0.8}
            >
              <Plus size={16} color={Palette.primary} style={{ marginRight: 6 }} />
              <Text style={styles.addRowBtnText}>Add Allocation Row</Text>
            </TouchableOpacity>

            {/* Total Allocated Card */}
            <View style={styles.totalCard}>
              <Text style={styles.totalLabel}>
                Total Allocated ({validRows.length} {validRows.length === 1 ? 'item' : 'items'}):
              </Text>
              <Text style={styles.totalValue}>
                {formatCurrency(totalAllocated, planCurrency, privacyMode)}
              </Text>
            </View>
          </KeyboardSafeContainer>

          {/* Sticky Action Footer */}
          {!isKeyboardVisible && (
            <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
              <TouchableOpacity
                style={[styles.saveBtn, !canSave && { opacity: 0.5 }]}
                onPress={handleSave}
                disabled={!canSave}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Save plan"
                accessibilityState={{ disabled: !canSave, busy: saving }}
              >
                {saving ? (
                  <>
                    <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
                    <Text style={styles.saveBtnText}>Saving...</Text>
                  </>
                ) : (
                  <>
                    <Check size={18} color={Palette.white} style={{ marginRight: 8 }} />
                    <Text style={styles.saveBtnText}>Save Plan</Text>
                  </>
                )}
              </TouchableOpacity>

              {plan && (onDuplicate || onDelete) && (
                <View style={styles.secondaryFooterRow}>
                  {onDuplicate && (
                    <TouchableOpacity
                      style={[styles.secondaryActionBtn, styles.duplicatePlanBtn, duplicating && { opacity: 0.6 }]}
                      onPress={handleDuplicateCurrentPlan}
                      disabled={duplicating || saving}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Duplicate this plan"
                    >
                      {duplicating ? (
                        <ActivityIndicator size="small" color={Palette.ink} />
                      ) : (
                        <>
                          <Copy size={15} color={Palette.ink} style={{ marginRight: 6 }} />
                          <Text style={styles.duplicatePlanBtnText}>Duplicate Plan</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}

                  {onDelete && (
                    <TouchableOpacity
                      style={[styles.secondaryActionBtn, styles.deletePlanBtn, deleting && { opacity: 0.6 }]}
                      onPress={handleDelete}
                      disabled={deleting || saving || duplicating}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Delete this plan"
                    >
                      {deleting ? (
                        <ActivityIndicator size="small" color={Palette.error} />
                      ) : (
                        <>
                          <Trash2 size={15} color={Palette.error} style={{ marginRight: 6 }} />
                          <Text style={styles.deletePlanBtnText}>Delete Plan</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>
          )}

      {/* Dedicated Numeric Keypad Modal for setting row amount (Max 9 Digits, Zero Flicker) */}
      <AmountInputModal
        visible={!!activeAmountRowId}
        title="Set Allocation Amount"
        subtitle={lastActiveRow ? `For "${lastActiveRow.label || 'Allocation Item'}"` : undefined}
        initialAmount={lastActiveRow ? lastActiveRow.amountStr : ''}
        currency={planCurrency}
        maxDigits={planMaxDigits}
        allowZero
        onConfirm={(formatted) => {
          if (activeAmountRowId) {
            handleUpdateRowAmount(activeAmountRowId, formatted);
          }
          setActiveAmountRowId(null);
        }}
        onClose={() => setActiveAmountRowId(null)}
      />

      {/* Custom Alert Modal for Allocation Plan */}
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
  sectionTitle: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  requiredStar: {
    color: Palette.primary,
    fontWeight: '700',
  },
  titleInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  titleInput: {
    ...Typography.body,
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
    paddingVertical: 11,
  },
  currencyToggleRow: {
    flexDirection: 'row',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: Palette.hairline,
    marginBottom: 12,
  },
  currencyOptionBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyOptionBtnActive: {
    backgroundColor: Palette.white,
    shadowColor: Palette.ink,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  currencyOptionText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.muted,
  },
  currencyOptionTextActive: {
    color: Palette.ink,
    fontWeight: '700',
  },
  templateRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  templateChip: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  templateChipText: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.primary,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    marginBottom: 8,
  },
  colHeader: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.muted,
    letterSpacing: 0.4,
  },
  allocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  leftColInputWrap: {
    flex: 1.1,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 10,
  },
  leftInput: {
    ...Typography.body,
    fontSize: 13,
    color: Palette.ink,
    paddingVertical: 9,
  },
  rightColInputWrap: {
    flex: 1.1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  currencyPrefixText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.muted,
    marginRight: 4,
  },
  rightAmountText: {
    ...Typography.body,
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: Palette.ink,
    textAlign: 'right',
  },
  rightAmountPlaceholder: {
    color: Palette.muted,
    fontWeight: '400',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  actionRowBtn: {
    width: 28,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FDF0ED',
    borderRadius: 12,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: '#F9DED7',
    borderStyle: 'dashed',
    marginTop: 4,
    marginBottom: 16,
  },
  addRowBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
  },
  totalCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    marginBottom: 10,
  },
  totalLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.muted,
  },
  totalValue: {
    ...Typography.heading,
    fontSize: 16,
    fontWeight: '700',
    color: Palette.ink,
  },
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.white,
    gap: 8,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 14,
    paddingVertical: 13,
  },
  saveBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
  secondaryFooterRow: {
    flexDirection: 'row',
    gap: 10,
  },
  secondaryActionBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 11,
    borderWidth: 1,
  },
  duplicatePlanBtn: {
    backgroundColor: Palette.surfaceSoft,
    borderColor: Palette.hairline,
  },
  duplicatePlanBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.ink,
  },
  deletePlanBtn: {
    backgroundColor: '#FEF8F8',
    borderColor: '#F8D7DA',
  },
  deletePlanBtnText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.error,
  },
});
