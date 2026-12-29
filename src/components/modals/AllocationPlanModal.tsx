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
import { Plus, Trash2, Check, X, Copy } from 'lucide-react-native';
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

const TEMPLATE_50_30_20 = {
  defaultTitle: 'Monthly Salary',
  items: [
    { label: 'Needs', pct: 50 },
    { label: 'Wants', pct: 30 },
    { label: 'Savings', pct: 20 },
  ],
};

const TEMPLATE_4_BUCKETS = {
  defaultTitle: 'Side Income',
  items: [
    { label: 'Fixed Bills', pct: 40 },
    { label: 'Emergency Fund', pct: 30 },
    { label: 'Investments', pct: 20 },
    { label: 'Personal', pct: 10 },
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
  const [planCurrency, setPlanCurrency] = useState<CurrencyType>(activeCurrency || 'IDR');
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

  const totalAllocated = rows.reduce((sum, r) => {
    const val = parseAmount(r.amountStr, planCurrency);
    return sum + (isNaN(val) ? 0 : val);
  }, 0);

  const applyTemplate = (
    defaultTitle: string,
    items: readonly { label: string; pct: number }[]
  ) => {
    AppHaptics.selection();
    if (!title.trim()) setTitle(defaultTitle);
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

  const filledRows = rows.filter(
    (r) => r.label.trim().length > 0 || r.amountStr.trim().length > 0
  );
  const validRows = filledRows.filter((r) => {
    const amt = parseAmount(r.amountStr, planCurrency);
    return r.label.trim().length > 0 && !isNaN(amt) && amt > 0;
  });
  const hasValidRow = validRows.length > 0;
  const canSave = !saving && !duplicating && !deleting && !!title.trim() && !!planCurrency && hasValidRow;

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
        'Fill description and amount (> 0) for each row.',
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
        subtitle={planCurrency === 'USD' ? '(USD)' : undefined}
        onClose={onClose}
        leadingIcon="close"
        rightAction={
          plan && onDuplicate ? (
            <TouchableOpacity
              style={styles.headerCircleBtn}
              onPress={handleDuplicateCurrentPlan}
              disabled={duplicating || saving || deleting}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Duplicate allocation plan"
            >
              {duplicating ? (
                <ActivityIndicator size="small" color={Palette.ink} />
              ) : (
                <Copy size={16} color={Palette.ink} strokeWidth={2} />
              )}
            </TouchableOpacity>
          ) : undefined
        }
      />

      <KeyboardSafeContainer
        extraBottomSpace={16}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Clean Total-First Hero */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <Text style={styles.heroEyebrow}>Total Allocation</Text>
            <Text style={styles.heroCount}>
              {validRows.length} {validRows.length === 1 ? 'item' : 'items'}
            </Text>
          </View>
          <Text
            style={styles.heroTotalValue}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.68}
          >
            {formatCurrency(totalAllocated, planCurrency, privacyMode)}
          </Text>
        </View>

        {/* Plan Name */}
        <View style={styles.titleCard}>
          <Text style={styles.microLabel}>Plan Name</Text>
          <StableTextInput
            style={styles.titleInput}
            value={title}
            onChangeText={setTitle}
            placeholder="e.g. Monthly Paycheck, Bonus Split"
            placeholderTextColor={Palette.mutedSoft}
            maxLength={50}
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
          />
        </View>

        {/* Minimal Preset Strip (Create mode only) */}
        {!plan ? (
          <View style={styles.presetRow}>
            <TouchableOpacity
              style={styles.presetChip}
              onPress={() => applyTemplate(TEMPLATE_50_30_20.defaultTitle, TEMPLATE_50_30_20.items)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Apply 50 30 20 template"
            >
              <Text style={styles.presetChipText}>50 / 30 / 20</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.presetChip}
              onPress={() => applyTemplate(TEMPLATE_4_BUCKETS.defaultTitle, TEMPLATE_4_BUCKETS.items)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Apply 4-bucket split template"
            >
              <Text style={styles.presetChipText}>4 Buckets</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Minimalist Open Allocation Rows */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Allocations</Text>
          <TouchableOpacity
            onPress={handleAddRow}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Add allocation row"
          >
            <Text style={styles.headerActionLink}>+ Add Row</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.rowsContainer}>
          {rows.map((row, idx) => {
            const isLast = idx === rows.length - 1;

            return (
              <View key={row.id}>
                <View style={styles.allocationRow}>
                  <StableTextInput
                    style={styles.rowLabelInput}
                    value={row.label}
                    onChangeText={(txt) => handleUpdateRowLabel(row.id, txt)}
                    placeholder={`Item ${idx + 1}`}
                    placeholderTextColor={Palette.mutedSoft}
                    maxLength={40}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />

                  <TouchableOpacity
                    style={styles.rowAmountTap}
                    onPress={() => {
                      AppHaptics.light();
                      Keyboard.dismiss();
                      setActiveAmountRowId(row.id);
                    }}
                    activeOpacity={0.72}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 4 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Set amount for ${row.label.trim() || `item ${idx + 1}`}`}
                  >
                    <Text
                      style={[
                        styles.rowAmountText,
                        !row.amountStr && styles.rowAmountPlaceholder,
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {privacyMode && row.amountStr
                        ? '••••••'
                        : row.amountStr
                          ? `${planCurrency === 'IDR' ? 'Rp ' : '$ '}${row.amountStr}`
                          : `${planCurrency === 'IDR' ? 'Rp ' : '$ '}0`}
                    </Text>
                  </TouchableOpacity>

                  {rows.length > 1 ? (
                    <TouchableOpacity
                      style={styles.removeRowBtn}
                      onPress={() => handleRemoveRow(row.id)}
                      hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${row.label.trim() || `item ${idx + 1}`}`}
                    >
                      <X size={15} color={Palette.mutedSoft} />
                    </TouchableOpacity>
                  ) : null}
                </View>
                {!isLast ? <View style={styles.rowDivider} /> : null}
              </View>
            );
          })}

          <TouchableOpacity
            style={styles.addRowFooterBtn}
            onPress={handleAddRow}
            activeOpacity={0.72}
            accessibilityRole="button"
            accessibilityLabel="Add another allocation row"
          >
            <Plus size={14} color={Palette.primary} strokeWidth={2.3} />
            <Text style={styles.addRowFooterText}>Add Allocation</Text>
          </TouchableOpacity>
        </View>

        {/* Progressive Disclosure Delete Plan */}
        {plan && onDelete ? (
          <TouchableOpacity
            style={[styles.deleteInlineRow, (deleting || saving || duplicating) && { opacity: 0.55 }]}
            onPress={handleDelete}
            disabled={deleting || saving || duplicating}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Delete allocation plan"
          >
            {deleting ? (
              <ActivityIndicator size="small" color={Palette.error} />
            ) : (
              <Trash2 size={15} color={Palette.error} />
            )}
            <Text style={styles.deleteInlineText}>
              {deleting ? 'Deleting...' : 'Delete Plan'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </KeyboardSafeContainer>

      {!isKeyboardVisible ? (
        <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <TouchableOpacity
            style={[styles.saveBtn, !canSave && styles.saveBtnDisabled]}
            onPress={handleSave}
            disabled={!canSave}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={plan ? 'Save allocation plan' : 'Create allocation plan'}
            accessibilityState={{ disabled: !canSave, busy: saving }}
          >
            {saving ? (
              <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
            ) : (
              <Check size={17} color={Palette.white} style={{ marginRight: 8 }} />
            )}
            <Text style={styles.saveBtnText}>
              {saving ? 'Saving...' : plan ? 'Save Plan' : 'Create Plan'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <AmountInputModal
        visible={Boolean(activeAmountRowId && activeRow)}
        title={lastActiveRow?.label.trim() || 'Allocation Amount'}
        subtitle={`Amount (${planCurrency})`}
        initialAmount={lastActiveRow?.amountStr || ''}
        privacyMode={privacyMode}
        currency={planCurrency}
        maxDigits={planMaxDigits}
        onConfirm={(formattedStr) => {
          if (activeAmountRowId) {
            handleUpdateRowAmount(activeAmountRowId, formattedStr);
          }
          setActiveAmountRowId(null);
        }}
        onClose={() => setActiveAmountRowId(null)}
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
  headerCircleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },

  /* ── Live Total-First Hero ─────────────────────────────────────────── */
  heroCard: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 18,
    marginBottom: 14,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  heroEyebrow: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  heroCount: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.mutedSoft,
  },
  heroTotalValue: {
    ...Typography.display,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: Palette.ink,
    includeFontPadding: false,
  },

  /* ── Title & Presets ───────────────────────────────────────────────── */
  titleCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 15,
    paddingVertical: 12,
    marginBottom: 14,
  },
  microLabel: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '600',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  titleInput: {
    ...Typography.subheading,
    fontSize: 15.5,
    fontWeight: '600',
    color: Palette.ink,
    paddingVertical: 3,
    paddingHorizontal: 0,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 18,
  },
  presetChip: {
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  presetChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '600',
    color: Palette.ink,
  },

  /* ── Allocation Rows ───────────────────────────────────────────────── */
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    ...Typography.subheading,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
  },
  headerActionLink: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
  },
  rowsContainer: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  allocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingVertical: 10,
    gap: 10,
  },
  rowLabelInput: {
    flex: 1,
    minWidth: 0,
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.ink,
    paddingVertical: 6,
    paddingHorizontal: 0,
  },
  rowAmountTap: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 88,
    maxWidth: '42%',
    paddingVertical: 7,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: Palette.canvas,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  rowAmountText: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  rowAmountPlaceholder: {
    color: Palette.mutedSoft,
  },
  removeRowBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
  },
  addRowFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
  },
  addRowFooterText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.primary,
  },

  /* ── Progressive Disclosure Delete ─────────────────────────────────── */
  deleteInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: `${Palette.error}26`,
    backgroundColor: Palette.white,
  },
  deleteInlineText: {
    ...Typography.caption,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.error,
  },

  /* ── Sticky Footer ─────────────────────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 14,
    minHeight: 50,
    paddingVertical: 14,
  },
  saveBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  saveBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
