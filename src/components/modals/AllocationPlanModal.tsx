import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import { StableTextInput } from '../StableTextInput';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Trash2, Check, X, Copy, GripVertical } from 'lucide-react-native';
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

const ROW_HEIGHT = 52;
const ROW_STRIDE = ROW_HEIGHT;
const SHIFT_DURATION = 180;
const SETTLE_DURATION = 180;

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

export function moveAllocationRow<T>(
  list: readonly T[],
  fromIndex: number,
  toIndex: number
): T[] {
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    fromIndex >= list.length ||
    toIndex < 0 ||
    toIndex >= list.length ||
    fromIndex === toIndex
  ) {
    return [...list];
  }
  const next = [...list];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

function createPositionMap(ids: readonly string[]): Record<string, Animated.Value> {
  const map: Record<string, Animated.Value> = {};
  ids.forEach((id, idx) => {
    map[id] = new Animated.Value(idx * ROW_STRIDE);
  });
  return map;
}

function animateTo(value: Animated.Value, toValue: number, duration: number) {
  return Animated.timing(value, {
    toValue,
    duration,
    easing: Easing.out(Easing.cubic),
    useNativeDriver: true,
  });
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

interface DraggableAllocationRowProps {
  row: DraftRow;
  slotIndex: number;
  totalCount: number;
  planCurrency: CurrencyType;
  privacyMode: boolean;
  isActive: boolean;
  isDraggingAny: boolean;
  positionY: Animated.Value;
  dragScale: Animated.Value;
  onUpdateLabel: (id: string, text: string) => void;
  onPressAmount: (id: string) => void;
  onRemove: (id: string) => void;
  onDragStart: (id: string) => void;
  onDragMove: (id: string, dy: number) => void;
  onDragRelease: (id: string) => void;
}

/**
 * Absolutely positioned row driven only by its own native `positionY`.
 * Keeping React render order stable during and after drags eliminates post-drop flicker.
 */
const DraggableAllocationRow: React.FC<DraggableAllocationRowProps> = React.memo(({
  row,
  slotIndex,
  totalCount,
  planCurrency,
  privacyMode,
  isActive,
  isDraggingAny,
  positionY,
  dragScale,
  onUpdateLabel,
  onPressAmount,
  onRemove,
  onDragStart,
  onDragMove,
  onDragRelease,
}) => {
  const canReorder = totalCount > 1;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canReorder,
        onMoveShouldSetPanResponder: () => canReorder,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => onDragStart(row.id),
        onPanResponderMove: (_, g) => onDragMove(row.id, g.dy),
        onPanResponderRelease: () => onDragRelease(row.id),
        onPanResponderTerminate: () => onDragRelease(row.id),
      }),
    [canReorder, row.id, onDragStart, onDragMove, onDragRelease]
  );

  const isLast = slotIndex === totalCount - 1;

  return (
    <Animated.View
      style={[
        styles.allocationRow,
        isActive && styles.allocationRowDragging,
        {
          zIndex: isActive ? 999 : 1,
          elevation: isActive ? 8 : 0,
          transform: [
            { translateY: positionY },
            { scale: isActive ? dragScale : 1 },
          ],
        },
      ]}
    >
      {canReorder ? (
        <View
          {...panResponder.panHandlers}
          style={[styles.dragHandleBox, isActive && styles.dragHandleBoxActive]}
          hitSlop={{ top: 10, bottom: 10, left: 16, right: 12 }}
          accessibilityRole="adjustable"
          accessibilityLabel={`Reorder ${row.label.trim() || `item ${slotIndex + 1}`}, position ${slotIndex + 1} of ${totalCount}`}
          accessibilityHint="Press and hold, then drag up or down to reorder"
        >
          <GripVertical
            size={16}
            color={isActive ? Palette.white : Palette.mutedSoft}
            strokeWidth={2}
          />
        </View>
      ) : null}

      <StableTextInput
        style={styles.rowLabelInput}
        value={row.label}
        onChangeText={(txt) => onUpdateLabel(row.id, txt)}
        placeholder={`Item ${slotIndex + 1}`}
        placeholderTextColor={Palette.mutedSoft}
        maxLength={40}
        editable={!isDraggingAny}
        returnKeyType="done"
        onSubmitEditing={Keyboard.dismiss}
      />

      <TouchableOpacity
        style={styles.rowAmountTap}
        onPress={() => onPressAmount(row.id)}
        disabled={isDraggingAny}
        activeOpacity={0.72}
        hitSlop={{ top: 8, bottom: 8, left: 6, right: 4 }}
        accessibilityRole="button"
        accessibilityLabel={`Set amount for ${row.label.trim() || `item ${slotIndex + 1}`}`}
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

      {canReorder ? (
        <TouchableOpacity
          style={styles.removeRowBtn}
          onPress={() => onRemove(row.id)}
          disabled={isDraggingAny}
          hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${row.label.trim() || `item ${slotIndex + 1}`}`}
        >
          <X size={14} color={Palette.mutedSoft} />
        </TouchableOpacity>
      ) : null}

      {!isActive && !isLast ? <View style={styles.rowDivider} /> : null}
    </Animated.View>
  );
});
DraggableAllocationRow.displayName = 'DraggableAllocationRow';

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
  const [renderIds, setRenderIds] = useState<string[]>(['1']);
  const [positions, setPositions] = useState<Record<string, Animated.Value>>(() =>
    createPositionMap(['1'])
  );
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [dragScale] = useState(() => new Animated.Value(1));
  const [activeAmountRowId, setActiveAmountRowId] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [duplicating, setDuplicating] = useState<boolean>(false);
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const orderRef = useRef<string[]>(['1']);
  const positionsRef = useRef<Record<string, Animated.Value>>({});
  const dragRef = useRef<{ id: string; startSlot: number; hoverSlot: number } | null>(null);
  const settlingRef = useRef<boolean>(false);

  const activeRow = useMemo(() => {
    return rows.find((r) => r.id === activeAmountRowId) || null;
  }, [rows, activeAmountRowId]);
  const lastActiveRow = useLastDefined(activeRow);

  const rowById = useMemo(() => {
    const map: Record<string, DraftRow> = {};
    rows.forEach((r) => {
      map[r.id] = r;
    });
    return map;
  }, [rows]);

  const slotOf = useMemo(() => {
    const map: Record<string, number> = {};
    rows.forEach((r, idx) => {
      map[r.id] = idx;
    });
    return map;
  }, [rows]);

  useSyncOnChange([visible], () => {
    if (visible) {
      setActiveAmountRowId(null);
      setActiveDragId(null);
      if (plan) {
        const initCurr: CurrencyType = plan.currency || activeCurrency;
        const initMaxDigits = initCurr === 'IDR' ? 13 : 9;
        setTitle(plan.title);
        setPlanCurrency(initCurr);
        if (plan.items && plan.items.length > 0) {
          const seenIds = new Set<string>();
          const initRows = plan.items.map((it, idx) => {
            let safeId = it.id || `item_${idx + 1}`;
            if (seenIds.has(safeId)) {
              safeId = `${safeId}_${idx + 1}`;
            }
            seenIds.add(safeId);
            return {
              id: safeId,
              label: it.label,
              amountStr:
                it.amount > 0
                  ? formatCurrencyNumberForInput(it.amount, initCurr, initMaxDigits)
                  : '',
            };
          });
          const initIds = initRows.map((r) => r.id);
          setRows(initRows);
          setRenderIds(initIds);
          setPositions(createPositionMap(initIds));
        } else {
          const fallbackRows = [{ id: '1', label: '', amountStr: '' }];
          setRows(fallbackRows);
          setRenderIds(['1']);
          setPositions(createPositionMap(['1']));
        }
      } else {
        setTitle('');
        setPlanCurrency(activeCurrency || 'IDR');
        const blankRows = [
          { id: '1', label: '', amountStr: '' },
          { id: '2', label: '', amountStr: '' },
        ];
        setRows(blankRows);
        setRenderIds(['1', '2']);
        setPositions(createPositionMap(['1', '2']));
      }
    }
  });

  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);

  useEffect(() => {
    if (!dragRef.current && !settlingRef.current) {
      orderRef.current = rows.map((r) => r.id);
    }
  }, [rows]);

  useEffect(() => {
    if (!visible) {
      dragRef.current = null;
      settlingRef.current = false;
      dragScale.stopAnimation();
      dragScale.setValue(1);
    }
  }, [visible, dragScale]);

  const planMaxDigits = planCurrency === 'IDR' ? 13 : 9;

  const handleAddRow = () => {
    if (dragRef.current || settlingRef.current) return;
    AppHaptics.selection();
    const nextId = Date.now().toString() + Math.random().toString(36).slice(2, 6);
    const nextIndex = orderRef.current.length;
    const nextPos = new Animated.Value(nextIndex * ROW_STRIDE);
    orderRef.current = [...orderRef.current, nextId];
    positionsRef.current = { ...positionsRef.current, [nextId]: nextPos };
    setPositions((prev) => ({ ...prev, [nextId]: nextPos }));
    setRenderIds((prev) => [...prev, nextId]);
    setRows((prev) => [...prev, { id: nextId, label: '', amountStr: '' }]);
  };

  const handleRemoveRow = useCallback((id: string) => {
    if (dragRef.current || settlingRef.current) return;
    if (orderRef.current.length <= 1) return;
    AppHaptics.light();
    setActiveAmountRowId((curr) => (curr === id ? null : curr));

    const nextOrder = orderRef.current.filter((rid) => rid !== id);
    orderRef.current = nextOrder;
    const nextPosMap = { ...positionsRef.current };
    delete nextPosMap[id];
    positionsRef.current = nextPosMap;

    nextOrder.forEach((rid, slot) => {
      const v = nextPosMap[rid];
      if (v) animateTo(v, slot * ROW_STRIDE, SHIFT_DURATION).start();
    });

    setPositions(nextPosMap);
    setRenderIds((prev) => prev.filter((rid) => rid !== id));
    setRows((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handleDragStart = useCallback(
    (id: string) => {
      if (settlingRef.current || orderRef.current.length <= 1) return;
      const startSlot = orderRef.current.indexOf(id);
      if (startSlot < 0) return;
      Keyboard.dismiss();
      dragRef.current = { id, startSlot, hoverSlot: startSlot };
      AppHaptics.medium();
      setActiveDragId(id);
      Animated.spring(dragScale, {
        toValue: 1.02,
        friction: 7,
        tension: 220,
        useNativeDriver: true,
      }).start();
    },
    [dragScale]
  );

  const handleDragMove = useCallback((id: string, dy: number) => {
    const drag = dragRef.current;
    if (!drag || drag.id !== id) return;
    const order = orderRef.current;
    const pos = positionsRef.current;
    const maxSlot = order.length - 1;

    const minY = 0;
    const maxY = maxSlot * ROW_STRIDE;
    const rawY = drag.startSlot * ROW_STRIDE + dy;
    const y = Math.max(minY - 16, Math.min(maxY + 16, rawY));
    pos[id]?.setValue(y);

    const hover = Math.max(0, Math.min(maxSlot, Math.round(y / ROW_STRIDE)));
    if (hover === drag.hoverSlot) return;
    drag.hoverSlot = hover;
    AppHaptics.selection();

    const tentative = moveAllocationRow(order, drag.startSlot, hover);
    tentative.forEach((otherId, slot) => {
      if (otherId === id) return;
      const v = pos[otherId];
      if (v) animateTo(v, slot * ROW_STRIDE, SHIFT_DURATION).start();
    });
  }, []);

  const handleDragRelease = useCallback(
    (id: string) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== id) return;
      dragRef.current = null;
      settlingRef.current = true;

      const { startSlot, hoverSlot } = drag;
      const finalOrder = moveAllocationRow(orderRef.current, startSlot, hoverSlot);
      orderRef.current = finalOrder;
      const pos = positionsRef.current;

      if (startSlot !== hoverSlot) {
        setRows((prev) => {
          const byId = new Map(prev.map((r) => [r.id, r]));
          const reordered = finalOrder
            .map((rid) => byId.get(rid))
            .filter((r): r is DraftRow => Boolean(r));
          return reordered.length === prev.length ? reordered : prev;
        });
      }

      finalOrder.forEach((otherId, slot) => {
        if (otherId === id) return;
        const v = pos[otherId];
        if (v) animateTo(v, slot * ROW_STRIDE, SHIFT_DURATION).start();
      });

      const activePos = pos[id];
      const settleAnims: Animated.CompositeAnimation[] = [
        animateTo(dragScale, 1, SETTLE_DURATION),
      ];
      if (activePos) {
        settleAnims.unshift(animateTo(activePos, hoverSlot * ROW_STRIDE, SETTLE_DURATION));
      }

      Animated.parallel(settleAnims).start(() => {
        settlingRef.current = false;
        setActiveDragId(null);
        if (startSlot !== hoverSlot) {
          AppHaptics.selection();
        }
      });
    },
    [dragScale]
  );

  const handleUpdateRowLabel = useCallback((id: string, text: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, label: text } : r))
    );
  }, []);

  const handleOpenRowAmount = useCallback((id: string) => {
    if (dragRef.current || settlingRef.current) return;
    AppHaptics.light();
    Keyboard.dismiss();
    setActiveAmountRowId(id);
  }, []);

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
    if (dragRef.current || settlingRef.current) return;
    AppHaptics.selection();
    if (!title.trim()) setTitle(defaultTitle);
    const base = totalAllocated;
    const stamp = Date.now().toString(36);
    const nextRows: DraftRow[] = items.map((it, idx) => ({
      id: `tpl_${stamp}_${idx + 1}`,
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
    }));
    const nextIds = nextRows.map((r) => r.id);
    const nextPosMap = createPositionMap(nextIds);
    orderRef.current = nextIds;
    positionsRef.current = nextPosMap;
    setPositions(nextPosMap);
    setRenderIds(nextIds);
    setRows(nextRows);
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
        scrollEnabled={activeDragId === null}
        contentContainerStyle={styles.scrollContent}
      >
        {/* Frameless Plan Name directly on canvas */}
        <View style={styles.titleBlock}>
          <StableTextInput
            style={styles.titleInput}
            value={title}
            onChangeText={setTitle}
            placeholder="Plan name (e.g. Monthly Salary)"
            placeholderTextColor={Palette.mutedSoft}
            maxLength={50}
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
          />
        </View>

        {/* Subtle Preset Pills (Create mode only) */}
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

        {/* Open Frameless Allocation Rows with Drag-to-Reorder */}
        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>
            Allocations{rows.length > 0 ? ` (${rows.length})` : ''}
          </Text>
          <TouchableOpacity
            onPress={handleAddRow}
            disabled={activeDragId !== null}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Add allocation row"
          >
            <Text style={styles.headerActionLink}>+ Add Row</Text>
          </TouchableOpacity>
        </View>

        <View style={[styles.rowsList, { height: rows.length * ROW_STRIDE }]}>
          {renderIds.map((id) => {
            const row = rowById[id];
            const posY = positions[id];
            if (!row || !posY) return null;
            return (
              <DraggableAllocationRow
                key={id}
                row={row}
                slotIndex={slotOf[id] ?? 0}
                totalCount={rows.length}
                planCurrency={planCurrency}
                privacyMode={privacyMode}
                isActive={activeDragId === id}
                isDraggingAny={activeDragId !== null}
                positionY={posY}
                dragScale={dragScale}
                onUpdateLabel={handleUpdateRowLabel}
                onPressAmount={handleOpenRowAmount}
                onRemove={handleRemoveRow}
                onDragStart={handleDragStart}
                onDragMove={handleDragMove}
                onDragRelease={handleDragRelease}
              />
            );
          })}
        </View>

        {/* Borderless Delete Action */}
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
              <Trash2 size={14} color={Palette.error} />
            )}
            <Text style={styles.deleteInlineText}>
              {deleting ? 'Deleting...' : 'Delete Plan'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </KeyboardSafeContainer>

      {!isKeyboardVisible ? (
        <View style={[styles.stickyFooter, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.footerSummaryRow}>
            <Text style={styles.footerSummaryLabel}>
              Total ({validRows.length} {validRows.length === 1 ? 'item' : 'items'})
            </Text>
            <Text
              style={styles.footerSummaryValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.72}
            >
              {formatCurrency(totalAllocated, planCurrency, privacyMode)}
            </Text>
          </View>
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
              <Check size={16} color={Palette.white} style={{ marginRight: 7 }} />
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
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 24,
  },

  /* ── Frameless Plan Title & Presets ────────────────────────────────── */
  titleBlock: {
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
    marginBottom: 14,
  },
  titleInput: {
    ...Typography.body,
    fontSize: 17,
    fontWeight: '500',
    color: Palette.ink,
    paddingVertical: 4,
    paddingHorizontal: 0,
  },
  presetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  presetChip: {
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  presetChipText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '400',
    color: Palette.bodyStrong,
  },

  /* ── Open Allocation Rows (Drag-to-Reorder) ────────────────────────── */
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  sectionTitle: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.muted,
  },
  headerActionLink: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.primary,
  },
  rowsList: {
    position: 'relative',
    marginBottom: 12,
  },
  allocationRow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Palette.canvas,
  },
  allocationRowDragging: {
    left: -8,
    right: -8,
    paddingHorizontal: 8,
    backgroundColor: Palette.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.primary,
    shadowColor: Palette.ink,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 10,
  },
  dragHandleBox: {
    width: 28,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dragHandleBoxActive: {
    backgroundColor: Palette.primary,
  },
  rowLabelInput: {
    flex: 1,
    minWidth: 0,
    ...Typography.body,
    fontSize: 14,
    fontWeight: '400',
    color: Palette.ink,
    paddingVertical: 5,
    paddingHorizontal: 0,
  },
  rowAmountTap: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    minWidth: 80,
    maxWidth: '40%',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: Palette.surfaceSoft,
  },
  rowAmountText: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '500',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
  },
  rowAmountPlaceholder: {
    color: Palette.mutedSoft,
    fontWeight: '400',
  },
  removeRowBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rowDivider: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: Palette.hairline,
  },

  /* ── Borderless Delete Action ──────────────────────────────────────── */
  deleteInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 12,
  },
  deleteInlineText: {
    ...Typography.caption,
    fontSize: 13,
    fontWeight: '500',
    color: Palette.error,
  },

  /* ── Slim Sticky Footer ────────────────────────────────────────────── */
  stickyFooter: {
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Palette.hairline,
    backgroundColor: Palette.canvas,
  },
  footerSummaryRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 12,
  },
  footerSummaryLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '400',
    color: Palette.muted,
  },
  footerSummaryValue: {
    ...Typography.mono,
    fontSize: 15,
    fontWeight: '600',
    color: Palette.ink,
    fontVariant: ['tabular-nums'],
    textAlign: 'right',
    flexShrink: 1,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 13,
    minHeight: 46,
    paddingVertical: 12,
  },
  saveBtnDisabled: {
    backgroundColor: Palette.primaryDisabled,
  },
  saveBtnText: {
    ...Typography.body,
    fontSize: 14.5,
    fontWeight: '600',
    color: Palette.white,
  },
});
