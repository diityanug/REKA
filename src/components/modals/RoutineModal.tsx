import React, { useState, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  Keyboard,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Plus,
  Trash2,
  Check,
  Copy,
  ChevronRight,
  Search,
  X,
  Sparkles,
  Wallet as WalletIcon,
  Layers,
} from 'lucide-react-native';
import { Palette, Typography } from '../../theme/tokens';
import {
  Wallet,
  Pocket,
  Category,
  RoutineBundle,
  RoutineItem,
  TransactionType,
  CurrencyType,
  CategoryIconContext,
  filterSelectableCategories,
} from '../../types';
import { PAYMENT_METHODS } from '../../constants/presets';
import {
  ROUTINE_EXPENSE_ICONS,
  ROUTINE_INCOME_ICONS,
  ROUTINE_TEMPLATES,
  RoutineTemplate,
  createUniqueRoutineItemId,
  resolveUniqueRoutineItemId,
} from '../../utils/routines';
import {
  formatCurrency,
  parseAmount,
  formatCurrencyNumberForInput,
  convertAmountInputForCurrency,
  roundCurrencyAmount,
} from '../../utils/formatters';
import { AppHaptics } from '../../utils/haptics';
import { useSyncOnChange } from '../../hooks/useSyncOnChange';
import { useLastDefined } from '../../hooks/useLastDefined';
import { useLocalAlert } from '../../hooks/useLocalAlert';
import { useKeyboardHeight, useUncompensatedKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { ModalHeader } from '../ModalHeader';
import { KeyboardSafeContainer } from '../KeyboardSafeContainer';
import { StableTextInput } from '../StableTextInput';
import { CategoryIcon } from '../CategoryIcon';
import { PaymentMethodIcon } from '../PaymentMethodIcon';
import { BottomSheetModal } from '../BottomSheetModal';
import { AmountInputModal } from './AmountInputModal';
import { CustomAlertModal } from '../CustomAlertModal';

interface RoutineModalProps {
  visible: boolean;
  routine: RoutineBundle | null;
  wallets: Wallet[];
  pockets: Pocket[];
  categories: Category[];
  activeCurrency: CurrencyType;
  privacyMode: boolean;
  exchangeRate?: number;
  getCategoryIconName: (
    category: string,
    type?: TransactionType,
    context?: CategoryIconContext
  ) => string;
  onSave: (routine: RoutineBundle) => Promise<boolean> | boolean;
  onDelete?: (routineId: string) => Promise<boolean> | boolean;
  onClose: (options?: { skipReturn?: boolean }) => void;
}

interface DraftRoutineItem {
  id: string;
  merchantName: string;
  amountStr: string;
  type: TransactionType;
  category: string;
  walletId: string;
  pocketId: string;
  paymentMethod: string;
  notes: string;
}

type PickerField = 'account' | 'pocket' | 'category' | 'payment';

function chunkArray<T>(list: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < list.length; i += size) {
    rows.push(list.slice(i, i + size));
  }
  return rows;
}

const PAYMENT_METHOD_ROWS = chunkArray(PAYMENT_METHODS, 2);
const MAX_ROUTINE_ITEMS = 20;

export const RoutineModal: React.FC<RoutineModalProps> = ({
  visible,
  routine,
  wallets,
  pockets,
  categories,
  activeCurrency,
  privacyMode,
  exchangeRate,
  getCategoryIconName,
  onSave,
  onDelete,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const isKeyboardVisible = useKeyboardHeight() > 0;
  const uncompensatedKeyboardHeight = useUncompensatedKeyboardHeight();
  const { alertConfig, showAlert, hideAlert } = useLocalAlert();

  const defaultWallet = useMemo(() => {
    return wallets.find((w) => w.currency === activeCurrency) || wallets[0] || null;
  }, [wallets, activeCurrency]);

  const walletById = useMemo(() => {
    const map = new Map<string, Wallet>();
    wallets.forEach((w) => map.set(w.id, w));
    return map;
  }, [wallets]);

  const expenseCategories = useMemo(
    () => filterSelectableCategories(categories, 'expense'),
    [categories]
  );
  const incomeCategories = useMemo(
    () => filterSelectableCategories(categories, 'income'),
    [categories]
  );

  const resolveCategory = useCallback(
    (preferred: string, type: TransactionType): string => {
      const list = type === 'income' ? incomeCategories : expenseCategories;
      const match = list.find((c) => c.name.toLowerCase() === preferred.toLowerCase());
      if (match) return match.name;
      return list[0]?.name || (type === 'income' ? 'Salary' : 'Others');
    },
    [expenseCategories, incomeCategories]
  );

  const createEmptyItem = useCallback(
    (seed?: Partial<DraftRoutineItem>, explicitId?: string): DraftRoutineItem => {
      const wId =
        seed?.walletId && walletById.has(seed.walletId)
          ? seed.walletId
          : defaultWallet?.id || '';
      const validPocketId =
        seed?.pocketId &&
        pockets.some((p) => p.id === seed.pocketId && p.walletId === wId)
          ? seed.pocketId
          : '';
      const nextType: TransactionType = seed?.type === 'income' ? 'income' : 'expense';
      return {
        id: explicitId || createUniqueRoutineItemId(undefined, 'ritem_draft'),
        merchantName: '',
        amountStr: '',
        type: nextType,
        category: resolveCategory(seed?.category || 'Transport', nextType),
        walletId: wId,
        pocketId: validPocketId,
        paymentMethod: seed?.paymentMethod || 'QRIS',
        notes: '',
      };
    },
    [walletById, defaultWallet, pockets, resolveCategory]
  );

  const [name, setName] = useState<string>('');
  const [icon, setIcon] = useState<string>('Bus');
  const [items, setItems] = useState<DraftRoutineItem[]>([]);
  const [editingItemDraft, setEditingItemDraft] = useState<DraftRoutineItem | null>(null);
  const [editingItemIsNew, setEditingItemIsNew] = useState<boolean>(false);
  const [insertAfterItemId, setInsertAfterItemId] = useState<string | null>(null);
  const [editingAmountOpen, setEditingAmountOpen] = useState<boolean>(false);
  const [activePickerField, setActivePickerField] = useState<PickerField | null>(null);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [saving, setSaving] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);

  const displayItemDraft = useLastDefined(editingItemDraft);
  const displayPickerField = useLastDefined(activePickerField);
  const activeDraftForSheets = editingItemDraft || displayItemDraft;

  const activeAmountCurrency: CurrencyType = useMemo(() => {
    if (!activeDraftForSheets) return activeCurrency;
    return walletById.get(activeDraftForSheets.walletId)?.currency || activeCurrency;
  }, [activeDraftForSheets, walletById, activeCurrency]);

  const openPicker = useCallback((field: PickerField) => {
    AppHaptics.light();
    Keyboard.dismiss();
    setPickerSearch('');
    setActivePickerField(field);
  }, []);

  const closePicker = useCallback(() => {
    Keyboard.dismiss();
    setActivePickerField(null);
    setPickerSearch('');
  }, []);

  const closeItemEditor = useCallback(() => {
    Keyboard.dismiss();
    setEditingItemDraft(null);
    setEditingItemIsNew(false);
    setInsertAfterItemId(null);
    setEditingAmountOpen(false);
    setActivePickerField(null);
    setPickerSearch('');
  }, []);

  const updateEditingDraft = useCallback((patch: Partial<DraftRoutineItem>) => {
    setEditingItemDraft((prev) => (prev ? { ...prev, ...patch } : prev));
  }, []);

  useSyncOnChange([visible, routine], () => {
    if (!visible) {
      setEditingItemDraft(null);
      setEditingItemIsNew(false);
      setInsertAfterItemId(null);
      setEditingAmountOpen(false);
      setActivePickerField(null);
      setPickerSearch('');
      setSaving(false);
      setDeleting(false);
      return;
    }

    if (routine) {
      setName(routine.name);
      setIcon(routine.icon || 'Bus');
      const seenLoadedIds = new Set<string>();
      const drafts: DraftRoutineItem[] = routine.items.map((it) => {
        const w = walletById.get(it.walletId);
        const curr: CurrencyType = w?.currency || activeCurrency;
        const maxDigits = curr === 'IDR' ? 13 : 9;
        const itemType: TransactionType = it.type === 'income' ? 'income' : 'expense';
        const validCats = itemType === 'income' ? incomeCategories : expenseCategories;
        const matchedCat = validCats.find(
          (c) => c.name.toLowerCase() === (it.category || '').trim().toLowerCase()
        );
        return {
          id: resolveUniqueRoutineItemId(it.id, seenLoadedIds),
          merchantName: it.merchantName,
          amountStr: it.amount > 0 ? formatCurrencyNumberForInput(it.amount, curr, maxDigits) : '',
          type: itemType,
          category: matchedCat ? matchedCat.name : validCats[0]?.name || 'Others',
          walletId: w ? w.id : defaultWallet?.id || '',
          pocketId:
            w && it.pocketId && pockets.some((p) => p.id === it.pocketId && p.walletId === w.id)
              ? it.pocketId
              : '',
          paymentMethod: it.paymentMethod || 'QRIS',
          notes: it.notes || '',
        };
      });
      setItems(drafts);
    } else {
      setName('');
      setIcon('Bus');
      setItems([]);
    }
    setEditingItemDraft(null);
    setEditingItemIsNew(false);
    setInsertAfterItemId(null);
    setEditingAmountOpen(false);
    setActivePickerField(null);
    setPickerSearch('');
    setSaving(false);
    setDeleting(false);
  });

  const handleApplyTemplate = useCallback(
    (tpl: RoutineTemplate) => {
      AppHaptics.selection();
      const wId = defaultWallet?.id || '';
      const curr: CurrencyType = defaultWallet?.currency || 'IDR';
      const maxDigits = curr === 'IDR' ? 13 : 9;
      const usedTplIds = new Set<string>();
      const nextItems: DraftRoutineItem[] = tpl.items.map((t) => {
        // Scale IDR defaults cleanly if user's active default wallet is USD
        const amt =
          curr === 'USD' ? Math.max(1, Math.round((t.amount / 16000) * 100) / 100) : t.amount;
        const nextId = createUniqueRoutineItemId(usedTplIds, `ritem_tpl_${tpl.key}`);
        usedTplIds.add(nextId);
        return {
          id: nextId,
          merchantName: t.merchantName,
          amountStr: formatCurrencyNumberForInput(amt, curr, maxDigits),
          type: t.type,
          category: resolveCategory(t.category, t.type),
          walletId: wId,
          pocketId: '',
          paymentMethod: t.paymentMethod,
          notes: t.notes,
        };
      });
      setName(tpl.name);
      setIcon(tpl.icon);
      setItems(nextItems);
    },
    [defaultWallet, resolveCategory]
  );

  const handleOpenAddItem = () => {
    if (items.length >= MAX_ROUTINE_ITEMS) {
      showAlert('Item Limit Reached', `A routine can hold up to ${MAX_ROUTINE_ITEMS} items.`, undefined, 'warning');
      return;
    }
    if (wallets.length === 0) {
      showAlert('No Account', 'Create at least one account before adding routine items.', undefined, 'warning');
      return;
    }
    AppHaptics.light();
    Keyboard.dismiss();
    const last = items[items.length - 1];
    const nextId = createUniqueRoutineItemId(
      items.map((it) => it.id),
      'ritem_add'
    );
    const nextItem = createEmptyItem(last, nextId);
    setEditingItemDraft(nextItem);
    setEditingItemIsNew(true);
    setInsertAfterItemId(null);
  };

  const handleOpenEditItem = (item: DraftRoutineItem) => {
    AppHaptics.light();
    Keyboard.dismiss();
    setEditingItemDraft({ ...item });
    setEditingItemIsNew(false);
    setInsertAfterItemId(null);
  };

  const handleDuplicateItem = (source: DraftRoutineItem) => {
    if (items.length >= MAX_ROUTINE_ITEMS) {
      showAlert('Item Limit Reached', `A routine can hold up to ${MAX_ROUTINE_ITEMS} items.`, undefined, 'warning');
      return;
    }
    AppHaptics.selection();
    Keyboard.dismiss();
    const cloned: DraftRoutineItem = {
      ...source,
      id: createUniqueRoutineItemId(
        items.map((it) => it.id),
        'ritem_dup'
      ),
    };
    setEditingItemDraft(cloned);
    setEditingItemIsNew(true);
    setInsertAfterItemId(source.id);
  };

  const handleCommitItemDraft = () => {
    if (!editingItemDraft) return;
    Keyboard.dismiss();
    const mName = editingItemDraft.merchantName.trim();
    if (!mName) {
      showAlert('Missing Item Name', 'Please enter a name (e.g. KRL, MRT, Parkir).', undefined, 'warning');
      return;
    }
    const w = walletById.get(editingItemDraft.walletId);
    if (!w) {
      showAlert('Missing Account', 'Please select an account for this item.', undefined, 'warning');
      return;
    }
    const parsed = roundCurrencyAmount(parseAmount(editingItemDraft.amountStr, w.currency), w.currency);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      showAlert('Invalid Amount', 'Please enter an amount greater than 0.', undefined, 'warning');
      return;
    }

    const cleanDraft: DraftRoutineItem = {
      ...editingItemDraft,
      merchantName: mName,
      notes: editingItemDraft.notes.trim(),
    };

    if (editingItemIsNew) {
      setItems((prev) => {
        const existingIds = new Set(prev.map((it) => it.id));
        const safeDraft: DraftRoutineItem = existingIds.has(cleanDraft.id)
          ? { ...cleanDraft, id: createUniqueRoutineItemId(existingIds, 'ritem') }
          : cleanDraft;
        if (insertAfterItemId) {
          const idx = prev.findIndex((it) => it.id === insertAfterItemId);
          if (idx >= 0) {
            return [...prev.slice(0, idx + 1), safeDraft, ...prev.slice(idx + 1)];
          }
        }
        return [...prev, safeDraft];
      });
    } else {
      setItems((prev) => prev.map((it) => (it.id === cleanDraft.id ? cleanDraft : it)));
    }
    AppHaptics.success();
    closeItemEditor();
  };

  const handleRemoveEditingItem = () => {
    if (!editingItemDraft || editingItemIsNew) return;
    if (items.length <= 1) {
      showAlert('At Least One Item', 'A routine must contain at least one transaction item.', undefined, 'warning');
      return;
    }
    AppHaptics.light();
    const targetId = editingItemDraft.id;
    setItems((prev) => prev.filter((it) => it.id !== targetId));
    closeItemEditor();
  };

  const totalsByCurrency = useMemo(() => {
    const totals: Record<CurrencyType, number> = { IDR: 0, USD: 0 };
    items.forEach((it) => {
      const curr: CurrencyType = walletById.get(it.walletId)?.currency || activeCurrency;
      const val = parseAmount(it.amountStr, curr);
      if (Number.isFinite(val) && val > 0) {
        totals[curr] = roundCurrencyAmount(totals[curr] + val, curr);
      }
    });
    return totals;
  }, [items, walletById, activeCurrency]);

  const handleSave = async () => {
    if (saving || deleting) return;
    Keyboard.dismiss();

    const trimmedName = name.trim();
    if (!trimmedName) {
      showAlert('Missing Name', 'Please give this routine a name (e.g. Work Commute).', undefined, 'warning');
      return;
    }
    if (wallets.length === 0) {
      showAlert('No Account', 'Create at least one account before setting up a routine.', undefined, 'warning');
      return;
    }
    if (items.length === 0) {
      showAlert('No Items Yet', 'Add at least one transaction item (or pick a template).', undefined, 'warning');
      return;
    }

    const builtItems: RoutineItem[] = [];
    const seenSaveIds = new Set<string>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const mName = it.merchantName.trim();
      if (!mName) {
        handleOpenEditItem(it);
        showAlert('Missing Item Name', `Please enter a name for item #${i + 1} (e.g. KRL, MRT, Parkir).`, undefined, 'warning');
        return;
      }
      const w = walletById.get(it.walletId);
      if (!w) {
        handleOpenEditItem(it);
        showAlert('Missing Account', `Please choose an account for "${mName}".`, undefined, 'warning');
        return;
      }
      const parsed = roundCurrencyAmount(parseAmount(it.amountStr, w.currency), w.currency);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        handleOpenEditItem(it);
        showAlert('Invalid Amount', `Please enter a valid amount greater than 0 for "${mName}".`, undefined, 'warning');
        return;
      }

      builtItems.push({
        id: resolveUniqueRoutineItemId(it.id, seenSaveIds),
        merchantName: mName,
        amount: parsed,
        type: it.type,
        category: it.category || 'Others',
        walletId: w.id,
        pocketId: it.pocketId || undefined,
        paymentMethod: it.paymentMethod || 'QRIS',
        notes: it.notes.trim() || undefined,
      });
    }

    const payload: RoutineBundle = {
      id: routine?.id || `routine_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      icon: icon || 'Bus',
      activeDays: routine?.activeDays || [],
      items: builtItems,
      lastRunDate: routine?.lastRunDate,
      runHistoryDates: routine?.runHistoryDates || [],
      createdAt: routine?.createdAt || new Date().toISOString(),
    };

    setSaving(true);
    try {
      const ok = await onSave(payload);
      if (ok) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = () => {
    if (!routine || !onDelete || deleting || saving) return;
    showAlert(
      'Delete Routine',
      `Remove "${routine.name}"? Transactions you already recorded will stay in History.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setDeleting(true);
            try {
              const ok = await onDelete(routine.id);
              if (ok) onClose({ skipReturn: true });
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
      'confirm'
    );
  };

  return (
    <BottomSheetModal visible={visible} onClose={onClose} fullPage={true}>
      <ModalHeader
        title={routine ? 'Edit Routine' : 'New Daily Routine'}
        subtitle="Record recurring trips & bills in 1 tap"
        onClose={onClose}
        leadingIcon="close"
      />

      <KeyboardSafeContainer
        extraBottomSpace={12}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 12 },
        ]}
      >
        {/* Quick Templates when creating */}
        {!routine ? (
          <View style={styles.sectionBlock}>
            <View style={styles.sectionLabelRow}>
              <Sparkles size={13} color={Palette.primary} />
              <Text style={styles.sectionLabel}>Quick Templates</Text>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.templateRow}
            >
              {ROUTINE_TEMPLATES.map((tpl) => (
                <TouchableOpacity
                  key={tpl.key}
                  style={styles.templateChip}
                  onPress={() => handleApplyTemplate(tpl)}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityLabel={`Apply ${tpl.label} template`}
                >
                  <CategoryIcon name={tpl.icon} size={14} color={Palette.primary} />
                  <Text style={styles.templateChipText}>{tpl.label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        ) : null}

        {/* Routine Name & Icon */}
        <View style={styles.card}>
          <Text style={styles.fieldLabel}>Routine Name</Text>
          <StableTextInput
            style={styles.textInput}
            value={name}
            onChangeText={setName}
            placeholder="e.g. Work Commute, Daily Transport"
            placeholderTextColor={Palette.mutedSoft}
            maxLength={50}
            returnKeyType="done"
            onSubmitEditing={Keyboard.dismiss}
          />

          <Text style={[styles.fieldLabel, { marginTop: 14 }]}>Icon</Text>
          <Text style={styles.iconGroupLabel}>Expense</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.iconRow}
          >
            {ROUTINE_EXPENSE_ICONS.map((iconName) => {
              const selected = icon === iconName;
              return (
                <TouchableOpacity
                  key={iconName}
                  style={[styles.iconBtn, selected && styles.iconBtnActive]}
                  onPress={() => {
                    AppHaptics.selection();
                    setIcon(iconName);
                  }}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${iconName} expense icon`}
                  accessibilityState={{ selected }}
                >
                  <CategoryIcon
                    name={iconName}
                    size={18}
                    color={selected ? Palette.white : Palette.ink}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <Text style={[styles.iconGroupLabel, styles.iconGroupLabelIncome]}>Income</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.iconRow}
          >
            {ROUTINE_INCOME_ICONS.map((iconName) => {
              const selected = icon === iconName;
              return (
                <TouchableOpacity
                  key={iconName}
                  style={[
                    styles.iconBtn,
                    styles.iconBtnIncome,
                    selected && styles.iconBtnIncomeActive,
                  ]}
                  onPress={() => {
                    AppHaptics.selection();
                    setIcon(iconName);
                  }}
                  activeOpacity={0.78}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${iconName} income icon`}
                  accessibilityState={{ selected }}
                >
                  <CategoryIcon
                    name={iconName}
                    size={18}
                    color={selected ? Palette.white : Palette.success}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Routine Items */}
        <View style={styles.itemsHeaderRow}>
          <Text style={styles.itemsSectionTitle}>
            Transactions in Routine ({items.length})
          </Text>
          <TouchableOpacity
            style={styles.addItemPill}
            onPress={handleOpenAddItem}
            activeOpacity={0.78}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Add routine item"
          >
            <Plus size={14} color={Palette.primary} />
            <Text style={styles.addItemPillText}>Add Item</Text>
          </TouchableOpacity>
        </View>

        {items.length === 0 ? (
          <TouchableOpacity
            style={styles.emptyItemsCard}
            onPress={handleOpenAddItem}
            activeOpacity={0.78}
            accessibilityRole="button"
            accessibilityLabel="Add your first routine item"
          >
            <View style={styles.emptyItemsIconBox}>
              <Plus size={18} color={Palette.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.emptyItemsTitle}>Add your first item</Text>
              <Text style={styles.emptyItemsSub}>
                Add KRL, MRT, Parkir, or pick a template above.
              </Text>
            </View>
            <ChevronRight size={16} color={Palette.mutedSoft} />
          </TouchableOpacity>
        ) : (
          <View style={styles.itemsListCard}>
            {items.map((item, idx) => {
              const itemWallet = walletById.get(item.walletId) || defaultWallet;
              const itemCurr: CurrencyType = itemWallet?.currency || activeCurrency;
              const itemAmountNum = parseAmount(item.amountStr, itemCurr);
              const isLast = idx === items.length - 1;

              return (
                <TouchableOpacity
                  key={item.id}
                  style={[styles.itemRowCompact, !isLast && styles.itemRowCompactBorder]}
                  onPress={() => handleOpenEditItem(item)}
                  activeOpacity={0.76}
                  accessibilityRole="button"
                  accessibilityLabel={`Edit ${item.merchantName || `item ${idx + 1}`}`}
                >
                  <View
                    style={[
                      styles.itemIconBox,
                      {
                        backgroundColor:
                          item.type === 'income' ? Palette.tintIncome : Palette.surfaceSoft,
                      },
                    ]}
                  >
                    <CategoryIcon
                      name={getCategoryIconName(item.category, item.type, {
                        merchantName: item.merchantName,
                        notes: item.notes,
                      })}
                      size={16}
                      color={item.type === 'income' ? Palette.success : Palette.primary}
                    />
                  </View>

                  <View style={styles.itemHeaderCenter}>
                    <Text
                      style={[
                        styles.itemHeaderTitle,
                        !item.merchantName.trim() && { color: Palette.mutedSoft },
                      ]}
                      numberOfLines={2}
                    >
                      {item.merchantName.trim() || `Item #${idx + 1}`}
                    </Text>
                    <Text style={styles.itemHeaderMeta} numberOfLines={2}>
                      {itemWallet?.name || 'No Account'} · {item.category} · {item.paymentMethod}
                    </Text>
                    <Text
                      style={[
                        styles.itemHeaderAmount,
                        {
                          color:
                            itemAmountNum <= 0
                              ? Palette.mutedSoft
                              : item.type === 'income'
                                ? Palette.success
                                : Palette.ink,
                        },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {itemAmountNum > 0
                        ? `${item.type === 'income' ? '+' : '-'}${formatCurrency(itemAmountNum, itemCurr, privacyMode)}`
                        : 'Set amount'}
                    </Text>
                  </View>

                  <View style={styles.itemRowActions}>
                    <TouchableOpacity
                      style={styles.duplicateIconBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        handleDuplicateItem(item);
                      }}
                      hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Duplicate ${item.merchantName || `item ${idx + 1}`}`}
                    >
                      <Copy size={15} color={Palette.muted} />
                    </TouchableOpacity>
                    <ChevronRight size={16} color={Palette.mutedSoft} />
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        )}
      </KeyboardSafeContainer>

      {!isKeyboardVisible ? (
        <View
          style={[
            styles.stickyFooter,
            { paddingBottom: Math.max(insets.bottom, 14) },
          ]}
        >
          <View style={styles.footerSummaryRow}>
            <Text style={styles.footerSummaryLabel}>
              Daily Total ({items.length} {items.length === 1 ? 'item' : 'items'})
            </Text>
            <Text
              style={styles.footerSummaryValue}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.7}
            >
              {totalsByCurrency.IDR > 0 && totalsByCurrency.USD > 0
                ? `${formatCurrency(totalsByCurrency.IDR, 'IDR', privacyMode)} + ${formatCurrency(totalsByCurrency.USD, 'USD', privacyMode)}`
                : totalsByCurrency.USD > 0
                  ? formatCurrency(totalsByCurrency.USD, 'USD', privacyMode)
                  : formatCurrency(totalsByCurrency.IDR, 'IDR', privacyMode)}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.saveBtn, (saving || deleting) && { opacity: 0.65 }]}
            onPress={handleSave}
            disabled={saving || deleting}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={routine ? 'Save routine changes' : 'Create daily routine'}
          >
            {saving ? (
              <ActivityIndicator size="small" color={Palette.white} style={{ marginRight: 8 }} />
            ) : (
              <Check size={17} color={Palette.white} style={{ marginRight: 8 }} />
            )}
            <Text style={styles.saveBtnText}>
              {saving ? 'Saving...' : routine ? 'Save Routine' : 'Create Routine'}
            </Text>
          </TouchableOpacity>

          {routine && onDelete ? (
            <TouchableOpacity
              style={[styles.deleteRoutineBtn, (deleting || saving) && { opacity: 0.6 }]}
              onPress={handleConfirmDelete}
              disabled={deleting || saving}
              activeOpacity={0.78}
              accessibilityRole="button"
              accessibilityLabel="Delete routine"
            >
              {deleting ? (
                <ActivityIndicator size="small" color={Palette.error} />
              ) : (
                <>
                  <Trash2 size={14} color={Palette.error} />
                  <Text style={styles.deleteRoutineText}>Delete Routine</Text>
                </>
              )}
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}

      {/* Dedicated Item Editor Sheet (#2) */}
      <BottomSheetModal visible={Boolean(editingItemDraft)} onClose={closeItemEditor}>
        {activeDraftForSheets ? (() => {
          const draft = activeDraftForSheets;
          const draftWallet = walletById.get(draft.walletId) || defaultWallet;
          const draftCurr: CurrencyType = draftWallet?.currency || activeCurrency;
          const draftPockets = draftWallet
            ? pockets.filter((p) => p.walletId === draftWallet.id)
            : [];
          const draftPocket = draft.pocketId
            ? draftPockets.find((p) => p.id === draft.pocketId) || null
            : null;

          return (
            <>
              <ModalHeader
                title={editingItemIsNew ? 'Add Routine Item' : 'Edit Routine Item'}
                subtitle={name.trim() || 'Daily Routine'}
                onClose={closeItemEditor}
                leadingIcon="close"
              />

              <KeyboardSafeContainer
                adaptive={true}
                extraBottomSpace={12}
                contentContainerStyle={[styles.scrollContent, { paddingBottom: 12 }]}
              >
                <View style={styles.card}>
                  {/* Type Toggle */}
                  <View style={styles.typeToggleRow}>
                    {(['expense', 'income'] as const).map((t) => {
                      const active = draft.type === t;
                      return (
                        <TouchableOpacity
                          key={t}
                          style={[
                            styles.typeToggleBtn,
                            active &&
                              (t === 'expense'
                                ? styles.typeToggleExpenseActive
                                : styles.typeToggleIncomeActive),
                          ]}
                          onPress={() => {
                            AppHaptics.selection();
                            updateEditingDraft({
                              type: t,
                              category: resolveCategory(draft.category, t),
                            });
                          }}
                          activeOpacity={0.8}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                        >
                          <Text
                            style={[
                              styles.typeToggleText,
                              active && styles.typeToggleTextActive,
                            ]}
                          >
                            {t === 'expense' ? 'Expense' : 'Income'}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Merchant / Name */}
                  <Text style={styles.subLabel}>Description / Merchant</Text>
                  <StableTextInput
                    style={styles.subInput}
                    value={draft.merchantName}
                    onChangeText={(txt) => updateEditingDraft({ merchantName: txt })}
                    placeholder="e.g. KRL Commuter Line, MRT, Parkir"
                    placeholderTextColor={Palette.mutedSoft}
                    maxLength={80}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />

                  {/* Amount */}
                  <Text style={styles.subLabel}>Amount ({draftCurr})</Text>
                  <TouchableOpacity
                    style={styles.amountTapField}
                    onPress={() => {
                      AppHaptics.light();
                      Keyboard.dismiss();
                      setEditingAmountOpen(true);
                    }}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      privacyMode
                        ? 'Item amount, hidden in privacy mode'
                        : `Item amount, ${draft.amountStr || '0'} ${draftCurr}`
                    }
                  >
                    <View style={styles.currPrefixPill}>
                      <Text style={styles.currPrefixText}>
                        {draftCurr === 'IDR' ? 'Rp' : '$'}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.amountTapText,
                        !draft.amountStr && { color: Palette.mutedSoft },
                      ]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.68}
                    >
                      {privacyMode && draft.amountStr ? '••••••' : (draft.amountStr || '0')}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Grouped Selection Rows (#1) */}
                <Text style={[styles.subLabel, { marginTop: 0 }]}>Details</Text>
                <View style={[styles.selectionCard, { marginBottom: 14 }]}>
                  <TouchableOpacity
                    style={[styles.selectionRow, styles.selectionRowBorder]}
                    onPress={() => openPicker('account')}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Account, ${draftWallet ? `${draftWallet.name} ${draftWallet.currency}` : 'None selected'}. Tap to change.`}
                  >
                    <View style={styles.selectionIconWrap}>
                      <WalletIcon size={15} color={Palette.primary} />
                    </View>
                    <Text style={styles.selectionLabel}>Account</Text>
                    <Text style={styles.selectionValue} numberOfLines={1}>
                      {draftWallet ? `${draftWallet.name} · ${draftWallet.currency}` : 'Select account'}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} />
                  </TouchableOpacity>

                  {draftPockets.length > 0 ? (
                    <TouchableOpacity
                      style={[styles.selectionRow, styles.selectionRowBorder]}
                      onPress={() => openPicker('pocket')}
                      activeOpacity={0.75}
                      accessibilityRole="button"
                      accessibilityLabel={`Pocket, ${draftPocket ? draftPocket.name : 'Main Balance'}. Tap to change.`}
                    >
                      <View style={styles.selectionIconWrap}>
                        {draftPocket ? (
                          <CategoryIcon
                            name={draftPocket.icon || 'Briefcase'}
                            size={15}
                            color={draftPocket.color || Palette.primary}
                          />
                        ) : (
                          <Layers size={15} color={Palette.muted} />
                        )}
                      </View>
                      <Text style={styles.selectionLabel}>Pocket</Text>
                      <Text style={styles.selectionValue} numberOfLines={1}>
                        {draftPocket ? draftPocket.name : 'Main Balance'}
                      </Text>
                      <ChevronRight size={15} color={Palette.mutedSoft} />
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity
                    style={[styles.selectionRow, styles.selectionRowBorder]}
                    onPress={() => openPicker('category')}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Category, ${draft.category}. Tap to change.`}
                  >
                    <View style={styles.selectionIconWrap}>
                      <CategoryIcon
                        name={getCategoryIconName(draft.category, draft.type)}
                        size={15}
                        color={draft.type === 'income' ? Palette.success : Palette.primary}
                      />
                    </View>
                    <Text style={styles.selectionLabel}>Category</Text>
                    <Text style={styles.selectionValue} numberOfLines={1}>
                      {draft.category}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} />
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.selectionRow}
                    onPress={() => openPicker('payment')}
                    activeOpacity={0.75}
                    accessibilityRole="button"
                    accessibilityLabel={`Payment method, ${draft.paymentMethod}. Tap to change.`}
                  >
                    <View style={styles.selectionIconWrap}>
                      <PaymentMethodIcon method={draft.paymentMethod} size={15} color={Palette.ink} />
                    </View>
                    <Text style={styles.selectionLabel}>Payment</Text>
                    <Text style={styles.selectionValue} numberOfLines={1}>
                      {draft.paymentMethod}
                    </Text>
                    <ChevronRight size={15} color={Palette.mutedSoft} />
                  </TouchableOpacity>
                </View>

                {/* Default Note */}
                <View style={[styles.card, { marginBottom: 0 }]}>
                  <Text style={[styles.subLabel, { marginTop: 0 }]}>Default Note (Optional)</Text>
                  <StableTextInput
                    style={styles.subInput}
                    value={draft.notes}
                    onChangeText={(txt) => updateEditingDraft({ notes: txt })}
                    placeholder="e.g. Commute PP kantor"
                    placeholderTextColor={Palette.mutedSoft}
                    maxLength={120}
                    returnKeyType="done"
                    onSubmitEditing={Keyboard.dismiss}
                  />
                </View>
              </KeyboardSafeContainer>

              {!isKeyboardVisible ? (
                <View
                  style={[
                    styles.stickyFooter,
                    { paddingBottom: Math.max(insets.bottom, 14) },
                  ]}
                >
                  <TouchableOpacity
                    style={styles.saveBtn}
                    onPress={handleCommitItemDraft}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={editingItemIsNew ? 'Add item to routine' : 'Save item changes'}
                  >
                    <Check size={17} color={Palette.white} style={{ marginRight: 8 }} />
                    <Text style={styles.saveBtnText}>
                      {editingItemIsNew ? 'Add Item' : 'Save Item'}
                    </Text>
                  </TouchableOpacity>

                  {!editingItemIsNew && items.length > 1 ? (
                    <TouchableOpacity
                      style={styles.deleteRoutineBtn}
                      onPress={handleRemoveEditingItem}
                      activeOpacity={0.78}
                      accessibilityRole="button"
                      accessibilityLabel="Remove item from routine"
                    >
                      <Trash2 size={14} color={Palette.error} />
                      <Text style={styles.deleteRoutineText}>Remove Item</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}
            </>
          );
        })() : null}
      </BottomSheetModal>

      {/* Unified Bottom Sheet Picker for Account, Pocket, Category & Payment Method */}
      <BottomSheetModal
        visible={Boolean(activePickerField)}
        onClose={closePicker}
        sheetStyle={
          uncompensatedKeyboardHeight > 0
            ? { paddingBottom: uncompensatedKeyboardHeight }
            : undefined
        }
      >
        {(() => {
          const field = activePickerField || displayPickerField;
          const pickerItem = activeDraftForSheets;
          if (!field || !pickerItem) return null;

          const pickerWallet = walletById.get(pickerItem.walletId) || defaultWallet;
          const pickerPockets = pickerWallet
            ? pockets.filter((p) => p.walletId === pickerWallet.id)
            : [];
          const rawCategories =
            pickerItem.type === 'income' ? incomeCategories : expenseCategories;
          const query = pickerSearch.trim().toLowerCase();
          const filteredCategories = query
            ? rawCategories.filter((c) => c.name.toLowerCase().includes(query))
            : rawCategories;
          const categoryRows = chunkArray(filteredCategories, 3);
          const filteredWallets = query
            ? wallets.filter(
                (w) =>
                  w.name.toLowerCase().includes(query) ||
                  (w.type || '').toLowerCase().includes(query)
              )
            : wallets;

          const titleMap: Record<PickerField, string> = {
            account: 'Select Account',
            pocket: 'Select Pocket',
            category: pickerItem.type === 'income' ? 'Income Category' : 'Expense Category',
            payment: 'Payment Method',
          };
          const showSearch =
            (field === 'category' && rawCategories.length > 8) ||
            (field === 'account' && wallets.length > 6);

          return (
            <>
              <ModalHeader
                title={titleMap[field]}
                subtitle={pickerItem.merchantName.trim() || undefined}
                onClose={closePicker}
                leadingIcon="close"
              />

              {showSearch ? (
                <View style={styles.pickerSearchWrap}>
                  <Search size={15} color={Palette.muted} />
                  <StableTextInput
                    style={styles.pickerSearchInput}
                    value={pickerSearch}
                    onChangeText={setPickerSearch}
                    placeholder={field === 'category' ? 'Search category...' : 'Search account...'}
                    placeholderTextColor={Palette.mutedSoft}
                    returnKeyType="search"
                    onSubmitEditing={Keyboard.dismiss}
                  />
                  {pickerSearch.length > 0 ? (
                    <TouchableOpacity
                      onPress={() => setPickerSearch('')}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      accessibilityRole="button"
                      accessibilityLabel="Clear search"
                    >
                      <X size={15} color={Palette.muted} />
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              <ScrollView
                style={styles.pickerScroll}
                contentContainerStyle={[
                  styles.pickerScrollContent,
                  { paddingBottom: Math.max(insets.bottom, 18) },
                ]}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                {field === 'account' ? (
                  filteredWallets.length === 0 ? (
                    <Text style={styles.pickerEmptyText}>No matching account found.</Text>
                  ) : (
                    <View style={styles.pickerListCard}>
                      {filteredWallets.map((w, i) => {
                        const selected = w.id === pickerItem.walletId;
                        const isLast = i === filteredWallets.length - 1;
                        return (
                          <TouchableOpacity
                            key={w.id}
                            style={[
                              styles.pickerListRow,
                              !isLast && styles.pickerListRowBorder,
                              selected && styles.pickerListRowActive,
                            ]}
                            onPress={() => {
                              AppHaptics.selection();
                              const prevCurr =
                                walletById.get(pickerItem.walletId)?.currency || activeCurrency;
                              const nextAmountStr =
                                prevCurr !== w.currency && pickerItem.amountStr
                                  ? convertAmountInputForCurrency(
                                      pickerItem.amountStr,
                                      prevCurr,
                                      w.currency,
                                      exchangeRate
                                    )
                                  : pickerItem.amountStr;
                              updateEditingDraft({
                                walletId: w.id,
                                pocketId: '',
                                amountStr: nextAmountStr,
                              });
                              closePicker();
                            }}
                            activeOpacity={0.75}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                          >
                            <View
                              style={[
                                styles.pickerRowIconBox,
                                selected && { backgroundColor: Palette.primary },
                              ]}
                            >
                              <WalletIcon
                                size={16}
                                color={selected ? Palette.white : Palette.primary}
                              />
                            </View>
                            <View style={styles.pickerRowCenter}>
                              <Text style={styles.pickerRowTitle} numberOfLines={1}>
                                {w.name}
                              </Text>
                              <Text style={styles.pickerRowMeta} numberOfLines={1}>
                                {w.type ? `${w.type} · ${w.currency}` : w.currency}
                              </Text>
                            </View>
                            <Text
                              style={styles.pickerRowAmount}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.75}
                            >
                              {formatCurrency(w.balance, w.currency, privacyMode)}
                            </Text>
                            {selected ? (
                              <Check size={16} color={Palette.primary} strokeWidth={2.5} />
                            ) : null}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )
                ) : null}

                {field === 'pocket' ? (
                  <View style={styles.pickerListCard}>
                    {[
                      {
                        id: '',
                        name: 'Main Balance',
                        subtitle: 'Unallocated funds',
                        icon: 'Layers',
                        color: Palette.muted,
                        balance: null as number | null,
                        isMain: true,
                      },
                      ...pickerPockets.map((p) => ({
                        id: p.id,
                        name: p.name,
                        subtitle: 'Pocket',
                        icon: p.icon || 'Briefcase',
                        color: p.color || Palette.primary,
                        balance: p.balance as number | null,
                        isMain: false,
                      })),
                    ].map((opt, i, arr) => {
                      const selected = opt.id === pickerItem.pocketId;
                      const isLast = i === arr.length - 1;
                      return (
                        <TouchableOpacity
                          key={opt.id || 'main'}
                          style={[
                            styles.pickerListRow,
                            !isLast && styles.pickerListRowBorder,
                            selected && styles.pickerListRowActive,
                          ]}
                          onPress={() => {
                            AppHaptics.selection();
                            updateEditingDraft({ pocketId: opt.id });
                            closePicker();
                          }}
                          activeOpacity={0.75}
                          accessibilityRole="button"
                          accessibilityState={{ selected }}
                        >
                          <View
                            style={[
                              styles.pickerRowIconBox,
                              selected && {
                                backgroundColor: opt.isMain ? Palette.primary : opt.color,
                              },
                            ]}
                          >
                            {opt.isMain ? (
                              <Layers
                                size={16}
                                color={selected ? Palette.white : Palette.muted}
                              />
                            ) : (
                              <CategoryIcon
                                name={opt.icon}
                                size={16}
                                color={selected ? Palette.white : opt.color}
                              />
                            )}
                          </View>
                          <View style={styles.pickerRowCenter}>
                            <Text style={styles.pickerRowTitle} numberOfLines={1}>
                              {opt.name}
                            </Text>
                            <Text style={styles.pickerRowMeta} numberOfLines={1}>
                              {opt.subtitle}
                            </Text>
                          </View>
                          {opt.balance !== null && pickerWallet ? (
                            <Text
                              style={styles.pickerRowAmount}
                              numberOfLines={1}
                              adjustsFontSizeToFit
                              minimumFontScale={0.75}
                            >
                              {formatCurrency(opt.balance, pickerWallet.currency, privacyMode)}
                            </Text>
                          ) : null}
                          {selected ? (
                            <Check size={16} color={Palette.primary} strokeWidth={2.5} />
                          ) : null}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                ) : null}

                {field === 'category' ? (
                  filteredCategories.length === 0 ? (
                    <Text style={styles.pickerEmptyText}>No matching category found.</Text>
                  ) : (
                    <View style={styles.pickerGrid}>
                      {categoryRows.map((row, rIdx) => (
                        <View key={`cat_row_${rIdx}`} style={styles.pickerGridRow}>
                          {row.map((cat) => {
                            const selected =
                              cat.name.toLowerCase() === pickerItem.category.toLowerCase();
                            return (
                              <TouchableOpacity
                                key={cat.id}
                                style={[
                                  styles.pickerCatTile,
                                  selected && styles.pickerCatTileActive,
                                ]}
                                onPress={() => {
                                  AppHaptics.selection();
                                  updateEditingDraft({ category: cat.name });
                                  closePicker();
                                }}
                                activeOpacity={0.78}
                                accessibilityRole="button"
                                accessibilityState={{ selected }}
                              >
                                <View
                                  style={[
                                    styles.pickerCatIconBox,
                                    selected && styles.pickerCatIconBoxActive,
                                  ]}
                                >
                                  <CategoryIcon
                                    name={cat.icon}
                                    size={18}
                                    color={selected ? Palette.white : Palette.primary}
                                  />
                                </View>
                                <Text
                                  style={[
                                    styles.pickerCatLabel,
                                    selected && styles.pickerCatLabelActive,
                                  ]}
                                  numberOfLines={2}
                                >
                                  {cat.name}
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                          {row.length < 3
                            ? Array.from({ length: 3 - row.length }).map((_, padIdx) => (
                                <View key={`pad_${padIdx}`} style={{ flex: 1 }} />
                              ))
                            : null}
                        </View>
                      ))}
                    </View>
                  )
                ) : null}

                {field === 'payment' ? (
                  <View style={styles.pickerGrid}>
                    {PAYMENT_METHOD_ROWS.map((row, rIdx) => (
                      <View key={`pm_row_${rIdx}`} style={styles.pickerGridRow}>
                        {row.map((pm) => {
                          const selected = pm === pickerItem.paymentMethod;
                          return (
                            <TouchableOpacity
                              key={pm}
                              style={[
                                styles.pickerPaymentTile,
                                selected && styles.pickerPaymentTileActive,
                              ]}
                              onPress={() => {
                                AppHaptics.selection();
                                updateEditingDraft({ paymentMethod: pm });
                                closePicker();
                              }}
                              activeOpacity={0.78}
                              accessibilityRole="button"
                              accessibilityState={{ selected }}
                            >
                              <PaymentMethodIcon
                                method={pm}
                                size={16}
                                color={selected ? Palette.white : Palette.ink}
                              />
                              <Text
                                style={[
                                  styles.pickerPaymentLabel,
                                  selected && styles.pickerPaymentLabelActive,
                                ]}
                                numberOfLines={1}
                              >
                                {pm}
                              </Text>
                              {selected ? (
                                <Check size={14} color={Palette.white} strokeWidth={2.5} />
                              ) : null}
                            </TouchableOpacity>
                          );
                        })}
                        {row.length < 2 ? <View style={{ flex: 1 }} /> : null}
                      </View>
                    ))}
                  </View>
                ) : null}
              </ScrollView>
            </>
          );
        })()}
      </BottomSheetModal>

      <AmountInputModal
        visible={editingAmountOpen}
        title="Item Amount"
        subtitle={
          activeDraftForSheets?.merchantName.trim() ||
          `Routine item (${activeAmountCurrency})`
        }
        initialAmount={activeDraftForSheets?.amountStr || ''}
        currency={activeAmountCurrency}
        allowZero={false}
        onConfirm={(formatted) => {
          updateEditingDraft({ amountStr: formatted });
          setEditingAmountOpen(false);
        }}
        onClose={() => setEditingAmountOpen(false)}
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
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  sectionBlock: {
    marginBottom: 14,
  },
  sectionLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  sectionLabel: {
    ...Typography.label,
    fontSize: 11,
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  templateRow: {
    gap: 8,
    paddingRight: 8,
  },
  templateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF7F4',
    borderWidth: 1,
    borderColor: '#F3D6CA',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  templateChipText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.ink,
  },
  card: {
    backgroundColor: Palette.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: Palette.hairline,
    padding: 15,
    marginBottom: 14,
  },
  fieldLabel: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.ink,
    marginBottom: 8,
  },
  textInput: {
    ...Typography.body,
    fontSize: 14.5,
    color: Palette.ink,
    backgroundColor: Palette.surfaceSoft,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  iconGroupLabel: {
    ...Typography.caption,
    fontSize: 11,
    fontWeight: '700',
    color: Palette.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 6,
  },
  iconGroupLabelIncome: {
    color: Palette.success,
    marginTop: 10,
  },
  iconRow: {
    gap: 8,
    paddingVertical: 2,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  iconBtnActive: {
    backgroundColor: Palette.primary,
    borderColor: Palette.primary,
  },
  iconBtnIncome: {
    backgroundColor: Palette.tintIncome,
    borderColor: Palette.tintIncomeBorder,
  },
  iconBtnIncomeActive: {
    backgroundColor: Palette.success,
    borderColor: Palette.success,
  },
  itemsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
    marginBottom: 10,
  },
  itemsSectionTitle: {
    ...Typography.subheading,
    fontSize: 14.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  addItemPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FFF4EF',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#F3D6CA',
  },
  addItemPillText: {
    ...Typography.caption,
    fontSize: 12,
    fontWeight: '700',
    color: Palette.primary,
  },
  emptyItemsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  emptyItemsIconBox: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#FFF4EF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyItemsTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
  },
  emptyItemsSub: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    marginTop: 2,
  },
  itemsListCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  itemRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 13,
    gap: 11,
  },
  itemRowCompactBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  itemRowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  duplicateIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemHeaderCenter: {
    flex: 1,
    minWidth: 0,
  },
  itemHeaderTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
  },
  itemHeaderMeta: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
  itemHeaderAmount: {
    ...Typography.mono,
    fontSize: 13.5,
    fontWeight: '700',
    marginTop: 4,
  },
  typeToggleRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  typeToggleBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  typeToggleExpenseActive: {
    backgroundColor: Palette.error,
    borderColor: Palette.error,
  },
  typeToggleIncomeActive: {
    backgroundColor: Palette.success,
    borderColor: Palette.success,
  },
  typeToggleText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.muted,
  },
  typeToggleTextActive: {
    color: Palette.white,
  },
  subLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '700',
    color: Palette.muted,
    marginTop: 10,
    marginBottom: 6,
  },
  subInput: {
    ...Typography.body,
    fontSize: 14,
    color: Palette.ink,
    backgroundColor: Palette.white,
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  amountTapField: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Palette.white,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: Palette.hairline,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 10,
  },
  currPrefixPill: {
    backgroundColor: Palette.surfaceSoft,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  currPrefixText: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.ink,
  },
  amountTapText: {
    ...Typography.mono,
    fontSize: 17,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
  },
  selectionCard: {
    backgroundColor: Palette.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  selectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  selectionRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  selectionIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  selectionLabel: {
    ...Typography.caption,
    fontSize: 12.5,
    fontWeight: '600',
    color: Palette.muted,
    flexShrink: 0,
  },
  selectionValue: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  pickerSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 18,
    marginTop: 6,
    marginBottom: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: Palette.surfaceSoft,
    borderWidth: 1,
    borderColor: Palette.hairline,
  },
  pickerSearchInput: {
    ...Typography.body,
    flex: 1,
    fontSize: 14,
    color: Palette.ink,
    paddingVertical: 0,
  },
  pickerScroll: {
    flexShrink: 1,
    maxHeight: 420,
  },
  pickerScrollContent: {
    paddingHorizontal: 18,
    paddingTop: 6,
  },
  pickerEmptyText: {
    ...Typography.body,
    fontSize: 13.5,
    color: Palette.muted,
    textAlign: 'center',
    paddingVertical: 28,
  },
  pickerListCard: {
    backgroundColor: Palette.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Palette.hairline,
    overflow: 'hidden',
  },
  pickerListRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 10,
  },
  pickerListRowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Palette.hairline,
  },
  pickerListRowActive: {
    backgroundColor: '#FFF9F6',
  },
  pickerRowIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  pickerRowCenter: {
    flex: 1,
    minWidth: 0,
  },
  pickerRowTitle: {
    ...Typography.body,
    fontSize: 14,
    fontWeight: '600',
    color: Palette.ink,
  },
  pickerRowMeta: {
    ...Typography.caption,
    fontSize: 11.5,
    color: Palette.muted,
    marginTop: 2,
  },
  pickerRowAmount: {
    ...Typography.mono,
    fontSize: 12.5,
    fontWeight: '700',
    color: Palette.ink,
    maxWidth: 110,
    textAlign: 'right',
  },
  pickerGrid: {
    gap: 8,
  },
  pickerGridRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pickerCatTile: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 14,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    minHeight: 84,
    gap: 7,
  },
  pickerCatTileActive: {
    backgroundColor: Palette.surfaceDark,
    borderColor: Palette.surfaceDark,
  },
  pickerCatIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: Palette.surfaceSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerCatIconBoxActive: {
    backgroundColor: Palette.primary,
  },
  pickerCatLabel: {
    ...Typography.caption,
    fontSize: 11.5,
    fontWeight: '600',
    color: Palette.ink,
    textAlign: 'center',
    lineHeight: 14,
  },
  pickerCatLabelActive: {
    color: Palette.white,
  },
  pickerPaymentTile: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 13,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.hairline,
    gap: 9,
  },
  pickerPaymentTileActive: {
    backgroundColor: Palette.surfaceDark,
    borderColor: Palette.surfaceDark,
  },
  pickerPaymentLabel: {
    ...Typography.body,
    fontSize: 13.5,
    fontWeight: '600',
    color: Palette.ink,
    flex: 1,
  },
  pickerPaymentLabelActive: {
    color: Palette.white,
  },
  deleteRoutineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Palette.tintExpenseBorder,
    backgroundColor: Palette.tintExpense,
    marginTop: 10,
  },
  deleteRoutineText: {
    ...Typography.body,
    fontSize: 13,
    fontWeight: '600',
    color: Palette.error,
  },
  stickyFooter: {
    backgroundColor: Palette.white,
    borderTopWidth: 1,
    borderTopColor: Palette.hairline,
    paddingHorizontal: 18,
    paddingTop: 12,
  },
  footerSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  footerSummaryLabel: {
    ...Typography.caption,
    fontSize: 12,
    color: Palette.muted,
    fontWeight: '600',
  },
  footerSummaryValue: {
    ...Typography.mono,
    fontSize: 14,
    fontWeight: '700',
    color: Palette.ink,
    flex: 1,
    textAlign: 'right',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.primary,
    borderRadius: 14,
    paddingVertical: 14,
  },
  saveBtnText: {
    ...Typography.body,
    fontSize: 15,
    fontWeight: '700',
    color: Palette.white,
  },
});
